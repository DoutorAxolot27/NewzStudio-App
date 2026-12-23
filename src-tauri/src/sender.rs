//! O carteiro: envia um vídeo por vez, retoma de onde parou e acompanha o que o YouTube responde.

use crate::accounts::{self, token_key};
use crate::db::Store;
use crate::error::{AppError, Result};
use crate::files;
use crate::google::{Failure, Google, Kind, Progress, Remote};
use crate::uploads::{self, Job};
use crate::vault::Vault;
use chrono::{DateTime, SecondsFormat, TimeDelta, Utc};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::sync::atomic::AtomicU64;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// Tentativas seguidas sem nenhum avanço antes de parar e avisar.
const OFFLINE_TRIES: u32 = 40;
const BUSY_TRIES: u32 = 12;
const RESTARTS: u32 = 3;

pub enum Event {
    /// Algo gravado mudou. `video` diz qual, quando é um só.
    Changed {
        video: Option<i64>,
    },
    Progress(Live),
}

/// Andamento do envio atual. Só existe na memória.
#[derive(Debug, Clone, Serialize)]
pub struct Live {
    pub id: i64,
    pub sent: u64,
    pub total: u64,
    /// Bytes por segundo, na média dos últimos instantes.
    pub rate: u64,
    pub note: String,
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Stop {
    Pause,
    Cancel,
}

#[derive(Default)]
struct Control {
    active: Option<i64>,
    stop: Option<Stop>,
    woken: bool,
    /// Envios em que a pessoa pediu para tentar algo de novo, sem esperar a vez.
    hurry: Vec<i64>,
}

pub struct Studio {
    pub store: Arc<Store>,
    pub google: Google,
    pub vault: Vault,
    pub notify: Box<dyn Fn(Event) + Send + Sync>,
    /// Muda a cada login novo ou desistência.
    pub(crate) login: AtomicU64,
    control: Mutex<Control>,
    wake: Condvar,
    /// Unidade das esperas. Um segundo, menos nos testes.
    pace: Duration,
}

enum End {
    Stopped,
    Failed(Failure),
}

/// Até onde este envio já foi.
struct Run {
    session: Option<String>,
    started: bool,
    verified: bool,
    confirmed: u64,
    tries: u32,
}

impl Run {
    fn advance(&mut self, received: u64) {
        if received > self.confirmed {
            self.tries = 0;
        }
        self.confirmed = received;
    }
}

fn session_key(id: i64) -> String {
    format!("envio-{id}")
}

fn refuse(error: AppError) -> Failure {
    Failure::refused(error.to_string())
}

fn mime(path: &str) -> &'static str {
    match path
        .rsplit('.')
        .next()
        .unwrap_or_default()
        .to_lowercase()
        .as_str()
    {
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "avi" => "video/x-msvideo",
        "wmv" => "video/x-ms-wmv",
        "flv" => "video/x-flv",
        "mpg" | "mpeg" => "video/mpeg",
        "3gp" => "video/3gpp",
        _ => "application/octet-stream",
    }
}

impl Studio {
    pub fn new(
        store: Arc<Store>,
        google: Google,
        vault: Vault,
        notify: Box<dyn Fn(Event) + Send + Sync>,
    ) -> Self {
        let pace = Duration::from_millis(if google.is_local() { 40 } else { 1000 });
        Self {
            store,
            google,
            vault,
            notify,
            login: AtomicU64::new(0),
            control: Mutex::default(),
            wake: Condvar::new(),
            pace,
        }
    }

    // Pedidos da tela ------------------------------------------------------------

    fn control(&self) -> MutexGuard<'_, Control> {
        self.control.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn wake(&self) {
        self.control().woken = true;
        self.wake.notify_all();
    }

