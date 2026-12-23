use super::*;
use crate::db::TempDir;
use crate::fake::{Fake, Fault};
use crate::files::{tests::sample, Kind as FileKind};
use crate::uploads::tests::{connect, ready, ready_as, seen};
use crate::uploads::Upload;
use crate::videos::{self, VideoPatch};
use serde_json::json;
use std::sync::atomic::{AtomicBool, Ordering};

const PNG: &[u8] = b"\x89PNG\r\n\x1a\nimagem";

struct Desk {
    dir: TempDir,
    fake: Fake,
    studio: Arc<Studio>,
    /// Avisos do andamento.
    notes: Arc<Mutex<Vec<Live>>>,
}

fn studio(store: &Arc<Store>, fake: &Fake) -> (Arc<Studio>, Arc<Mutex<Vec<Live>>>) {
    let notes = Arc::new(Mutex::new(Vec::new()));
    let kept = Arc::clone(&notes);
    let studio = Arc::new(Studio::new(
        Arc::clone(store),
        Google::new(Some(fake.port)),
        Vault::memory(),
        Box::new(move |event| {
            if let Event::Progress(live) = event {
                kept.lock().unwrap().push(live);
            }
        }),
    ));
    studio
        .set_client(
            r#"{"installed":{"client_id":"1.apps.googleusercontent.com","client_secret":"s"}}"#,
        )
        .unwrap();
    studio.vault.set("canal-UC1", "renova-UC1").unwrap();
    (studio, notes)
}

impl Desk {
    fn new() -> Self {
        let dir = TempDir::new();
        let store = Arc::new(Store::open(&dir.0));
        store
            .with(|db| {
                db.execute("INSERT INTO channels (name, code, color, position) VALUES ('A', 'A', '#aabbcc', 0)", [])?;
                connect(db, 1, "UC1");
                Ok(())
            })
            .unwrap();
        let fake = Fake::start();
        let (studio, notes) = studio(&store, &fake);
        Arc::clone(&studio).start();
        Self {
            dir,
            fake,
            studio,
            notes,
        }
    }

    /// Prepara um vídeo com este conteúdo e confirma o envio.
    fn send(&self, bytes: &[u8]) -> i64 {
        self.send_as(bytes, VideoPatch::default())
    }

    fn send_as(&self, bytes: &[u8], patch: VideoPatch) -> i64 {
        let id = self
            .studio
            .store
            .with(|db| {
                let id = ready(db, &self.dir, bytes).id;
                let video = videos::update(db, id, patch)?;
                Ok(uploads::create(db, id, &seen(&video), Utc::now())?.id)
            })
            .unwrap();
        self.studio.wake();
        id
    }

    fn upload(&self, id: i64) -> Upload {
        self.studio.store.with(|db| uploads::get(db, id)).unwrap()
    }

