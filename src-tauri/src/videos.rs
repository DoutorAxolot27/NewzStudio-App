//! Vídeos: canal, etapa, roteiro, data planejada, rascunho dos metadados e lixeira.

use crate::error::{AppError, Result};
use crate::files::{FileInfo, Shape};
use crate::presets::{self, PresetInput};
use crate::validate::{
    self, present, CATEGORIES, DESCRIPTION_MAX, FORMATS, STAGES, TITLE_MAX, VISIBILITIES,
};
use crate::{channels, projects, uploads};
use rusqlite::{params, Connection, OptionalExtension, Row, Transaction};
use serde::{Deserialize, Serialize};

pub const IDEA_MAX: usize = 10_000;
pub const SCRIPT_MAX: usize = 200_000;
/// Dias que um vídeo excluído ainda pode voltar.
const TRASH_DAYS: u32 = 30;

const SELECT: &str = "SELECT v.*, d.description, d.tags_json, d.language, d.category,
        d.visibility, d.made_for_kids, d.synthetic, d.playlists_json,
        f.path AS file_path, f.size AS file_size, f.width, f.height, f.seconds,
        t.path AS thumb_path, t.size AS thumb_size
    FROM videos v
    JOIN drafts d ON d.video_id = v.id
    LEFT JOIN files f ON f.video_id = v.id AND f.kind = 'video'
    LEFT JOIN files t ON t.video_id = v.id AND t.kind = 'thumb'";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: i64,
    pub project_id: Option<i64>,
    pub channel_id: i64,
    pub title: String,
    pub idea: String,
    pub script: String,
    pub stage: String,
    pub format: String,
    pub scheduled_at: Option<String>,
    pub position: i64,
    pub description: String,
    pub tags: Vec<String>,
    pub language: String,
    pub category: String,
    pub visibility: String,
    /// `None` enquanto a pessoa não responder: o aplicativo nunca adivinha.
    pub made_for_kids: Option<bool>,
    pub synthetic: bool,
    pub playlists: Vec<String>,
    pub file: Option<FileInfo>,
    pub thumb: Option<FileInfo>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct VideoInput {
    pub title: String,
    pub channel_id: i64,
    pub project_id: Option<i64>,
    pub stage: String,
    pub format: String,
    pub scheduled_at: Option<String>,
}

/// Só os campos enviados mudam. `null` em `projectId` ou `scheduledAt` limpa o valor.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct VideoPatch {
    pub title: Option<String>,
    pub channel_id: Option<i64>,
    #[serde(deserialize_with = "present")]
    pub project_id: Option<Option<i64>>,
    pub idea: Option<String>,
    pub script: Option<String>,
    pub format: Option<String>,
    #[serde(deserialize_with = "present")]
    pub scheduled_at: Option<Option<String>>,
    pub description: Option<String>,
    pub tags: Option<Vec<String>>,
    pub language: Option<String>,
    pub category: Option<String>,
    pub visibility: Option<String>,
    pub made_for_kids: Option<bool>,
    pub synthetic: Option<bool>,
    pub playlists: Option<Vec<String>>,
}

impl VideoPatch {
    /// Mexe em algo que vai para o YouTube, além da data.
    pub fn touches_publication(&self) -> bool {
        self.title.is_some()
            || self.channel_id.is_some()
            || self.description.is_some()
            || self.tags.is_some()
            || self.language.is_some()
            || self.category.is_some()
            || self.visibility.is_some()
            || self.made_for_kids.is_some()
            || self.synthetic.is_some()
            || self.playlists.is_some()
    }
}

/// Vídeo movido e a ordem completa da etapa de destino.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Moved {
    pub video: Video,
    pub order: Vec<i64>,
}

/// Um vídeo na lixeira.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trashed {
    pub id: i64,
    pub channel_id: i64,
    pub title: String,
    pub deleted_at: String,
    /// O envio que chegou ao YouTube e continua lá: excluir aqui não apaga de lá.
    pub upload_id: Option<i64>,
}