    /// Pede para parar o envio em andamento. Devolve se era este.
    fn stop(&self, id: i64, stop: Stop) -> bool {
        let mut control = self.control();
        if control.active != Some(id) {
            return false;
        }
        // Cancelar vale mais que pausar.
        if control.stop != Some(Stop::Cancel) {
            control.stop = Some(stop);
        }
        self.wake.notify_all();
        true
    }

    fn stopping(&self) -> Option<Stop> {
        self.control().stop
    }

    /// Avisa a tela. É só por aqui que ela sabe dos envios: a resposta de um comando pode chegar
    /// depois de um aviso mais novo.
    pub fn changed(&self, video: i64) {
        (self.notify)(Event::Changed { video: Some(video) });
    }

    pub fn pause(&self, id: i64) -> Result<()> {
        // Entre as duas tentativas, o envio pode ter saído da fila e começado.
        if self
            .store
            .with(|db| uploads::change(db, id, &["fila"], "pausado", ""))?
            || self.stop(id, Stop::Pause)
        {
            let video = self.store.with(|db| uploads::get(db, id))?.video_id;
            self.changed(video);
        }
        Ok(())
    }

    pub fn resume(&self, id: i64) -> Result<()> {
        self.store
            .with(|db| uploads::change(db, id, &["pausado", "falhou"], "fila", ""))?;
        let video = self.store.with(|db| uploads::get(db, id))?.video_id;
        self.changed(video);
        self.wake();
        Ok(())
    }

    pub fn cancel(&self, id: i64) -> Result<()> {
        if self.stop(id, Stop::Cancel) {
            return Ok(());
        }
        let job = self.store.with(|db| uploads::job(db, id))?;
        if self.landed(&job, job.sent)? {
            return Ok(());
        }
        let done = self
            .store
            .with(|db| uploads::change(db, id, &["fila", "pausado", "falhou"], "cancelado", ""))?;
        if !done {
            // Começou bem agora.
            self.stop(id, Stop::Cancel);
            return Ok(());
        }
        self.discard(&job);
        self.changed(job.video_id);
        Ok(())
    }

    /// Depois de começar, só o YouTube sabe se o vídeo já existe. Se existir, não há mais o que
    /// cancelar: ele passa a constar como enviado.
    fn landed(&self, job: &Job, sent: u64) -> Result<bool> {
        if job.state == "cancelado" || job.state == "enviado" {
            return Ok(true);
        }
        let started = self.store.with(|db| uploads::job(db, job.id))?.started_at;
        if started.is_none() {
            return Ok(false);
        }
        let size = job.request.file.size;
        let session = self.vault.get(&session_key(job.id)).ok().flatten();
        let asked = self.access(&job.youtube_id).and_then(|access| {
            match session.map(|session| self.google.ask_session(&access, &session, size)) {
                Some(Ok(Progress::Done(remote))) => Ok(Some(remote)),
                Some(Ok(Progress::Partial(_))) => Ok(None),
                Some(Err(failure)) if failure.kind != Kind::Gone => Err(failure),
                // Sem sessão para perguntar, procura entre os últimos vídeos do canal.
                _ => self.already_there(job, &access),
            }
        });
        match asked {
            Ok(Some(remote)) => {
                self.store.with(|db| uploads::record(db, job.id, &remote))?;
                let _ = self.vault.delete(&session_key(job.id));
                self.changed(job.video_id);
                Ok(true)
            }
            Err(failure) if sent >= size && failure.kind != Kind::Expired => {
                Err(AppError::Conflict(
                    "O arquivo já foi todo entregue e não deu para confirmar com o YouTube se o vídeo existe. Tente cancelar de novo quando a conexão voltar.".into(),
                ))
            }
            _ => Ok(false),
        }
    }

    /// Esquece a sessão e avisa o YouTube, sem fazer a tela esperar.
    fn discard(&self, job: &Job) {
        let key = session_key(job.id);
        let session = self.vault.get(&key).ok().flatten();
        let _ = self.vault.delete(&key);
        if let Some(session) = session {
            if let Ok(access) = self.access(&job.youtube_id) {
                self.google.drop_session(&access, &session);
            }
        }
    }

