//! Regras e registro dos envios. Quem conversa com o YouTube é o `sender`.

use crate::error::{AppError, Result};
use crate::files::{self, FileRef, Kind};
use crate::google::{Metadata, Remote};
use crate::playlists::{self, Chosen};
use crate::videos::{self, Video, VideoPatch};
use chrono::{DateTime, SecondsFormat, TimeDelta, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

/// Folga entre a confirmação e o horário marcado, para dar tempo de o vídeo chegar.
const SCHEDULE_MARGIN: TimeDelta = TimeDelta::minutes(15);

pub const OPEN: &str = "('fila', 'enviando', 'pausado', 'falhou')";
/// Um vídeo que chegou ao YouTube e continua lá.
const DELIVERED: &str = "state = 'enviado' AND remote_state NOT IN ('recusado', 'removido')";

/// O que a pessoa confirmou. Fica só no banco deste computador.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Request {
    pub title: String,
    pub description: String,
    pub tags: Vec<String>,
    pub category: String,
    pub language: String,
    pub visibility: String,
    pub publish_at: Option<String>,
    pub made_for_kids: bool,
    pub synthetic: bool,
    pub format: String,
    pub file: FileRef,
    pub thumb: Option<FileRef>,
    /// Os envios anteriores a esta opção não têm o campo.
    #[serde(default)]
    pub playlists: Vec<Chosen>,
}

impl Request {
    pub fn metadata(&self) -> Metadata<'_> {
        Metadata {
            title: &self.title,
            description: &self.description,
            tags: &self.tags,
            category: &self.category,
            language: &self.language,
            visibility: &self.visibility,
            publish_at: self.publish_at.as_deref(),
            made_for_kids: self.made_for_kids,
            synthetic: self.synthetic,
        }
    }

    /// Com a data vencida, o YouTube publicaria na mesma hora.
    pub fn schedule_passed(&self, now: DateTime<Utc>) -> bool {
        self.visibility == "scheduled"
            && self
                .publish_at
                .as_deref()
                .and_then(|at| DateTime::parse_from_rfc3339(at).ok())
                .is_none_or(|at| at <= now)
    }
}

/// O que a tela recebe: sem o caminho do arquivo.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Upload {
    pub id: i64,
    pub video_id: i64,
    pub title: String,
    pub visibility: String,
    pub publish_at: Option<String>,
    pub state: String,
    pub sent: i64,
    pub total: i64,
    pub remote_id: Option<String>,
    pub remote_state: String,
    pub remote_privacy: String,
    pub thumb: String,
    pub playlists: String,
    pub playlists_error: String,
    pub error: String,
    pub created_at: String,
    pub finished_at: Option<String>,
}

/// Um envio com tudo que o `sender` precisa.
#[derive(Debug, Clone)]
pub struct Job {
    pub id: i64,
    pub video_id: i64,
    pub youtube_id: String,
    pub request: Request,
    pub state: String,
    pub sent: u64,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub remote_id: Option<String>,
    pub remote_state: String,
    pub remote_privacy: String,
    pub thumb: String,
    pub playlists: String,
}

/// O que estava na tela quando a pessoa confirmou.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Seen {
    pub title: String,
    pub channel_id: i64,
    pub visibility: String,
    pub scheduled_at: Option<String>,
    pub made_for_kids: Option<bool>,
    pub playlists: Vec<String>,
    pub file: String,
}

fn request_from(row: &Row) -> rusqlite::Result<Request> {
    let json: String = row.get("request_json")?;
    serde_json::from_str(&json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, error.into())
    })
}