    fn wait(&self, id: i64, ready: impl Fn(&Upload) -> bool) -> Upload {
        for _ in 0..1500 {
            let upload = self.upload(id);
            if ready(&upload) {
                return upload;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        panic!("não chegou lá: {:?}", self.upload(id));
    }

    fn until(&self, id: i64, state: &str) -> Upload {
        self.wait(id, |upload| upload.state == state)
    }

    fn stage(&self, id: i64) -> String {
        let video = self.upload(id).video_id;
        self.studio
            .store
            .with(|db| videos::get(db, video))
            .unwrap()
            .stage
    }

    fn session(&self, id: i64) -> Option<String> {
        self.studio.vault.get(&session_key(id)).unwrap()
    }
}

fn bytes(size: usize) -> Vec<u8> {
    (0..size).map(|i| (i * 31 + i / 251) as u8).collect()
}

#[test]
fn a_video_arrives_whole_and_private() {
    let desk = Desk::new();
    let content = bytes(3_000_000);
    let id = desk.send(&content);
    let upload = desk.until(id, "enviado");
    assert_eq!(
        (upload.sent, upload.remote_id.as_deref()),
        (3_000_000, Some("video1"))
    );
    assert_eq!(
        (upload.remote_privacy.as_str(), upload.error.as_str()),
        ("private", "")
    );
    assert_eq!(desk.stage(id), "enviado");
    let world = desk.fake.world();
    assert!(world.sessions[0].received == content);
    assert!(!world.chunked);
    let sent = &world.sessions[0].metadata;
    assert_eq!(sent["status"]["privacyStatus"], "private");
    assert_eq!(sent["status"]["selfDeclaredMadeForKids"], false);
    assert_eq!(sent["snippet"]["title"], "aula");
    drop(world);
    // A sessão é secreta e não serve mais para nada.
    desk.wait(id, |_| desk.session(id).is_none());
    let notes = desk.notes.lock().unwrap();
    assert!(notes
        .iter()
        .all(|live| live.id == id && live.sent <= live.total));
    assert!(!notes.is_empty());
}

#[test]
fn it_continues_from_where_it_stopped() {
    let desk = Desk::new();
    let content = bytes(4_000_000);
    desk.fake.world().faults.extend([
        Fault::Drop(1_000_000),
        Fault::Drop(0),
        Fault::Status(503, "backendError"),
        Fault::KeepOnly(700_001),
        Fault::Drop(500_000),
    ]);
    let id = desk.send(&content);
    desk.until(id, "enviado");
    let world = desk.fake.world();
    assert_eq!((world.sessions.len(), world.videos.len()), (1, 1));
    assert!(world.sessions[0].received == content);
    drop(world);
    assert!(desk
        .notes
        .lock()
        .unwrap()
        .iter()
        .any(|live| live.note.contains("Tentando de novo")));
}

#[test]
fn a_lost_answer_never_duplicates_the_video() {
    let desk = Desk::new();
    desk.fake.world().faults.push_back(Fault::LoseAnswer);
    let id = desk.send(&bytes(400_000));
    assert_eq!(
        desk.until(id, "enviado").remote_id.as_deref(),
        Some("video1")
    );
    assert_eq!(desk.fake.world().videos.len(), 1);
}

#[test]
fn a_lost_session_starts_over_only_if_nothing_arrived() {
    let desk = Desk::new();
    desk.fake.world().refuse = Some((403, "quotaExceeded"));
    let id = desk.send(&bytes(200_000));
    assert!(desk.until(id, "falhou").error.contains("limite diário"));
    // Chegou inteiro, mas a resposta e a sessão se perderam.
    desk.fake.world().refuse = None;
    desk.fake.world().slow = true;
    desk.fake.world().faults.push_back(Fault::LoseAnswer);
    desk.studio.resume(id).unwrap();
    desk.wait(id, |_| {
        let mut world = desk.fake.world();
        let arrived = !world.videos.is_empty();
        if arrived {
            world.forget_sessions();
        }
        arrived
    });
    assert_eq!(
        desk.until(id, "enviado").remote_id.as_deref(),
        Some("video1")
    );
    assert_eq!(desk.fake.world().videos.len(), 1);

    // Outro vídeo com o mesmo título: o anterior não pode ser confundido com ele.
    desk.fake.world().faults.push_back(Fault::Drop(100_000));
    let other = desk.send(&bytes(300_000));
    desk.wait(other, |_| {
        let mut world = desk.fake.world();
        let partial = world
            .sessions
            .last()
            .is_some_and(|s| s.size == 300_000 && !s.received.is_empty());
        if partial {
            world.forget_sessions();
        }
        partial
    });
    assert_eq!(
        desk.until(other, "enviado").remote_id.as_deref(),
        Some("video2")
    );
    let world = desk.fake.world();
    assert!(world.sessions.last().unwrap().received == bytes(300_000));
    assert_eq!(world.videos.len(), 2);
}

#[test]
fn authorization_problems_are_told_apart() {
    let desk = Desk::new();
    // Uma autorização curta recusada é só renovada.
    desk.fake.world().unauthorized = 1;
    let id = desk.send(&bytes(1000));
    desk.until(id, "enviado");

    // Retirada na conta do Google: precisa conectar de novo.
    desk.fake.world().granted.clear();
    desk.studio.google.forget("UC1");
    let id = desk.send(&bytes(1000));
    assert!(desk.until(id, "falhou").error.contains("Conecte de novo"));
    let link = desk
        .studio
        .store
        .with(|db| accounts::list(db))
        .unwrap()
        .remove(0);
    assert_eq!(link.status, "expirada");

    // A mesma conta respondendo por outro canal: nada sai daqui.
    let desk = Desk::new();
    desk.fake.world().youtube_id = "UC9";
    let id = desk.send(&bytes(1000));
    assert!(desk.until(id, "falhou").error.contains("não do escolhido"));
    assert!(desk.fake.world().sessions.is_empty());
}

#[test]
fn pause_cancel_and_resume_in_the_middle() {
    let desk = Desk::new();
    let content = bytes(12_000_000);
    desk.fake.world().slow = true;
    let id = desk.send(&content);
    let moving = || desk.fake.world().sessions.last().is_some();
    desk.wait(id, |_| moving() && !desk.notes.lock().unwrap().is_empty());
    desk.studio.pause(id).unwrap();
    let paused = desk.until(id, "pausado");
    assert!(paused.sent < 12_000_000, "{}", paused.sent);
    assert_eq!(paused.error, "");
    assert!(desk.session(id).is_some());
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(desk.upload(id).state, "pausado");

    desk.studio.resume(id).unwrap();
    desk.fake.world().slow = false;
    desk.until(id, "enviado");
    assert!(desk.fake.world().sessions[0].received == content);

    desk.fake.world().slow = true;
    let other = desk.send(&content);
    // Este espera a vez e sai da fila sem nunca começar.
    let waiting = desk
        .studio
        .store
        .with(|db| {
            let video = ready_as(db, &desk.dir, "outra.mp4", b"x");
            Ok(uploads::create(db, video.id, &seen(&video), Utc::now())?.id)
        })
        .unwrap();
    desk.studio.cancel(waiting).unwrap();
    assert_eq!(desk.upload(waiting).state, "cancelado");
    desk.wait(other, |_| desk.fake.world().sessions.len() == 2);
    desk.studio.cancel(other).unwrap();
    desk.until(other, "cancelado");
    desk.wait(other, |_| desk.fake.world().dropped == 1);
    assert_eq!(desk.fake.world().videos.len(), 1);
    assert!(desk.session(other).is_none());
    assert_eq!(desk.stage(other), "pronto");
}

#[test]
fn canceling_too_late_shows_the_video_as_sent() {
    let desk = Desk::new();
    let id = desk.send(&bytes(500_000));
    desk.until(id, "enviado");
    // Como se o aplicativo tivesse fechado antes de gravar a resposta.
    desk.wait(id, |_| desk.session(id).is_none());
    desk.studio
        .store
        .with(|db| {
            db.execute(
                "UPDATE uploads SET state = 'pausado', remote_id = NULL, sent = 1000",
                [],
            )?;
            Ok(())
        })
        .unwrap();
    desk.studio.cancel(id).unwrap();
    assert_eq!(desk.upload(id).state, "enviado");
    assert_eq!(desk.fake.world().videos.len(), 1);
    // Cancelar de novo não faz nada.
    desk.studio.cancel(id).unwrap();
    assert_eq!(desk.upload(id).state, "enviado");
}

#[test]
fn without_connection_it_waits_and_then_goes_on() {
    let desk = Desk::new();
    desk.fake.world().offline = true;
    let id = desk.send(&bytes(200_000));
    desk.wait(id, |_| {
        desk.notes
            .lock()
            .unwrap()
            .iter()
            .any(|l| l.note.contains("Sem conexão"))
    });
    assert_eq!(desk.upload(id).state, "enviando");
    desk.fake.world().offline = false;
    desk.until(id, "enviado");
}

#[test]
fn a_late_schedule_or_a_changed_file_is_never_sent() {
    let desk = Desk::new();
    desk.fake.world().offline = true;
    let scheduled = VideoPatch {
        visibility: Some("scheduled".into()),
        scheduled_at: Some(Some("2099-01-01T12:00:00Z".into())),
        ..VideoPatch::default()
    };
    let id = desk.send_as(&bytes(1000), scheduled);
    desk.wait(id, |u| u.state == "enviando");
    desk.studio.pause(id).unwrap();
    desk.until(id, "pausado");
    // A hora marcada passou enquanto o envio estava parado.
    let mut request = desk
        .studio
        .store
        .with(|db| uploads::job(db, id))
        .unwrap()
        .request;
    request.publish_at = Some("2020-01-01T12:00:00Z".into());
    let json = serde_json::to_string(&request).unwrap();
    desk.studio
        .store
        .with(|db| Ok(db.execute("UPDATE uploads SET request_json = ?1", [json])?))
        .unwrap();
    desk.fake.world().offline = false;
    desk.studio.resume(id).unwrap();
    assert!(desk
        .until(id, "falhou")
        .error
        .contains("horário marcado já passou"));
    desk.studio.cancel(id).unwrap();

    desk.fake.world().offline = true;
    let id = desk.send(&bytes(1000));
    desk.wait(id, |u| u.state == "enviando");
    sample(&desk.dir, "aula.mp4", b"outro video");
    desk.fake.world().offline = false;
    assert!(desk.until(id, "falhou").error.contains("mudou"));
    assert!(desk.fake.world().sessions.is_empty());
}

#[test]
fn after_reopening_it_continues_only_when_asked() {
    let desk = Desk::new();
    let content = bytes(3_000_000);
    desk.fake.world().faults.push_back(Fault::Drop(1_500_000));
    // O primeiro aplicativo recebe a queda e fecha antes de tentar de novo.
    let id = desk.send(&content);
    desk.wait(id, |_| {
        desk.fake
            .world()
            .sessions
            .first()
            .is_some_and(|s| s.received.len() == 1_500_000)
    });
    desk.studio.pause(id).unwrap();
    desk.until(id, "pausado");
    desk.studio
        .store
        .with(|db| Ok(db.execute("UPDATE uploads SET state = 'enviando'", [])?))
        .unwrap();

    let store = Arc::new(Store::open(&desk.dir.0));
    let (second, _) = studio(&store, &desk.fake);
    second
        .vault
        .set(&session_key(id), &desk.session(id).unwrap())
        .unwrap();
    Arc::clone(&second).start();
    let paused = desk.until(id, "pausado");
    assert!(paused.error.contains("fechado"));
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(desk.upload(id).state, "pausado");
    second.resume(id).unwrap();
    desk.until(id, "enviado");
    let world = desk.fake.world();
    assert_eq!((world.sessions.len(), world.videos.len()), (1, 1));
    assert!(world.sessions[0].received == content);
}

#[test]
fn thumbnail_processing_and_publication_are_followed() {
    let desk = Desk::new();
    let with_thumb = |db: &mut rusqlite::Connection| {
        let id = ready(db, &desk.dir, b"video").id;
        let thumb = files::inspect(&sample(&desk.dir, "capa.png", PNG), FileKind::Thumb)?;
        let video = files::attach(db, id, FileKind::Thumb, &thumb)?;
        Ok(uploads::create(db, id, &seen(&video), Utc::now())?.id)
    };
    desk.fake.world().refuse_thumb = Some((403, "forbidden"));
    let id = desk.studio.store.with(with_thumb).unwrap();
    desk.studio.wake();
    let upload = desk.wait(id, |u| u.thumb == "falhou");
    assert_eq!(upload.state, "enviado");
    assert!(upload.error.contains("thumbnail não"), "{}", upload.error);
    desk.fake.world().refuse_thumb = None;
    desk.studio.retry(id).unwrap();
    let upload = desk.wait(id, |u| u.thumb == "ok");
    assert_eq!(upload.error, "");
    assert_eq!(
        desk.fake.world().thumbs,
        [("video1".to_owned(), PNG.to_vec())]
    );

    desk.fake.world().videos[0]["status"]["uploadStatus"] = json!("processed");
    desk.wait(id, |u| u.remote_state == "pronto");
    assert_eq!(desk.stage(id), "enviado");

    // Agendado: vira público no YouTube e o cartão acompanha.
    let mut request = desk
        .studio
        .store
        .with(|db| uploads::job(db, id))
        .unwrap()
        .request;
    request.visibility = "scheduled".into();
    request.publish_at = Some((Utc::now() - TimeDelta::minutes(1)).to_rfc3339());
    let json = serde_json::to_string(&request).unwrap();
    desk.studio
        .store
        .with(|db| Ok(db.execute("UPDATE uploads SET request_json = ?1", [json])?))
        .unwrap();
    desk.fake.world().videos[0]["status"]["privacyStatus"] = json!("public");
    desk.studio.wake();
    desk.wait(id, |u| u.remote_privacy == "public");
    assert_eq!(desk.stage(id), "publicado");
}

#[test]
fn a_shorts_thumbnail_waits_for_processing() {
    let desk = Desk::new();
    let id = desk
        .studio
        .store
        .with(|db| {
            let id = ready(db, &desk.dir, b"video").id;
            let thumb = files::inspect(&sample(&desk.dir, "capa.png", PNG), FileKind::Thumb)?;
            files::attach(db, id, FileKind::Thumb, &thumb)?;
            let patch = VideoPatch {
                format: Some("short".into()),
                ..VideoPatch::default()
            };
            let video = videos::update(db, id, patch)?;
            Ok(uploads::create(db, id, &seen(&video), Utc::now())?.id)
        })
        .unwrap();
    desk.studio.wake();
    desk.until(id, "enviado");
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(desk.upload(id).thumb, "pendente");
    desk.fake.world().videos[0]["status"]["uploadStatus"] = json!("processed");
    desk.wait(id, |u| u.thumb == "ok");
}

#[test]
fn login_connects_and_disconnecting_revokes() {
    let desk = Desk::new();
    let studio = &desk.studio;
    studio
        .store
        .with(|db| Ok(db.execute("DELETE FROM connections", [])?))
        .unwrap();
    studio.vault.delete("canal-UC1").unwrap();
    let links = || studio.store.with(|db| accounts::list(db)).unwrap();

    desk.fake.world().deny_login = true;
    assert!(studio
        .connect(Some(1), false)
        .unwrap_err()
        .to_string()
        .contains("não foi autorizado"));
    desk.fake.world().deny_login = false;
    desk.fake.world().scope = crate::google::SCOPES[0].into();
    assert!(studio
        .connect(Some(1), false)
        .unwrap_err()
        .to_string()
        .contains("Faltou uma permissão"));
    desk.fake.world().scope = crate::google::SCOPES.join(" ");
    assert!(links().is_empty());
    assert_eq!(studio.vault.get("canal-UC1").unwrap(), None);

    assert_eq!(studio.connect(Some(1), false).unwrap(), Some(1));
    assert_eq!(
        (links()[0].title.as_str(), links()[0].status.as_str()),
        ("Canal de teste", "ok")
    );
    assert_eq!(
        studio.vault.get("canal-UC1").unwrap().as_deref(),
        Some("renova-UC1")
    );
    // Entrar com outro canal não troca o que já estava ligado nem deixa autorização sobrando.
    desk.fake.world().youtube_id = "UC2";
    assert!(studio.connect(Some(1), false).is_err());
    assert_eq!(studio.vault.get("canal-UC2").unwrap(), None);
    let second = studio.connect(None, false).unwrap().unwrap();
    assert_eq!(links().len(), 2);

    assert!(studio.disconnect(second).unwrap().revoked);
    assert_eq!(studio.vault.get("canal-UC2").unwrap(), None);
    assert_eq!(desk.fake.world().revoked, 1);
    // Sem internet, a autorização sai daqui mesmo assim, e a pessoa fica sabendo.
    desk.fake.world().offline = true;
    assert!(!studio.disconnect(1).unwrap().revoked);
    assert_eq!(studio.vault.get("canal-UC1").unwrap(), None);
    assert!(links().is_empty());
}

#[test]
fn giving_up_ends_the_login() {
    let desk = Desk::new();
    // Sem resposta da página do Google, o login fica esperando.
    desk.fake.world().offline = true;
    let done = Arc::new(AtomicBool::new(false));
    let waiting = std::thread::spawn({
        let (studio, done) = (Arc::clone(&desk.studio), Arc::clone(&done));
        move || {
            let result = studio.connect(Some(1), false);
            done.store(true, Ordering::SeqCst);
            result
        }
    });
    std::thread::sleep(Duration::from_millis(300));
    assert!(!done.load(Ordering::SeqCst));
    desk.studio.stop_connecting();
    assert_eq!(waiting.join().unwrap().unwrap(), None);
}

#[test]
fn changing_the_credential_or_the_data_ends_old_authorizations() {
    let desk = Desk::new();
    let studio = &desk.studio;
    let status = || {
        studio.store.with(|db| accounts::list(db)).unwrap()[0]
            .status
            .clone()
    };
    let same =
        r#"{"installed":{"client_id":"1.apps.googleusercontent.com","client_secret":"novo"}}"#;
    studio.set_client(same).unwrap();
    assert_eq!(status(), "ok");
    assert!(studio.set_client("{}").is_err());
    assert!(studio.google_state().ready);
    studio.set_client(&same.replace("\"1.", "\"2.")).unwrap();
    assert_eq!(status(), "expirada");
    studio.remove_client().unwrap();
    assert!(!studio.google_state().ready);

    studio
        .store
        .with(|db| Ok(db.execute("UPDATE connections SET status = 'ok'", [])?))
        .unwrap();
    let before = studio.leftovers();
    // Os dados trazidos falam de outro canal, que nunca foi autorizado neste computador.
    studio
        .store
        .with(|db| Ok(db.execute("UPDATE connections SET youtube_id = 'UC5'", [])?))
        .unwrap();
    studio.sweep(&before);
    assert_eq!(studio.vault.get("canal-UC1").unwrap(), None);
    assert_eq!(status(), "expirada");
}

/// Um vídeo com estas playlists marcadas, já na fila.
fn listed(desk: &Desk, lists: &[&str]) -> i64 {
    desk.studio
        .store
        .with(|db| {
            db.execute("UPDATE connections SET playlists = 1", [])?;
            Ok(())
        })
        .unwrap();
    desk.studio.sync_playlists(1).unwrap();
    desk.send_as(
        b"conteudo",
        VideoPatch {
            playlists: Some(lists.iter().map(|id| id.to_string()).collect()),
            ..Default::default()
        },
    )
}

#[test]
fn a_video_goes_into_its_playlists_once() {
    let desk = Desk::new();
    // A primeira tentativa é recusada; a segunda vale, mas a resposta se perde no caminho.
    desk.fake.world().refuse_list = [(409, "aborted"), (0, "")].into();
    let id = listed(&desk, &["PLa", "PLb"]);
    desk.wait(id, |u| u.playlists == "ok");
    let upload = desk.upload(id);
    assert_eq!(
        (upload.state.as_str(), upload.playlists_error.as_str()),
        ("enviado", "")
    );
    let pair = |list: &str| (list.to_owned(), "video1".to_owned());
    assert_eq!(desk.fake.world().listed, [pair("PLa"), pair("PLb")]);
}

#[test]
fn a_playlist_that_is_gone_is_told_and_can_be_retried() {
    let desk = Desk::new();
    let id = listed(&desk, &["PLb", "PLa"]);
    desk.wait(id, |u| u.playlists == "ok");
    // Outra vez, agora sem a primeira.
    desk.fake.world().playlists.remove(1);
    desk.fake.world().listed.clear();
    desk.studio
        .store
        .with(|db| uploads::set_playlists(db, id, "falhou", "x"))
        .unwrap();
    desk.studio.retry(id).unwrap();
    let upload = desk.wait(id, |u| u.playlists == "falhou" && u.playlists_error != "x");
    assert!(
        upload
            .playlists_error
            .contains("“Curtos”: A playlist não existe mais."),
        "{}",
        upload.playlists_error
    );
    // As outras não são prejudicadas, e o envio continua valendo.
    assert_eq!(desk.fake.world().listed.len(), 1);
    assert_eq!(
        (upload.state.as_str(), upload.error.as_str()),
        ("enviado", "")
    );
}

#[test]
fn playlists_need_their_own_permission() {
    let desk = Desk::new();
    let link = |desk: &Desk| {
        desk.studio
            .store
            .with(|db| accounts::list(db))
            .unwrap()
            .remove(0)
    };
    let known = |desk: &Desk| {
        desk.studio
            .store
            .with(|db| crate::playlists::list(db))
            .unwrap()
            .into_iter()
            .map(|list| list.title)
            .collect::<Vec<_>>()
    };
    // A pessoa desmarcou a caixa na página do Google: o resto funciona igual.
    desk.studio.connect(Some(1), true).unwrap().unwrap();
    assert!(!link(&desk).playlists);
    assert!(known(&desk).is_empty());

    desk.fake.world().scope += &format!(" {}", crate::google::PLAYLISTS);
    desk.studio.connect(Some(1), true).unwrap().unwrap();
    assert!(link(&desk).playlists);
    assert_eq!(known(&desk), ["Aulas", "Curtos"]);

    desk.studio.disconnect(1).unwrap();
    assert!(known(&desk).is_empty());
    assert!(desk.studio.sync_playlists(1).is_err());
}