    /// Manda de novo a thumbnail e as playlists que não deram certo.
    pub fn retry(&self, id: i64) -> Result<()> {
        let video = self.store.with(|db| {
            let job = uploads::job(db, id)?;
            if job.state == "enviado" && job.thumb == "falhou" {
                uploads::set_thumb(db, id, "pendente", "")?;
            }
            if job.state == "enviado" && job.playlists == "falhou" {
                uploads::set_playlists(db, id, "pendente", "")?;
            }
            Ok(job.video_id)
        })?;
        self.control().hurry.push(id);
        self.changed(video);
        self.wake();
        Ok(())
    }

    // Trabalho em segundo plano ------------------------------------------------------

    /// O que ficou pela metade é pausado antes de a tela aparecer; o resto segue em outra linha.
    pub fn start(self: Arc<Self>) {
        let ready = self.recover();
        std::thread::spawn(move || self.run(ready));
    }

    fn recover(&self) -> bool {
        self.store.with(|db| uploads::recover(db)).is_ok()
    }

    fn run(&self, mut ready: bool) {
        // Se o banco não abriu, tenta de novo até a pessoa resolver.
        while !ready {
            self.wait(5);
            ready = self.recover();
        }
        (self.notify)(Event::Changed { video: None });
        let mut agenda = Agenda::new(self.pace);
        loop {
            while let Some(job) = self.claim() {
                self.changed(job.video_id);
                self.deliver(&job);
                let late = {
                    let mut control = self.control();
                    control.active = None;
                    control.woken = true;
                    control.stop.take()
                };
                if late == Some(Stop::Cancel) {
                    // O pedido pode ter chegado quando o envio já estava parando por outro motivo.
                    let _ = self.cancel(job.id);
                }
                self.changed(job.video_id);
                self.follow_up(&mut agenda);
            }
            self.follow_up(&mut agenda);
            self.wait(agenda.next());
        }
    }

    /// Com o banco reservado: quem pedir para parar encontra o envio na fila ou já ativo.
    fn claim(&self) -> Option<Job> {
        self.store
            .with(|db| {
                let job = uploads::claim(db)?;
                self.control().active = job.as_ref().map(|job| job.id);
                Ok(job)
            })
            .ok()
            .flatten()
    }

    /// Dorme até `units` vezes o ritmo, ou até alguém chamar.
    fn wait(&self, units: u32) {
        let control = self.control();
        let (mut control, _) = self
            .wake
            .wait_timeout_while(control, self.pace * units, |c| !c.woken && c.stop.is_none())
            .unwrap_or_else(PoisonError::into_inner);
        control.woken = false;
    }

    fn deliver(&self, job: &Job) {
        let size = job.request.file.size;
        let mut run = Run {
            session: self.vault.get(&session_key(job.id)).ok().flatten(),
            started: job.started_at.is_some(),
            verified: false,
            confirmed: 0,
            tries: 0,
        };
        let meter = Mutex::new(Meter::new(job.sent));
        let end = self.transfer(job, &mut run, &meter);
        let sent = meter
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .sent
            .min(size);
        let _ = self.store.with(|db| uploads::set_sent(db, job.id, sent));

        let (state, error) = match end {
            Ok(remote) => return self.finish(job, &remote),
            Err(End::Stopped) if self.stopping() == Some(Stop::Cancel) => {
                match self.landed(job, sent) {
                    Ok(true) => return,
                    Ok(false) => ("cancelado", String::new()),
                    Err(error) => ("pausado", error.to_string()),
                }
            }
            Err(End::Stopped) => ("pausado", String::new()),
            Err(End::Failed(failure)) => ("falhou", failure.message),
        };
        let changed = self
            .store
            .with(|db| uploads::change(db, job.id, &["enviando"], state, &error));
        if state == "cancelado" && matches!(changed, Ok(true)) {
            self.discard(job);
        }
    }