fn from_row(row: &Row) -> rusqlite::Result<Upload> {
    let request = request_from(row)?;
    Ok(Upload {
        id: row.get("id")?,
        video_id: row.get("video_id")?,
        title: request.title,
        visibility: request.visibility,
        publish_at: request.publish_at,
        state: row.get("state")?,
        sent: row.get("sent")?,
        total: row.get("total")?,
        remote_id: row.get("remote_id")?,
        remote_state: row.get("remote_state")?,
        remote_privacy: row.get("remote_privacy")?,
        thumb: row.get("thumb")?,
        playlists: row.get("playlists")?,
        playlists_error: row.get("playlists_error")?,
        error: row.get("error")?,
        created_at: row.get("created_at")?,
        finished_at: row.get("finished_at")?,
    })
}

fn job_from(row: &Row) -> rusqlite::Result<Job> {
    Ok(Job {
        id: row.get("id")?,
        video_id: row.get("video_id")?,
        youtube_id: row.get("youtube_id")?,
        request: request_from(row)?,
        state: row.get("state")?,
        sent: row.get::<_, i64>("sent")? as u64,
        started_at: row.get("started_at")?,
        finished_at: row.get("finished_at")?,
        remote_id: row.get("remote_id")?,
        remote_state: row.get("remote_state")?,
        remote_privacy: row.get("remote_privacy")?,
        thumb: row.get("thumb")?,
        playlists: row.get("playlists")?,
    })
}