fn from_row(row: &Row) -> rusqlite::Result<Video> {
    let tags: String = row.get("tags_json")?;
    let shape = Shape::from_row(row)?;
    Ok(Video {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        channel_id: row.get("channel_id")?,
        title: row.get("title")?,
        idea: row.get("idea")?,
        script: row.get("script")?,
        stage: row.get("stage")?,
        format: row.get("format")?,
        scheduled_at: row.get("scheduled_at_utc")?,
        position: row.get("position")?,
        description: row.get("description")?,
        tags: parse_tags(&tags),
        language: row.get("language")?,
        category: row.get("category")?,
        visibility: row.get("visibility")?,
        made_for_kids: row.get("made_for_kids")?,
        synthetic: row.get("synthetic")?,
        playlists: parse_tags(&row.get::<_, String>("playlists_json")?),
        file: FileInfo::from_row(row, "file_path", "file_size")?
            .map(|file| FileInfo { shape, ..file }),
        thumb: FileInfo::from_row(row, "thumb_path", "thumb_size")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

pub fn parse_tags(json: &str) -> Vec<String> {
    serde_json::from_str(json).unwrap_or_default()
}

pub fn tags_json(tags: &[String]) -> String {
    serde_json::Value::from(tags.to_vec()).to_string()
}

pub fn list(db: &Connection) -> Result<Vec<Video>> {
    read(db, "WHERE v.deleted_at IS NULL")
}

/// Também os da lixeira.
pub fn list_all(db: &Connection) -> Result<Vec<Video>> {
    read(db, "")
}

fn read(db: &Connection, condition: &str) -> Result<Vec<Video>> {
    let mut statement = db.prepare(&format!("{SELECT} {condition} ORDER BY v.position, v.id"))?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Um vídeo em uso. Para a tela, o que está na lixeira não existe.
pub fn get(db: &Connection, id: i64) -> Result<Video> {
    one(db, id, "AND v.deleted_at IS NULL")
}

/// Mesmo se estiver na lixeira: o YouTube não sabe dela e continua dando notícias.
pub fn get_any(db: &Connection, id: i64) -> Result<Video> {
    one(db, id, "")
}

fn one(db: &Connection, id: i64, condition: &str) -> Result<Video> {
    db.query_row(
        &format!("{SELECT} WHERE v.id = ?1 {condition}"),
        [id],
        from_row,
    )
    .optional()?
    .ok_or(AppError::NotFound("O vídeo"))
}

pub fn create(db: &mut Connection, input: VideoInput) -> Result<Video> {
    let title = validate::name(&input.title, "título", TITLE_MAX)?;
    let stage = validate::one_of(&input.stage, &STAGES, "etapa")?;
    let format = validate::one_of(&input.format, &FORMATS, "formato")?;
    let scheduled = input
        .scheduled_at
        .as_deref()
        .map(validate::utc)
        .transpose()?;

    let tx = db.transaction()?;
    channels::require_channel(&tx, input.channel_id)?;
    projects::require(&tx, input.project_id)?;
    tx.execute(
        "INSERT INTO videos (project_id, channel_id, title, stage, format, scheduled_at_utc, position)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6,
                 (SELECT coalesce(max(position), -1) + 1 FROM videos WHERE stage = ?4))",
        params![input.project_id, input.channel_id, title, stage, format, scheduled],
    )?;
    let id = tx.last_insert_rowid();
    tx.execute(
        "INSERT INTO drafts (video_id, language) VALUES (?1, ?2)",
        params![id, crate::language::of_videos()],
    )?;
    // Uma ideia ainda não é um vídeo para publicar: recebe o padrão quando avança.
    if stage != "ideia" {
        fill_in(&tx, id)?;
    }
    let video = get(&tx, id)?;
    tx.commit()?;
    Ok(video)
}

/// Leva um padrão que mudou aos vídeos do canal que ainda não foram enviados.
pub fn follow_preset(
    tx: &Transaction,
    channel_id: i64,
    short: bool,
    from: &PresetInput,
    to: &PresetInput,
) -> Result<Vec<Video>> {
    let ids = tx
        .prepare(
            "SELECT id FROM videos
             WHERE channel_id = ?1 AND (format = 'short') = ?2 AND deleted_at IS NULL
               AND stage NOT IN ('ideia', 'enviado', 'publicado')",
        )?
        .query_map(params![channel_id, short], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<i64>>>()?;
    let mut changed = Vec::new();
    for id in ids {
        if uploads::require_unlocked(tx, id).is_err() {
            continue;
        }
        let mut video = get(tx, id)?;
        presets::swap(&mut video, from, to);
        store(tx, &video)?;
        changed.push(get(tx, id)?);
    }
    Ok(changed)
}

/// Preenche com o padrão do canal o que ainda está em branco.
fn fill_in(tx: &Transaction, id: i64) -> Result<()> {
    let mut video = get(tx, id)?;
    if let Some(preset) = presets::find(tx, video.channel_id, &video.format)? {
        presets::swap(&mut video, &PresetInput::default(), &preset);
        store(tx, &video)?;
    }
    Ok(())
}

pub fn update(db: &mut Connection, id: i64, patch: VideoPatch) -> Result<Video> {
    let tx = db.transaction()?;
    let video = update_in(&tx, id, patch)?;
    tx.commit()?;
    Ok(video)
}

/// O mesmo que `update`, como parte de uma transação maior.
pub fn update_in(tx: &Transaction, id: i64, patch: VideoPatch) -> Result<Video> {
    let mut video = get(tx, id)?;
    uploads::allow_edit(tx, id, &patch)?;

    // Primeiro o canal e o formato, que trazem outro padrão; depois, o que a pessoa mandou.
    let (channel_id, format) = (video.channel_id, video.format.clone());
    if let Some(channel_id) = patch.channel_id {
        channels::require_channel(tx, channel_id)?;
        video.channel_id = channel_id;
    }
    if let Some(format) = patch.format {
        video.format = validate::one_of(&format, &FORMATS, "formato")?;
    }
    let moved = video.channel_id != channel_id;
    if moved || video.format != format {
        let to = presets::find(tx, video.channel_id, &video.format)?.unwrap_or_default();
        if moved {
            // As playlists são do outro canal.
            video.playlists.clear();
        }
        if video.stage != "ideia" && uploads::require_unlocked(tx, id).is_ok() {
            let from = presets::find(tx, channel_id, &format)?.unwrap_or_default();
            presets::swap(&mut video, &from, &to);
            if moved {
                video.playlists.clone_from(&to.playlists);
            }
        }
    }

    if let Some(title) = patch.title {
        video.title = validate::name(&title, "título", TITLE_MAX)?;
    }
    if let Some(project_id) = patch.project_id {
        projects::require(tx, project_id)?;
        video.project_id = project_id;
    }
    if let Some(idea) = patch.idea {
        video.idea = validate::text(&idea, "ideia", IDEA_MAX)?;
    }
    if let Some(script) = patch.script {
        video.script = validate::text(&script, "roteiro", SCRIPT_MAX)?;
    }
    if let Some(scheduled_at) = patch.scheduled_at {
        video.scheduled_at = scheduled_at.as_deref().map(validate::utc).transpose()?;
    }
    if let Some(description) = patch.description {
        video.description = validate::text(&description, "descrição", DESCRIPTION_MAX)?;
    }
    if let Some(tags) = patch.tags {
        video.tags = validate::tags(&tags)?;
    }
    if let Some(language) = patch.language {
        video.language = validate::name(&language, "idioma", 20)?;
    }
    if let Some(category) = patch.category {
        video.category = validate::one_of(&category, &CATEGORIES, "categoria")?;
    }
    if let Some(visibility) = patch.visibility {
        video.visibility = validate::one_of(&visibility, &VISIBILITIES, "visibilidade")?;
    }
    if patch.made_for_kids.is_some() {
        video.made_for_kids = patch.made_for_kids;
    }
    if let Some(synthetic) = patch.synthetic {
        video.synthetic = synthetic;
    }
    if let Some(playlists) = patch.playlists {
        video.playlists = validate::playlists(&playlists)?;
    }
    store(tx, &video)?;
    get(tx, id)
}

fn store(tx: &Transaction, video: &Video) -> Result<()> {
    tx.execute(
        "UPDATE videos
         SET title = ?2, channel_id = ?3, project_id = ?4, idea = ?5, script = ?6, format = ?7,
             scheduled_at_utc = ?8, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1",
        params![
            video.id,
            video.title,
            video.channel_id,
            video.project_id,
            video.idea,
            video.script,
            video.format,
            video.scheduled_at
        ],
    )?;
    tx.execute(
        "UPDATE drafts
         SET description = ?2, tags_json = ?3, language = ?4, category = ?5, visibility = ?6,
             made_for_kids = ?7, synthetic = ?8, playlists_json = ?9
         WHERE video_id = ?1",
        params![
            video.id,
            video.description,
            tags_json(&video.tags),
            video.language,
            video.category,
            video.visibility,
            video.made_for_kids,
            video.synthetic,
            tags_json(&video.playlists)
        ],
    )?;
    Ok(())
}

/// Move para uma etapa, antes de `before` ou no fim. Voltar etapas é permitido.
pub fn move_to(db: &mut Connection, id: i64, stage: &str, before: Option<i64>) -> Result<Moved> {
    let tx = db.transaction()?;
    let was_idea = get(&tx, id)?.stage == "ideia";
    let mut moved = move_in(&tx, id, stage, before)?;
    if was_idea && moved.video.stage != "ideia" && uploads::require_unlocked(&tx, id).is_ok() {
        fill_in(&tx, id)?;
        moved.video = get(&tx, id)?;
    }
    tx.commit()?;
    Ok(moved)
}

/// O mesmo que `move_to`, como parte de uma transação maior.
pub fn move_in(tx: &Transaction, id: i64, stage: &str, before: Option<i64>) -> Result<Moved> {
    let stage = validate::one_of(stage, &STAGES, "etapa")?;
    get_any(tx, id)?;

    let mut order = stage_order(tx, &stage)?;
    order.retain(|&other| other != id);
    let index = before
        .and_then(|before| order.iter().position(|&other| other == before))
        .unwrap_or(order.len());
    order.insert(index, id);

    tx.execute(
        "UPDATE videos SET stage = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1",
        params![id, stage],
    )?;
    {
        let mut statement = tx.prepare("UPDATE videos SET position = ?2 WHERE id = ?1")?;
        for (position, video) in order.iter().enumerate() {
            statement.execute(params![video, position as i64])?;
        }
    }
    let video = get_any(tx, id)?;
    Ok(Moved { video, order })
}

fn stage_order(tx: &Transaction, stage: &str) -> Result<Vec<i64>> {
    let mut statement = tx.prepare(
        "SELECT id FROM videos WHERE stage = ?1 AND deleted_at IS NULL ORDER BY position, id",
    )?;
    let rows = statement.query_map([stage], |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

// Lixeira --------------------------------------------------------------------------

fn found(changed: usize) -> Result<()> {
    match changed {
        0 => Err(AppError::NotFound("O vídeo")),
        _ => Ok(()),
    }
}

/// Vai para a lixeira, com os textos, as tarefas e o histórico de envio.
pub fn delete(db: &Connection, id: i64) -> Result<()> {
    if uploads::open_state(db, id)?.is_some() {
        return Err(AppError::Conflict(
            "Este vídeo está na fila de envio. Cancele o envio antes de excluir.".into(),
        ));
    }
    found(db.execute(
        "UPDATE videos SET deleted_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1 AND deleted_at IS NULL",
        [id],
    )?)
}

/// O que ainda dá para trazer de volta, do mais recente para o mais antigo.
pub fn trash(db: &Connection) -> Result<Vec<Trashed>> {
    let mut statement = db.prepare(&format!(
        "SELECT id, channel_id, title, deleted_at,
                (SELECT max(u.id) FROM uploads u
                 WHERE u.video_id = videos.id AND u.state = 'enviado' AND u.remote_id IS NOT NULL
                   AND u.remote_state NOT IN ('recusado', 'removido'))
         FROM videos
         WHERE deleted_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-{TRASH_DAYS} days')
         ORDER BY deleted_at DESC, id DESC"
    ))?;
    let rows = statement.query_map([], |row| {
        Ok(Trashed {
            id: row.get(0)?,
            channel_id: row.get(1)?,
            title: row.get(2)?,
            deleted_at: row.get(3)?,
            upload_id: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Volta para o fim da etapa em que estava.
pub fn restore(db: &Connection, id: i64) -> Result<()> {
    found(db.execute(
        "UPDATE videos
         SET deleted_at = NULL,
             position = (SELECT coalesce(max(o.position), -1) + 1 FROM videos o
                         WHERE o.stage = videos.stage AND o.deleted_at IS NULL)
         WHERE id = ?1 AND deleted_at IS NOT NULL",
        [id],
    )?)
}

/// Apaga de vez um vídeo que já está na lixeira.
pub fn destroy(db: &Connection, id: i64) -> Result<()> {
    found(db.execute(
        "DELETE FROM videos WHERE id = ?1 AND deleted_at IS NOT NULL",
        [id],
    )?)
}

pub fn empty_trash(db: &Connection) -> Result<()> {
    db.execute("DELETE FROM videos WHERE deleted_at IS NOT NULL", [])?;
    Ok(())
}

/// Tira o que passou do prazo.
pub fn purge(db: &Connection) -> Result<()> {
    db.execute(
        &format!(
            "DELETE FROM videos
             WHERE deleted_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-{TRASH_DAYS} days')"
        ),
        [],
    )?;
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::memory;
    use serde_json::json;

    pub fn input(channel_id: i64, title: &str) -> VideoInput {
        VideoInput {
            title: title.into(),
            channel_id,
            project_id: None,
            stage: "ideia".into(),
            format: "video".into(),
            scheduled_at: None,
        }
    }

    fn patch(value: serde_json::Value) -> VideoPatch {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn create_validates_and_normalizes() {
        let mut db = memory();
        let mut good = input(1, "  Criei meu próprio videogame!  ");
        good.scheduled_at = Some("2026-12-24T18:00:00-03:00".into());
        let video = create(&mut db, good).unwrap();
        assert_eq!(video.title, "Criei meu próprio videogame!");
        assert_eq!(video.scheduled_at.as_deref(), Some("2026-12-24T21:00:00Z"));
        assert_eq!((video.language.as_str(), video.tags.len()), ("pt-BR", 0));

        let mut bad_stage = input(1, "x");
        bad_stage.stage = "qualquer".into();
        assert!(create(&mut db, bad_stage).is_err());
        assert!(matches!(
            create(&mut db, input(999, "x")),
            Err(AppError::NotFound(_))
        ));
        assert!(create(&mut db, input(1, " ")).is_err());
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn patch_changes_only_what_was_sent() {
        let mut db = memory();
        let id = create(&mut db, input(1, "Título")).unwrap().id;
        let full = update(
            &mut db,
            id,
            patch(json!({
                "script": "Cena 1", "tags": ["nes", "NES", "jogo retrô"],
                "scheduledAt": "2027-01-10T12:00:00Z", "channelId": 4
            })),
        )
        .unwrap();
        assert_eq!(full.tags, ["nes", "jogo retrô"]);

        let same = update(&mut db, id, patch(json!({ "idea": "Nova ideia" }))).unwrap();
        assert_eq!(same.script, "Cena 1");
        assert_eq!(same.channel_id, 4);
        assert!(same.scheduled_at.is_some());

        let cleared = update(&mut db, id, patch(json!({ "scheduledAt": null }))).unwrap();
        assert_eq!(cleared.scheduled_at, None);
        assert_eq!(cleared.idea, "Nova ideia");
    }

    #[test]
    fn invalid_patch_leaves_the_video_untouched() {
        let mut db = memory();
        let before = create(&mut db, input(1, "Título")).unwrap();
        for bad in [
            json!({ "script": "novo", "channelId": 999 }),
            json!({ "script": "novo", "title": "" }),
            json!({ "script": "novo", "scheduledAt": "amanhã" }),
            json!({ "script": "novo", "description": "x".repeat(5_001) }),
        ] {
            assert!(update(&mut db, before.id, patch(bad)).is_err());
        }
        assert_eq!(get(&db, before.id).unwrap(), before);
        assert!(serde_json::from_value::<VideoPatch>(json!({ "stage": "pronto" })).is_err());
    }

    #[test]
    fn moving_reorders_and_allows_going_back() {
        let mut db = memory();
        let ids: Vec<i64> = ["a", "b", "c"]
            .iter()
            .map(|t| create(&mut db, input(1, t)).unwrap().id)
            .collect();
        let (a, b, c) = (ids[0], ids[1], ids[2]);

        assert_eq!(
            move_to(&mut db, c, "ideia", Some(a)).unwrap().order,
            [c, a, b]
        );
        assert_eq!(move_to(&mut db, c, "ideia", None).unwrap().order, [a, b, c]);
        // Soltar sobre si mesmo ou sobre um item que já saiu da etapa manda para o fim.
        assert_eq!(
            move_to(&mut db, a, "ideia", Some(a)).unwrap().order,
            [b, c, a]
        );

        let moved = move_to(&mut db, b, "publicado", Some(a)).unwrap();
        assert_eq!(
            (moved.video.stage.as_str(), moved.order),
            ("publicado", vec![b])
        );
        assert_eq!(
            move_to(&mut db, b, "ideia", Some(a)).unwrap().order,
            [c, b, a]
        );
        assert!(move_to(&mut db, a, "nada", None).is_err());
        assert!(move_to(&mut db, 999, "ideia", None).is_err());

        let listed: Vec<i64> = list(&db).unwrap().iter().map(|v| v.id).collect();
        assert_eq!(listed, [c, b, a]);
    }

    #[test]
    fn the_trash_gives_everything_back_for_a_month() {
        let mut db = memory();
        let ids: Vec<i64> = ["a", "b", "c"]
            .iter()
            .map(|t| create(&mut db, input(1, t)).unwrap().id)
            .collect();
        update(&mut db, ids[0], patch(json!({ "script": "Cena 1" }))).unwrap();
        // Fora da lixeira, nada pode ser apagado de vez.
        assert!(destroy(&db, ids[0]).is_err());
        delete(&db, ids[0]).unwrap();
        assert_eq!(list(&db).unwrap().len(), 2);
        assert_eq!(list_all(&db).unwrap().len(), 3);
        assert_eq!(trash(&db).unwrap()[0].title, "a");
        // Para as telas, ele não existe.
        assert!(get(&db, ids[0]).is_err());
        assert!(update(&mut db, ids[0], patch(json!({ "idea": "x" }))).is_err());
        assert!(move_to(&mut db, ids[0], "pronto", None).is_err());
        assert_eq!(
            move_to(&mut db, ids[2], "ideia", Some(ids[1]))
                .unwrap()
                .order,
            [ids[2], ids[1]]
        );

        restore(&db, ids[0]).unwrap();
        assert!(restore(&db, ids[0]).is_err());
        let listed: Vec<i64> = list(&db).unwrap().iter().map(|v| v.id).collect();
        assert_eq!(listed, [ids[2], ids[1], ids[0]]);
        assert_eq!(get(&db, ids[0]).unwrap().script, "Cena 1");

        delete(&db, ids[0]).unwrap();
        delete(&db, ids[1]).unwrap();
        db.execute(
            "UPDATE videos SET deleted_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-31 days') WHERE id = ?1",
            [ids[0]],
        )
        .unwrap();
        assert_eq!(trash(&db).unwrap().len(), 1);
        purge(&db).unwrap();
        assert_eq!(list_all(&db).unwrap().len(), 2);
        empty_trash(&db).unwrap();
        assert_eq!(list_all(&db).unwrap(), list(&db).unwrap());
    }

    #[test]
    fn the_trash_knows_what_is_still_on_youtube() {
        let mut db = memory();
        let ids: Vec<i64> = ["lá", "saiu de lá", "nunca foi"]
            .iter()
            .map(|t| create(&mut db, input(1, t)).unwrap().id)
            .collect();
        for (video, remote) in [(ids[0], "pronto"), (ids[1], "removido")] {
            db.execute(
                "INSERT INTO uploads (video_id, youtube_id, request_json, state, total, remote_id, remote_state)
                 VALUES (?1, 'UC1', '{}', 'enviado', 1, 'x', ?2)",
                params![video, remote],
            )
            .unwrap();
        }
        for id in &ids {
            delete(&db, *id).unwrap();
        }
        let online: Vec<(String, bool)> = trash(&db)
            .unwrap()
            .into_iter()
            .map(|v| (v.title, v.upload_id.is_some()))
            .collect();
        assert_eq!(
            online,
            [
                ("nunca foi".into(), false),
                ("saiu de lá".into(), false),
                ("lá".into(), true)
            ]
        );
    }

    #[test]
    fn deleted_ids_are_never_reused() {
        let mut db = memory();
        let first = create(&mut db, input(1, "a")).unwrap().id;
        delete(&db, first).unwrap();
        assert!(delete(&db, first).is_err());
        destroy(&db, first).unwrap();
        assert!(destroy(&db, first).is_err());
        assert!(create(&mut db, input(1, "b")).unwrap().id > first);
        let drafts: i64 = db
            .query_row("SELECT count(*) FROM drafts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(drafts, 1);
    }
}