    /// Só esquece a sessão depois de gravar o resultado: se o aplicativo fechar antes disso,
    /// ela ainda responde que o vídeo chegou.
    fn finish(&self, job: &Job, remote: &Remote) {
        for _ in 0..10 {
            if self
                .store
                .with(|db| uploads::record(db, job.id, remote))
                .is_ok()
            {
                let _ = self.vault.delete(&session_key(job.id));
                return;
            }
            std::thread::sleep(self.pace);
        }
    }

    fn transfer(
        &self,
        job: &Job,
        run: &mut Run,
        meter: &Mutex<Meter>,
    ) -> std::result::Result<Remote, End> {
        let mut renewed = false;
        let mut restarts = 0;
        loop {
            if self.stopping().is_some() {
                return Err(End::Stopped);
            }
            let step = self.step(job, run, meter);
            if let Ok(Progress::Done(remote)) = step {
                return Ok(remote);
            }
            if self.stopping().is_some() {
                return Err(End::Stopped);
            }
            let failure = match step {
                Ok(Progress::Partial(received)) => {
                    let before = run.confirmed;
                    run.advance(received);
                    if received > before {
                        renewed = false;
                        continue;
                    }
                    Failure::new(Kind::Busy, "O YouTube parou de receber o arquivo.")
                }
                Err(failure) => failure,
                Ok(Progress::Done(_)) => unreachable!("tratado acima"),
            };
            match failure.kind {
                Kind::Refused => return Err(End::Failed(failure)),
                Kind::Expired if !renewed => {
                    renewed = true;
                    self.google.forget(&job.youtube_id);
                }
                Kind::Expired => {
                    let _ = self.store.with(|db| accounts::expire(db, &job.youtube_id));
                    return Err(End::Failed(failure));
                }
                Kind::Gone => {
                    restarts += 1;
                    if restarts > RESTARTS {
                        return Err(End::Failed(failure));
                    }
                    let _ = self.vault.delete(&session_key(job.id));
                    run.session = None;
                    run.confirmed = 0;
                }
                Kind::Offline | Kind::Busy => {
                    run.tries += 1;
                    let limit = if failure.kind == Kind::Offline {
                        OFFLINE_TRIES
                    } else {
                        BUSY_TRIES
                    };
                    if run.tries > limit {
                        return Err(End::Failed(failure));
                    }
                    self.report(
                        job,
                        meter,
                        &format!("{} Tentando de novo…", failure.message),
                    );
                    let units = 2u32.pow(run.tries.min(6)).min(60);
                    let asked = failure.wait.map_or(0, |wait| wait.as_secs() as u32);
                    self.wait(units.max(asked));
                }
            }
        }
    }

    pub(crate) fn access(&self, youtube_id: &str) -> std::result::Result<String, Failure> {
        let client = self.client().map_err(refuse)?;
        let refresh = self
            .vault
            .get(&token_key(youtube_id))
            .map_err(refuse)?
            .ok_or_else(|| {
                Failure::new(
                    Kind::Expired,
                    "Conecte este canal ao YouTube de novo, em Canais.",
                )
            })?;
        self.google.access(&client, youtube_id, &refresh)
    }