/// Os dos vídeos em uso: na lixeira, o histórico espera junto com o vídeo.
pub fn list(db: &Connection) -> Result<Vec<Upload>> {
    let mut statement = db.prepare(
        "SELECT u.* FROM uploads u JOIN videos v ON v.id = u.video_id
         WHERE v.deleted_at IS NULL ORDER BY u.id",
    )?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn get(db: &Connection, id: i64) -> Result<Upload> {
    db.query_row("SELECT * FROM uploads WHERE id = ?1", [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound("O envio"))
}

pub fn job(db: &Connection, id: i64) -> Result<Job> {
    db.query_row("SELECT * FROM uploads WHERE id = ?1", [id], job_from)
        .optional()?
        .ok_or(AppError::NotFound("O envio"))
}

/// Todos os envios que atendem a uma condição fixa do código.
pub fn jobs(db: &Connection, condition: &str) -> Result<Vec<Job>> {
    let mut statement = db.prepare(&format!(
        "SELECT * FROM uploads WHERE {condition} ORDER BY id"
    ))?;
    let rows = statement.query_map([], job_from)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

// Travas -----------------------------------------------------------------------

/// Situação do envio em aberto deste vídeo, se houver um.
pub fn open_state(db: &Connection, video_id: i64) -> Result<Option<String>> {
    Ok(db
        .query_row(
            &format!("SELECT state FROM uploads WHERE video_id = ?1 AND state IN {OPEN}"),
            [video_id],
            |row| row.get(0),
        )
        .optional()?)
}

fn delivered(db: &Connection, video_id: i64) -> Result<Option<Request>> {
    Ok(db
        .query_row(
            &format!("SELECT request_json FROM uploads WHERE video_id = ?1 AND {DELIVERED}"),
            [video_id],
            request_from,
        )
        .optional()?)
}

fn in_queue() -> AppError {
    AppError::Conflict(
        "Este vídeo está na fila de envio. Para mudar algo, cancele o envio antes.".into(),
    )
}

fn already_sent() -> AppError {
    AppError::Conflict("Este vídeo já foi enviado. Mude pelo YouTube Studio.".into())
}

pub fn require_unlocked(db: &Connection, video_id: i64) -> Result<()> {
    if open_state(db, video_id)?.is_some() {
        return Err(in_queue());
    }
    if delivered(db, video_id)?.is_some() {
        return Err(already_sent());
    }
    Ok(())
}

/// O que já foi confirmado ou enviado não pode mudar aqui, para a tela nunca mostrar
/// algo diferente do que está no YouTube.
pub fn allow_edit(db: &Connection, video_id: i64, patch: &VideoPatch) -> Result<()> {
    let (texts, date) = (patch.touches_publication(), patch.scheduled_at.is_some());
    if !texts && !date {
        return Ok(());
    }
    if open_state(db, video_id)?.is_some() {
        return Err(in_queue());
    }
    match delivered(db, video_id)? {
        Some(request) if texts || request.visibility == "scheduled" => Err(already_sent()),
        _ => Ok(()),
    }
}

// Confirmação ------------------------------------------------------------------

fn stamp(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn build(
    db: &Connection,
    video: &Video,
    seen: &Seen,
    now: DateTime<Utc>,
) -> Result<(String, Request)> {
    let need = |message: &str| Err(AppError::invalid(message));
    let Some(file) = files::get(db, video.id, Kind::Video)? else {
        return need("Escolha o arquivo do vídeo.");
    };
    let same = video.title == seen.title
        && video.channel_id == seen.channel_id
        && video.visibility == seen.visibility
        && (video.visibility != "scheduled" || video.scheduled_at == seen.scheduled_at)
        && video.made_for_kids == seen.made_for_kids
        && video.playlists == seen.playlists
        && files::file_name(&file.path) == seen.file;
    if !same {
        return Err(AppError::Conflict(
            "O vídeo mudou depois da confirmação. Confira e envie de novo.".into(),
        ));
    }
    let connection: Option<(String, String, bool)> = db
        .query_row(
            "SELECT youtube_id, status, playlists FROM connections WHERE channel_id = ?1",
            [video.channel_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    let youtube_id = match connection {
        Some((_, status, false)) if status == "ok" && !video.playlists.is_empty() => {
            return need("Para usar playlists, conecte o canal de novo e permita as playlists.");
        }
        Some((id, status, _)) if status == "ok" => id,
        Some(_) => return need("A autorização deste canal venceu. Conecte de novo em Canais."),
        None => return need("Conecte este canal ao YouTube antes de enviar."),
    };
    let Some(made_for_kids) = video.made_for_kids else {
        return need("Responda se o vídeo é feito para crianças.");
    };
    if [&video.title, &video.description]
        .iter()
        .any(|t| t.contains(['<', '>']))
    {
        return need("O YouTube não aceita os sinais < e > no título nem na descrição.");
    }
    let publish_at = if video.visibility == "scheduled" {
        let Some(at) = &video.scheduled_at else {
            return need("Escolha o dia e o horário da publicação.");
        };
        let earliest = stamp(now + SCHEDULE_MARGIN);
        if *at < earliest {
            return need("Escolha um horário com pelo menos 15 minutos de folga.");
        }
        Some(at.clone())
    } else {
        None
    };
    let playlists = playlists::chosen(db, video.channel_id, &video.playlists)?;
    files::reopen(&file)?;
    let thumb = files::get(db, video.id, Kind::Thumb)?;
    if let Some(thumb) = &thumb {
        files::reopen(thumb)?;
    }
    Ok((
        youtube_id,
        Request {
            title: video.title.clone(),
            description: video.description.clone(),
            tags: video.tags.clone(),
            category: video.category.clone(),
            language: video.language.clone(),
            visibility: video.visibility.clone(),
            publish_at,
            made_for_kids,
            synthetic: video.synthetic,
            format: video.format.clone(),
            file,
            thumb,
            playlists,
        },
    ))
}

/// Coloca na fila exatamente o que foi confirmado na tela.
pub fn create(
    db: &mut Connection,
    video_id: i64,
    seen: &Seen,
    now: DateTime<Utc>,
) -> Result<Upload> {
    let tx = db.transaction()?;
    let video = videos::get(&tx, video_id)?;
    require_unlocked(&tx, video_id)?;
    let (youtube_id, request) = build(&tx, &video, seen, now)?;
    tx.execute(
        "DELETE FROM uploads WHERE video_id = ?1 AND state = 'cancelado'",
        [video_id],
    )?;
    let json = serde_json::to_string(&request)
        .map_err(|_| AppError::invalid("Não foi possível preparar o envio."))?;
    let later = |wanted: bool| if wanted { "pendente" } else { "" };
    tx.execute(
        "INSERT INTO uploads (video_id, youtube_id, request_json, total, thumb, playlists)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            video_id,
            youtube_id,
            json,
            request.file.size as i64,
            later(request.thumb.is_some()),
            later(!request.playlists.is_empty()),
        ],
    )?;
    let upload = get(&tx, tx.last_insert_rowid())?;
    tx.commit()?;
    Ok(upload)
}

// Mudanças de situação -----------------------------------------------------------

/// Muda a situação só se ela ainda for uma das esperadas. Devolve se mudou.
pub fn change(db: &Connection, id: i64, from: &[&str], to: &str, error: &str) -> Result<bool> {
    let changed = db.execute(
        "UPDATE uploads
         SET state = ?2, error = ?3,
             finished_at = CASE WHEN ?2 = 'cancelado' THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END
         WHERE id = ?1 AND state IN (SELECT value FROM json_each(?4))",
        params![id, to, error, serde_json::json!(from).to_string()],
    )?;
    Ok(changed > 0)
}

/// Pega o próximo da fila e já o marca como em andamento.
pub fn claim(db: &mut Connection) -> Result<Option<Job>> {
    // Toda transação reserva o banco. Com a fila vazia, que é o normal, basta olhar.
    if !db
        .prepare("SELECT 1 FROM uploads WHERE state = 'fila'")?
        .exists([])?
    {
        return Ok(None);
    }
    let tx = db.transaction()?;
    let next: Option<i64> = tx
        .query_row(
            "SELECT id FROM uploads WHERE state = 'fila' ORDER BY id LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()?;
    let Some(id) = next else { return Ok(None) };
    change(&tx, id, &["fila"], "enviando", "")?;
    let found = job(&tx, id)?;
    tx.commit()?;
    Ok(Some(found))
}

pub fn set_sent(db: &Connection, id: i64, sent: u64) -> Result<()> {
    db.execute(
        "UPDATE uploads SET sent = ?2 WHERE id = ?1",
        params![id, sent as i64],
    )?;
    Ok(())
}

/// Precisa estar gravado antes do primeiro byte: depois dele, o vídeo pode já estar no YouTube.
pub fn set_started(db: &Connection, id: i64) -> Result<()> {
    let changed = db.execute(
        "UPDATE uploads
         SET sent = 0, started_at = coalesce(started_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
         WHERE id = ?1 AND state = 'enviando'",
        [id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("O envio"));
    }
    Ok(())
}

/// Situação do vídeo no YouTube e o motivo, se ele foi recusado.
fn remote_state(remote: &Remote) -> (&'static str, String) {
    let reason = match remote.reason.as_str() {
        "duplicate" => "O YouTube recusou: este vídeo já existe no canal.",
        "copyright" => "O YouTube recusou por direitos autorais.",
        "length" => "O YouTube recusou: o vídeo é longo demais para este canal.",
        "inappropriate" | "termsOfUse" | "legal" | "trademark" | "claim" => {
            "O YouTube recusou por causa das regras da plataforma."
        }
        "codec" | "conversion" | "invalidFile" => "O YouTube não conseguiu ler este arquivo.",
        "emptyFile" => "O arquivo chegou vazio ao YouTube.",
        "tooSmall" => "O arquivo é pequeno demais para o YouTube.",
        "uploadAborted" => "O YouTube registrou o envio como interrompido.",
        "uploaderAccountClosed" | "uploaderAccountSuspended" => {
            "O YouTube recusou: a conta do canal está suspensa ou encerrada."
        }
        _ => "O YouTube recusou este vídeo. Veja o motivo no YouTube Studio.",
    };
    match remote.status.as_str() {
        "processed" => ("pronto", String::new()),
        "failed" | "rejected" => ("recusado", reason.into()),
        "deleted" => ("removido", String::new()),
        _ => ("processando", String::new()),
    }
}

/// Guarda como o vídeo está no YouTube e leva o cartão para a etapa certa.
pub fn record(db: &mut Connection, id: i64, remote: &Remote) -> Result<()> {
    let tx = db.transaction()?;
    let known = job(&tx, id)?;
    let (state, reason) = remote_state(remote);
    tx.execute(
        "UPDATE uploads
         SET state = 'enviado', sent = total, remote_id = ?2, remote_state = ?3,
             remote_privacy = ?4,
             error = CASE WHEN ?5 <> '' THEN ?5 WHEN thumb = 'falhou' THEN error ELSE '' END,
             finished_at = coalesce(finished_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
         WHERE id = ?1",
        params![id, remote.id, state, remote.privacy, reason],
    )?;
    let stage = videos::get_any(&tx, known.video_id)?.stage;
    let first = known.state != "enviado";
    let next = match (state, remote.privacy.as_str()) {
        ("recusado" | "removido", _) => None,
        (_, "public") => Some("publicado"),
        _ if first => Some("enviado"),
        _ => None,
    };
    // Depois da primeira vez, só acompanha a virada para público.
    if let Some(next) = next.filter(|next| *next != stage && (first || stage == "enviado")) {
        videos::move_in(&tx, known.video_id, next, None)?;
    }
    Ok(tx.commit()?)
}

pub fn set_removed(db: &Connection, id: i64) -> Result<()> {
    db.execute(
        "UPDATE uploads SET remote_state = 'removido', error = '' WHERE id = ?1 AND state = 'enviado'",
        [id],
    )?;
    Ok(())
}

pub fn set_thumb(db: &Connection, id: i64, thumb: &str, error: &str) -> Result<()> {
    db.execute(
        "UPDATE uploads SET thumb = ?2, error = ?3 WHERE id = ?1",
        params![id, thumb, error],
    )?;
    Ok(())
}

pub fn set_playlists(db: &Connection, id: i64, playlists: &str, error: &str) -> Result<()> {
    db.execute(
        "UPDATE uploads SET playlists = ?2, playlists_error = ?3 WHERE id = ?1",
        params![id, playlists, error],
    )?;
    Ok(())
}

/// Tira da lista um envio cancelado.
pub fn forget(db: &Connection, id: i64) -> Result<()> {
    match db.execute(
        "DELETE FROM uploads WHERE id = ?1 AND state = 'cancelado'",
        [id],
    )? {
        0 => Err(AppError::Conflict(
            "Só dá para tirar da lista um envio cancelado.".into(),
        )),
        _ => Ok(()),
    }
}

/// Ao abrir o aplicativo, nada volta a ser enviado sem a pessoa pedir.
pub fn recover(db: &Connection) -> Result<()> {
    db.execute(
        "UPDATE uploads SET state = 'pausado', error = 'O aplicativo foi fechado antes do fim.'
         WHERE state IN ('fila', 'enviando')",
        [],
    )?;
    Ok(())
}

/// Dados restaurados podem trazer envios de outro momento, que não podem recomeçar.
pub fn retire(db: &Connection) -> Result<()> {
    db.execute(
        &format!(
            "UPDATE uploads
             SET state = 'cancelado', error = 'Cancelado porque os dados foram trocados.',
                 finished_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
             WHERE state IN {OPEN}"
        ),
        [],
    )?;
    Ok(())
}

pub fn sending(db: &Connection) -> Result<bool> {
    Ok(db
        .prepare("SELECT 1 FROM uploads WHERE state = 'enviando'")?
        .exists([])?)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::{memory, Store, TempDir};
    use crate::files::tests::sample;

    pub fn connect(db: &Connection, channel_id: i64, youtube_id: &str) {
        db.execute(
            "INSERT INTO connections (channel_id, youtube_id, title) VALUES (?1, ?2, 'Canal')",
            params![channel_id, youtube_id],
        )
        .unwrap();
    }

    /// Um vídeo com arquivo de verdade, pronto para enviar como privado.
    pub fn ready(db: &mut Connection, dir: &TempDir, bytes: &[u8]) -> Video {
        ready_as(db, dir, "aula.mp4", bytes)
    }

    pub fn ready_as(db: &mut Connection, dir: &TempDir, name: &str, bytes: &[u8]) -> Video {
        let path = sample(dir, name, bytes);
        let file = files::inspect(&path, Kind::Video).unwrap();
        let id = files::create_videos(db, 1, &[file]).unwrap()[0].id;
        let patch = VideoPatch {
            made_for_kids: Some(false),
            ..Default::default()
        };
        videos::update(db, id, patch).unwrap()
    }

    /// A linha de envio olha a fila o tempo todo. Se isso reservasse o banco, o aplicativo
    /// inteiro esperaria junto quando outro programa o estivesse usando.
    #[test]
    fn an_empty_queue_never_waits_for_the_database() {
        let dir = TempDir::new();
        let store = Store::open(&dir.0);
        let other = Connection::open(store.path()).unwrap();
        other.execute_batch("BEGIN IMMEDIATE").unwrap();
        let started = std::time::Instant::now();
        assert!(store.with(claim).unwrap().is_none());
        assert!(started.elapsed() < std::time::Duration::from_secs(1));
    }

    pub fn seen(video: &Video) -> Seen {
        Seen {
            title: video.title.clone(),
            channel_id: video.channel_id,
            visibility: video.visibility.clone(),
            scheduled_at: video.scheduled_at.clone(),
            made_for_kids: video.made_for_kids,
            playlists: video.playlists.clone(),
            file: video.file.as_ref().unwrap().name.clone(),
        }
    }

    pub fn remote(status: &str, privacy: &str) -> Remote {
        Remote {
            id: "abc123".into(),
            channel_id: "UC1".into(),
            privacy: privacy.into(),
            status: status.into(),
            reason: String::new(),
        }
    }

    fn message<T>(result: Result<T>) -> String {
        result.err().expect("deveria recusar").to_string()
    }

    #[test]
    fn nothing_is_queued_until_everything_is_ready() {
        let dir = TempDir::new();
        let mut db = memory();
        let video = ready(&mut db, &dir, b"conteudo");
        let id = video.id;
        let now = Utc::now();
        assert!(message(create(&mut db, id, &seen(&video), now)).contains("Conecte este canal"));
        connect(&db, 1, "UC1");
        db.execute("UPDATE connections SET status = 'expirada'", [])
            .unwrap();
        assert!(message(create(&mut db, id, &seen(&video), now)).contains("venceu"));
        db.execute("UPDATE connections SET status = 'ok'", [])
            .unwrap();

        db.execute("UPDATE drafts SET made_for_kids = NULL", [])
            .unwrap();
        let mut unanswered = seen(&video);
        unanswered.made_for_kids = None;
        assert!(message(create(&mut db, id, &unanswered, now)).contains("crianças"));
        db.execute(
            "UPDATE drafts SET made_for_kids = 0, description = 'a <b>'",
            [],
        )
        .unwrap();
        assert!(message(create(&mut db, id, &seen(&video), now)).contains("< e >"));
        db.execute("UPDATE drafts SET description = ''", [])
            .unwrap();

        // O que foi confirmado precisa ser o que está gravado.
        let mut stale = seen(&video);
        stale.visibility = "public".into();
        assert!(message(create(&mut db, id, &stale, now)).contains("mudou"));
        let mut stale = seen(&video);
        stale.made_for_kids = Some(true);
        assert!(message(create(&mut db, id, &stale, now)).contains("mudou"));

        // Playlists: com permissão e ainda no canal.
        let mut listed = seen(&video);
        listed.playlists = vec!["PL1".into()];
        db.execute("UPDATE drafts SET playlists_json = '[\"PL1\"]'", [])
            .unwrap();
        assert!(message(create(&mut db, id, &listed, now)).contains("permita as playlists"));
        db.execute("UPDATE connections SET playlists = 1", [])
            .unwrap();
        assert!(message(create(&mut db, id, &listed, now)).contains("não está mais neste canal"));
        db.execute("UPDATE drafts SET playlists_json = '[]'", [])
            .unwrap();

        std::fs::write(dir.0.join("aula.mp4"), b"outro conteudo").unwrap();
        assert!(message(create(&mut db, id, &seen(&video), now)).contains("mudou depois"));
        std::fs::remove_file(dir.0.join("aula.mp4")).unwrap();
        assert!(message(create(&mut db, id, &seen(&video), now)).contains("não está mais"));
        assert!(list(&db).unwrap().is_empty());
    }

    #[test]
    fn schedules_need_a_future_time() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let id = ready(&mut db, &dir, b"x").id;
        let now = DateTime::parse_from_rfc3339("2030-01-01T12:00:00Z")
            .unwrap()
            .to_utc();
        let mut at = |when: Option<&str>| {
            let patch = VideoPatch {
                visibility: Some("scheduled".into()),
                scheduled_at: Some(when.map(String::from)),
                ..Default::default()
            };
            let video = videos::update(&mut db, id, patch).unwrap();
            create(&mut db, id, &seen(&video), now)
        };
        assert!(message(at(None)).contains("dia e o horário"));
        assert!(message(at(Some("2029-12-31T12:00:00Z"))).contains("folga"));
        assert!(message(at(Some("2030-01-01T12:14:59Z"))).contains("folga"));
        let upload = at(Some("2030-01-01T12:15:00Z")).unwrap();
        assert_eq!(upload.publish_at.as_deref(), Some("2030-01-01T12:15:00Z"));

        let request = job(&db, upload.id).unwrap().request;
        assert!(!request.schedule_passed(now));
        assert!(request.schedule_passed(now + TimeDelta::minutes(15)));
        let broken = Request {
            publish_at: None,
            ..request
        };
        assert!(broken.schedule_passed(now));
    }

    #[test]
    fn queued_and_sent_videos_are_locked() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let video = ready(&mut db, &dir, b"x");
        let id = video.id;
        let upload = create(&mut db, id, &seen(&video), Utc::now()).unwrap();
        assert!(!serde_json::to_string(&upload).unwrap().contains("path"));

        let title = || VideoPatch {
            title: Some("Outro".into()),
            ..Default::default()
        };
        let date = || VideoPatch {
            scheduled_at: Some(Some("2030-01-01T00:00:00Z".into())),
            ..Default::default()
        };
        assert!(message(videos::update(&mut db, id, title())).contains("cancele o envio"));
        assert!(videos::update(&mut db, id, date()).is_err());
        assert!(videos::delete(&db, id).is_err());
        assert!(files::detach(&mut db, id, Kind::Video).is_err());
        assert!(create(&mut db, id, &seen(&video), Utc::now()).is_err());
        // Anotações pessoais não vão ao YouTube, então continuam livres.
        let idea = VideoPatch {
            idea: Some("Lembrar".into()),
            ..Default::default()
        };
        videos::update(&mut db, id, idea).unwrap();

        assert!(change(&db, upload.id, &["fila"], "cancelado", "").unwrap());
        assert!(!change(&db, upload.id, &["fila"], "enviando", "").unwrap());
        videos::update(&mut db, id, title()).unwrap();

        let video = videos::get(&db, id).unwrap();
        let again = create(&mut db, id, &seen(&video), Utc::now()).unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
        claim(&mut db).unwrap().unwrap();
        assert!(claim(&mut db).unwrap().is_none());
        record(&mut db, again.id, &remote("uploaded", "private")).unwrap();
        assert!(message(videos::update(&mut db, id, title())).contains("já foi enviado"));
        // Um vídeo privado ainda pode ter o dia planejado mudado.
        videos::update(&mut db, id, date()).unwrap();
        assert!(create(&mut db, id, &seen(&video), Utc::now()).is_err());

        // Se ele sumiu do YouTube, dá para mandar de novo.
        set_removed(&db, again.id).unwrap();
        let video = videos::get(&db, id).unwrap();
        create(&mut db, id, &seen(&video), Utc::now()).unwrap();
    }

    #[test]
    fn the_card_follows_what_youtube_says() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let video = ready(&mut db, &dir, b"x");
        let id = create(&mut db, video.id, &seen(&video), Utc::now())
            .unwrap()
            .id;
        let stage = |db: &Connection| videos::get(db, video.id).unwrap().stage;

        record(&mut db, id, &remote("uploaded", "private")).unwrap();
        assert_eq!(stage(&db), "enviado");
        assert_eq!(get(&db, id).unwrap().remote_state, "processando");
        record(&mut db, id, &remote("processed", "public")).unwrap();
        assert_eq!(stage(&db), "publicado");
        // Quem mudou o cartão de lugar à mão não é contrariado.
        videos::move_to(&mut db, video.id, "revisao", None).unwrap();
        record(&mut db, id, &remote("processed", "public")).unwrap();
        assert_eq!(stage(&db), "revisao");

        let refused = Remote {
            reason: "duplicate".into(),
            ..remote("rejected", "private")
        };
        record(&mut db, id, &refused).unwrap();
        let upload = get(&db, id).unwrap();
        assert_eq!(upload.remote_state, "recusado");
        assert!(upload.error.contains("já existe"));
    }

    #[test]
    fn requests_from_before_playlists_still_open() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let video = ready(&mut db, &dir, b"x");
        let id = create(&mut db, video.id, &seen(&video), Utc::now())
            .unwrap()
            .id;
        db.execute(
            "UPDATE uploads SET request_json = json_remove(request_json, '$.playlists')",
            [],
        )
        .unwrap();
        assert!(job(&db, id).unwrap().request.playlists.is_empty());
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    /// O YouTube não sabe da lixeira: o vídeo continua lá e pode virar público enquanto isso.
    #[test]
    fn a_sent_video_in_the_trash_keeps_its_history() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let video = ready(&mut db, &dir, b"x");
        let id = create(&mut db, video.id, &seen(&video), Utc::now())
            .unwrap()
            .id;
        record(&mut db, id, &remote("uploaded", "private")).unwrap();
        videos::delete(&db, video.id).unwrap();
        assert!(list(&db).unwrap().is_empty());
        record(&mut db, id, &remote("processed", "public")).unwrap();
        videos::restore(&db, video.id).unwrap();
        assert_eq!(videos::get(&db, video.id).unwrap().stage, "publicado");
        assert_eq!(list(&db).unwrap()[0].remote_id.as_deref(), Some("abc123"));
        // Continua valendo como enviado: não dá para mandar outra vez.
        assert!(create(&mut db, video.id, &seen(&video), Utc::now()).is_err());
    }

    #[test]
    fn nothing_restarts_by_itself() {
        let dir = TempDir::new();
        let mut db = memory();
        connect(&db, 1, "UC1");
        let video = ready(&mut db, &dir, b"x");
        let id = create(&mut db, video.id, &seen(&video), Utc::now())
            .unwrap()
            .id;
        claim(&mut db).unwrap().unwrap();
        assert!(sending(&db).unwrap());
        assert!(forget(&db, id).is_err());
        recover(&db).unwrap();
        assert_eq!(get(&db, id).unwrap().state, "pausado");
        retire(&db).unwrap();
        assert_eq!(get(&db, id).unwrap().state, "cancelado");
        assert!(claim(&mut db).unwrap().is_none());
        forget(&db, id).unwrap();
        assert!(list(&db).unwrap().is_empty());
    }
}