    /// Uma tentativa completa: confere tudo, descobre onde parou e manda o resto.
    fn step(
        &self,
        job: &Job,
        run: &mut Run,
        meter: &Mutex<Meter>,
    ) -> std::result::Result<Progress, Failure> {
        let request = &job.request;
        let size = request.file.size;
        let access = self.access(&job.youtube_id)?;
        if !run.verified {
            let who = self.google.identity(&access)?;
            if who.youtube_id != job.youtube_id {
                return Err(Failure::refused(format!(
                    "A autorização é do canal “{}”, e não do escolhido. Desconecte e conecte de novo em Canais.",
                    who.title
                )));
            }
            let _ = self.store.with(|db| accounts::confirm(db, &who, None));
            run.verified = true;
        }
        if let Some(session) = &run.session {
            match self.google.ask_session(&access, session, size)? {
                Progress::Partial(received) => run.advance(received),
                done => return Ok(done),
            }
        } else if run.started {
            // A sessão se perdeu depois de começar: o vídeo pode ter chegado inteiro.
            if let Some(remote) = self.already_there(job, &access)? {
                return Ok(Progress::Done(remote));
            }
        }

        let mut file = files::reopen(&request.file).map_err(refuse)?;
        if request.schedule_passed(Utc::now()) {
            return Err(Failure::refused(
                "O horário marcado já passou. Cancele este envio, escolha outro horário e envie de novo.",
            ));
        }
        let mime = mime(&request.file.path);
        let session = match &run.session {
            Some(session) => session.clone(),
            None => {
                let session =
                    self.google
                        .open_session(&access, &request.metadata().body(), mime, size)?;
                self.store
                    .with(|db| uploads::set_started(db, job.id))
                    .map_err(refuse)?;
                // Se o cofre recusar, o envio segue; só não dá para retomar depois de fechar.
                let _ = self.vault.set(&session_key(job.id), &session);
                run.started = true;
                run.confirmed = 0;
                run.session = Some(session.clone());
                session
            }
        };
        if run.confirmed >= size {
            return Err(Failure::new(
                Kind::Busy,
                "O YouTube está terminando de receber o vídeo.",
            ));
        }
        file.seek(SeekFrom::Start(run.confirmed))
            .map_err(|e| refuse(e.into()))?;
        meter
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .restart(run.confirmed);
        let feed = Feed {
            studio: self,
            job,
            meter,
            file,
        };
        self.google
            .send(&access, &session, mime, (run.confirmed, size), feed)
    }

    fn already_there(
        &self,
        job: &Job,
        access: &str,
    ) -> std::result::Result<Option<Remote>, Failure> {
        let started = self
            .store
            .with(|db| Ok(uploads::job(db, job.id)?.started_at))
            .map_err(refuse)?
            .and_then(|at| DateTime::parse_from_rfc3339(&at).ok());
        let Some(started) = started else {
            return Ok(None);
        };
        // Folga para o relógio deste computador não bater com o do YouTube.
        let since =
            (started.to_utc() - TimeDelta::minutes(10)).to_rfc3339_opts(SecondsFormat::Secs, true);
        let Some(found) = self.google.recent(access, &job.request.title, &since)? else {
            return Ok(None);
        };
        let ours = self
            .store
            .with(|db| uploads::jobs(db, "remote_id IS NOT NULL"))
            .map_err(refuse)?
            .iter()
            .any(|other| other.remote_id.as_deref() == Some(&*found.id));
        Ok((!ours).then_some(found))
    }

    fn report(&self, job: &Job, meter: &Mutex<Meter>, note: &str) {
        let meter = meter.lock().unwrap_or_else(PoisonError::into_inner);
        (self.notify)(Event::Progress(Live {
            id: job.id,
            sent: meter.sent,
            total: job.request.file.size,
            rate: if note.is_empty() { meter.rate() } else { 0 },
            note: note.into(),
        }));
    }

    // Depois do envio ----------------------------------------------------------------

    /// Thumbnail, playlists, processamento, virada para público e validade das conexões.
    fn follow_up(&self, agenda: &mut Agenda) {
        for id in std::mem::take(&mut self.control().hurry) {
            agenda.items.remove(&id);
        }
        let sent = self
            .store
            .with(|db| uploads::jobs(db, "state = 'enviado' AND remote_id IS NOT NULL AND remote_state NOT IN ('recusado', 'removido')"))
            .unwrap_or_default();
        for job in sent {
            let ready_for_thumb = job.request.format != "short" || job.remote_state == "pronto";
            let thumb = job.thumb == "pendente" && ready_for_thumb;
            let lists = job.playlists == "pendente";
            if !thumb && !lists && !needs_check(&job, Utc::now()) {
                continue;
            }
            // Um envio recém-terminado manda a thumbnail na hora e confere o vídeo um pouco depois.
            if !agenda.due(job.id, if thumb || lists { 0 } else { 10 }) {
                continue;
            }
            let settled = if thumb {
                self.send_thumb(&job)
            } else if lists {
                self.add_to_playlists(&job)
            } else {
                self.check(&job);
                false
            };
            agenda.done(job.id, settled);
            self.changed(job.video_id);
        }
        let stale = self
            .store
            .with(|db| {
                let mut statement = db.prepare(
                    "SELECT youtube_id, channel_id FROM connections
                     WHERE status = 'ok' AND checked_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-7 days')",
                )?;
                let rows = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
                Ok(rows.collect::<rusqlite::Result<Vec<(String, i64)>>>()?)
            })
            .unwrap_or_default();
        for (youtube_id, channel_id) in stale {
            // Números negativos: não se confundem com os dos envios.
            if !agenda.due(-channel_id, 0) {
                continue;
            }
            let asked = self
                .access(&youtube_id)
                .and_then(|access| self.google.identity(&access));
            // A foto é baixada antes, para não prender o banco enquanto a internet responde.
            let photo = asked
                .as_ref()
                .ok()
                .and_then(|who| self.google.picture(&who.avatar));
            let _ = self.store.with(|db| match &asked {
                Ok(who) if who.youtube_id == youtube_id => {
                    accounts::confirm(db, who, photo.as_deref())
                }
                Ok(_) => accounts::expire(db, &youtube_id),
                Err(failure) if failure.kind == Kind::Expired => accounts::expire(db, &youtube_id),
                Err(_) => Ok(()),
            });
            agenda.done(-channel_id, false);
            (self.notify)(Event::Changed { video: None });
        }
    }

    /// Devolve se terminou.
    fn send_thumb(&self, job: &Job) -> bool {
        let (Some(thumb), Some(remote_id)) = (&job.request.thumb, &job.remote_id) else {
            let _ = self.store.with(|db| uploads::set_thumb(db, job.id, "", ""));
            return true;
        };
        let sent = files::reopen(thumb)
            .and_then(|mut file| {
                let mut image = Vec::new();
                file.read_to_end(&mut image)?;
                Ok(image)
            })
            .map_err(refuse)
            .and_then(|image| {
                let kind = files::image_type(&image)
                    .ok_or_else(|| Failure::refused("A imagem não é JPG nem PNG."))?;
                let access = self.access(&job.youtube_id)?;
                self.google.thumbnail(&access, remote_id, kind, &image)
            });
        let (state, error) = match sent {
            Ok(()) => ("ok", String::new()),
            Err(failure) if matches!(failure.kind, Kind::Offline | Kind::Busy) => return false,
            Err(failure) => (
                "falhou",
                format!(
                    "O vídeo foi enviado, mas a thumbnail não. {}",
                    failure.message
                ),
            ),
        };
        let _ = self
            .store
            .with(|db| uploads::set_thumb(db, job.id, state, &error));
        true
    }

    /// Devolve se terminou. Repetir é seguro: quem já está em uma playlist não entra de novo.
    fn add_to_playlists(&self, job: &Job) -> bool {
        let Some(remote_id) = &job.remote_id else {
            return true;
        };
        let mut problems = Vec::new();
        for playlist in &job.request.playlists {
            let added = self.access(&job.youtube_id).and_then(|access| {
                self.google
                    .add_to_playlist(&access, &playlist.id, remote_id)
            });
            match added {
                Ok(()) => {}
                Err(failure) if matches!(failure.kind, Kind::Offline | Kind::Busy) => return false,
                // Um vídeo que acabou de chegar pode ainda não ser encontrado.
                Err(failure) if failure.kind == Kind::Gone && !self.arrived_long_ago(job) => {
                    return false;
                }
                Err(failure) => problems.push(format!("“{}”: {}", playlist.title, failure.message)),
            }
        }
        let (state, error) = if problems.is_empty() {
            ("ok", String::new())
        } else {
            (
                "falhou",
                format!(
                    "O vídeo foi enviado, mas não entrou em {}",
                    problems.join(" ")
                ),
            )
        };
        let _ = self
            .store
            .with(|db| uploads::set_playlists(db, job.id, state, &error));
        true
    }

    /// Logo depois do envio, o vídeo pode ainda não aparecer nas consultas.
    fn arrived_long_ago(&self, job: &Job) -> bool {
        job.finished_at
            .as_deref()
            .and_then(|at| DateTime::parse_from_rfc3339(at).ok())
            .is_some_and(|at| {
                Utc::now() - at.to_utc() > TimeDelta::from_std(self.pace * 600).unwrap_or_default()
            })
    }

    /// Pergunta como o vídeo está no YouTube.
    fn check(&self, job: &Job) {
        let Some(remote_id) = &job.remote_id else {
            return;
        };
        let asked = self
            .access(&job.youtube_id)
            .and_then(|access| self.google.video(&access, remote_id));
        match asked {
            Ok(Some(remote)) => {
                let _ = self.store.with(|db| uploads::record(db, job.id, &remote));
            }
            Ok(None) => {
                if self.arrived_long_ago(job) {
                    let _ = self.store.with(|db| uploads::set_removed(db, job.id));
                }
            }
            Err(failure) if failure.kind == Kind::Expired => {
                let _ = self.store.with(|db| accounts::expire(db, &job.youtube_id));
            }
            Err(_) => {}
        }
    }

    /// Depois de trocar todos os dados: some com as autorizações e sessões que ninguém mais usa.
    pub fn sweep(&self, before: &Leftovers) {
        let now = self.store.with(|db| accounts::list(db)).unwrap_or_default();
        for youtube_id in &before.channels {
            if !now.iter().any(|link| link.youtube_id == *youtube_id) {
                let _ = self.vault.delete(&token_key(youtube_id));
                self.google.forget(youtube_id);
            }
        }
        for id in &before.uploads {
            let _ = self.vault.delete(&session_key(*id));
        }
        for link in &now {
            if matches!(self.vault.get(&token_key(&link.youtube_id)), Ok(None)) {
                let _ = self.store.with(|db| accounts::expire(db, &link.youtube_id));
            }
        }
    }

    pub fn leftovers(&self) -> Leftovers {
        self.store
            .with(|db| {
                Ok(Leftovers {
                    channels: accounts::list(db)?
                        .into_iter()
                        .map(|link| link.youtube_id)
                        .collect(),
                    uploads: uploads::jobs(db, "started_at IS NOT NULL")?
                        .iter()
                        .map(|job| job.id)
                        .collect(),
                })
            })
            .unwrap_or_default()
    }
}

/// O que há no cofre por causa dos dados atuais.
#[derive(Default)]
pub struct Leftovers {
    channels: Vec<String>,
    uploads: Vec<i64>,
}

fn needs_check(job: &Job, now: DateTime<Utc>) -> bool {
    if matches!(job.remote_state.as_str(), "" | "processando") {
        return true;
    }
    // Agendado: confere se virou público, por até dois dias depois da hora.
    let at = job
        .request
        .publish_at
        .as_deref()
        .and_then(|at| DateTime::parse_from_rfc3339(at).ok());
    job.remote_privacy == "private"
        && job.request.visibility == "scheduled"
        && at.is_some_and(|at| now > at && now < at + TimeDelta::days(2))
}

/// Quando perguntar de novo sobre cada vídeo: cada vez mais espaçado, até cinco minutos.
struct Agenda {
    pace: Duration,
    /// Horário do próximo compromisso e quantos já houve.
    items: HashMap<i64, (Instant, u32)>,
}

impl Agenda {
    fn new(pace: Duration) -> Self {
        Self {
            pace,
            items: HashMap::new(),
        }
    }

    /// Chegou a hora? Na primeira vez, só depois de `first` unidades.
    fn due(&mut self, id: i64, first: u32) -> bool {
        let now = Instant::now();
        let (at, _) = self.items.entry(id).or_insert((now + self.pace * first, 0));
        now >= *at
    }

    /// `settled` recomeça a contagem, para o próximo assunto do mesmo vídeo.
    fn done(&mut self, id: i64, settled: bool) {
        let tries = self.items.get(&id).map_or(0, |(_, tries)| *tries);
        let (units, tries) = if settled {
            (10, 0)
        } else {
            ((10 << tries.min(5)).min(300), tries + 1)
        };
        self.items
            .insert(id, (Instant::now() + self.pace * units, tries));
    }

    /// Quantas unidades dormir até o próximo compromisso, com um teto de um minuto.
    fn next(&self) -> u32 {
        let now = Instant::now();
        let nearest = self
            .items
            .values()
            .filter(|(at, _)| *at > now)
            .map(|(at, _)| *at - now)
            .min();
        nearest
            .map_or(60, |gap| {
                (gap.as_millis() / self.pace.as_millis()) as u32 + 1
            })
            .clamp(1, 60)
    }
}

/// Mede o andamento e a velocidade.
struct Meter {
    sent: u64,
    samples: VecDeque<(Instant, u64)>,
    told: Option<Instant>,
    saved: Instant,
}

impl Meter {
    fn new(sent: u64) -> Self {
        Self {
            sent,
            samples: VecDeque::new(),
            told: None,
            saved: Instant::now(),
        }
    }

    fn restart(&mut self, sent: u64) {
        self.sent = sent;
        self.samples.clear();
    }

    fn add(&mut self, bytes: u64) {
        self.sent += bytes;
        let now = Instant::now();
        if self
            .samples
            .back()
            .is_none_or(|(at, _)| now - *at > Duration::from_millis(500))
        {
            self.samples.push_back((now, self.sent));
            if self.samples.len() > 20 {
                self.samples.pop_front();
            }
        }
    }

    fn rate(&self) -> u64 {
        let (Some((from, first)), Some((to, last))) = (self.samples.front(), self.samples.back())
        else {
            return 0;
        };
        let seconds = (*to - *from).as_secs_f64();
        if seconds < 0.4 {
            return 0;
        }
        ((last - first) as f64 / seconds) as u64
    }
}

/// O arquivo sendo lido pelo envio. Parar é responder com erro à próxima leitura.
struct Feed<'a> {
    studio: &'a Studio,
    job: &'a Job,
    meter: &'a Mutex<Meter>,
    file: File,
}

impl Read for Feed<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        if self.studio.stopping().is_some() {
            return Err(std::io::Error::other("envio interrompido"));
        }
        let read = self.file.read(buffer)?;
        let (tell, save, sent) = {
            let mut meter = self.meter.lock().unwrap_or_else(PoisonError::into_inner);
            meter.add(read as u64);
            let now = Instant::now();
            let tell = meter
                .told
                .is_none_or(|at| now - at > Duration::from_millis(200));
            if tell {
                meter.told = Some(now);
            }
            let save = now - meter.saved > Duration::from_secs(5);
            if save {
                meter.saved = now;
            }
            (tell, save, meter.sent)
        };
        if tell {
            self.studio.report(self.job, self.meter, "");
        }
        if save {
            // Só para a barra não voltar ao zero se o aplicativo fechar; o que vale é o YouTube.
            let _ = self
                .studio
                .store
                .with(|db| uploads::set_sent(db, self.job.id, sent));
        }
        Ok(read)
    }
}

#[cfg(test)]
mod tests;
