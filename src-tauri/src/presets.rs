//! O que os vídeos novos de um canal já trazem preenchido. Um padrão para vídeos longos e outro
//! para Shorts.

use crate::channels;
use crate::error::{AppError, Result};
use crate::validate::{self, CATEGORIES, DESCRIPTION_MAX, TITLE_MAX, VISIBILITIES};
use crate::videos::{self, parse_tags, tags_json, Video};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

pub const FORMATS: [&str; 2] = ["video", "short"];
/// O começo e o fim precisam deixar lugar para o título de cada vídeo.
const PIECES_MAX: usize = 60;
const TIMES_MAX: usize = 6;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub channel_id: i64,
    pub format: String,
    #[serde(flatten)]
    pub input: PresetInput,
}

#[derive(Serialize)]
pub struct Changed {
    pub preset: Preset,
    /// Os vídeos que receberam a mudança.
    pub videos: Vec<Video>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresetInput {
    pub title_start: String,
    pub title_end: String,
    pub description: String,
    pub tags: Vec<String>,
    pub category: String,
    pub language: String,
    pub visibility: String,
    /// `None`: perguntar em cada vídeo.
    pub made_for_kids: Option<bool>,
    pub playlists: Vec<String>,
    pub times: Vec<String>,
}

/// Como um vídeo nasce sem nenhum padrão: igual aos valores iniciais do banco, a não ser pelo idioma.
impl Default for PresetInput {
    fn default() -> Self {
        Self {
            title_start: String::new(),
            title_end: String::new(),
            description: String::new(),
            tags: Vec::new(),
            category: "22".into(),
            language: crate::language::of_videos(),
            visibility: "private".into(),
            made_for_kids: None,
            playlists: Vec::new(),
            times: Vec::new(),
        }
    }
}

impl PresetInput {
    fn validated(self) -> Result<Self> {
        let piece = |text: &str, label: &str| match text.trim() {
            "" => Ok(String::new()),
            text => validate::name(text, label, PIECES_MAX),
        };
        let title_start = piece(&self.title_start, "começo do título")?;
        let title_end = piece(&self.title_end, "fim do título")?;
        if title_start.chars().count() + title_end.chars().count() > PIECES_MAX {
            return Err(AppError::invalid(format!(
                "O começo e o fim do título somam até {PIECES_MAX} caracteres, para sobrar lugar para o resto."
            )));
        }
        Ok(Self {
            title_start,
            title_end,
            description: validate::text(self.description.trim(), "descrição", DESCRIPTION_MAX)?,
            tags: validate::tags(&self.tags)?,
            category: validate::one_of(&self.category, &CATEGORIES, "categoria")?,
            language: validate::name(&self.language, "idioma", 20)?,
            visibility: validate::one_of(&self.visibility, &VISIBILITIES, "visibilidade")?,
            made_for_kids: self.made_for_kids,
            playlists: validate::playlists(&self.playlists)?,
            times: times(&self.times)?,
        })
    }

    /// Quantos caracteres sobram para o título de cada vídeo.
    pub fn room(&self) -> usize {
        let pieces = [&self.title_start, &self.title_end];
        let used: usize = pieces
            .iter()
            .filter(|piece| !piece.is_empty())
            .map(|piece| piece.chars().count() + 1)
            .sum();
        TITLE_MAX - used
    }
}

/// Em ordem e sem repetir.
fn times(values: &[String]) -> Result<Vec<String>> {
    let mut out = values
        .iter()
        .map(|value| validate::time(value))
        .collect::<Result<Vec<_>>>()?;
    out.sort();
    out.dedup();
    if out.len() > TIMES_MAX {
        return Err(AppError::invalid(format!(
            "Guarde até {TIMES_MAX} horários por dia."
        )));
    }
    Ok(out)
}

fn list_from(row: &Row, column: &str) -> rusqlite::Result<Vec<String>> {
    Ok(parse_tags(&row.get::<_, String>(column)?))
}

fn from_row(row: &Row) -> rusqlite::Result<Preset> {
    Ok(Preset {
        channel_id: row.get("channel_id")?,
        format: row.get("format")?,
        input: PresetInput {
            title_start: row.get("title_start")?,
            title_end: row.get("title_end")?,
            description: row.get("description")?,
            tags: list_from(row, "tags_json")?,
            category: row.get("category")?,
            language: row.get("language")?,
            visibility: row.get("visibility")?,
            made_for_kids: row.get("made_for_kids")?,
            playlists: list_from(row, "playlists_json")?,
            times: list_from(row, "times_json")?,
        },
    })
}

pub fn list(db: &Connection) -> Result<Vec<Preset>> {
    let mut statement = db.prepare("SELECT * FROM presets ORDER BY channel_id, format DESC")?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// O padrão guardado, se houver. Uma live usa o dos vídeos longos.
pub fn find(db: &Connection, channel_id: i64, format: &str) -> Result<Option<PresetInput>> {
    let format = if format == "short" { "short" } else { "video" };
    Ok(db
        .query_row(
            "SELECT * FROM presets WHERE channel_id = ?1 AND format = ?2",
            params![channel_id, format],
            from_row,
        )
        .optional()?
        .map(|preset| preset.input))
}

pub fn save(db: &Connection, channel_id: i64, format: &str, input: PresetInput) -> Result<Preset> {
    let format = validate::one_of(format, &FORMATS, "formato")?;
    let input = input.validated()?;
    channels::require_channel(db, channel_id)?;
    Ok(db.query_row(
        "INSERT OR REPLACE INTO presets
           (channel_id, format, title_start, title_end, description, tags_json, category, language,
            visibility, made_for_kids, playlists_json, times_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12) RETURNING *",
        params![
            channel_id,
            format,
            input.title_start,
            input.title_end,
            input.description,
            tags_json(&input.tags),
            input.category,
            input.language,
            input.visibility,
            input.made_for_kids,
            tags_json(&input.playlists),
            tags_json(&input.times),
        ],
        from_row,
    )?)
}

/// Guarda o padrão e, com `waiting`, leva a mudança aos vídeos que ainda não foram enviados.
pub fn change(
    db: &mut Connection,
    channel_id: i64,
    format: &str,
    input: PresetInput,
    waiting: bool,
) -> Result<Changed> {
    let tx = db.transaction()?;
    let from = find(&tx, channel_id, format)?.unwrap_or_default();
    let preset = save(&tx, channel_id, format, input)?;
    let videos = if waiting {
        videos::follow_preset(&tx, channel_id, format == "short", &from, &preset.input)?
    } else {
        Vec::new()
    };
    tx.commit()?;
    Ok(Changed { preset, videos })
}

/// Confere um padrão importado com as regras do formulário.
pub fn check(preset: &Preset) -> Result<()> {
    if preset.input.clone().validated()? != preset.input {
        return Err(AppError::invalid("há um padrão de canal fora do formato."));
    }
    Ok(())
}

// Preencher ------------------------------------------------------------------------

/// Troca o começo e o fim. Se a pessoa já mudou um dos dois, o título é dela e fica como está.
fn retitle(title: &str, from: &PresetInput, to: &PresetInput) -> String {
    let base = title
        .strip_prefix(from.title_start.as_str())
        .and_then(|rest| rest.strip_suffix(from.title_end.as_str()));
    let Some(base) = base.map(str::trim) else {
        return title.to_owned();
    };
    // Quem já escreveu o começo ou o fim à mão não os recebe em dobro.
    let start = Some(to.title_start.as_str()).filter(|start| !base.starts_with(start));
    let end = Some(to.title_end.as_str()).filter(|end| !base.ends_with(end));
    let next = [start, Some(base), end]
        .into_iter()
        .flatten()
        .filter(|piece| !piece.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if next.is_empty() || next.chars().count() > TITLE_MAX {
        return title.to_owned();
    }
    next
}

/// Passa um vídeo do padrão `from` para o `to`. Só muda o que ainda está como o primeiro deixou.
pub fn swap(video: &mut Video, from: &PresetInput, to: &PresetInput) {
    fn follow<T: PartialEq + Clone>(value: &mut T, from: &T, to: &T) {
        if value == from {
            value.clone_from(to);
        }
    }
    video.title = retitle(&video.title, from, to);
    follow(&mut video.description, &from.description, &to.description);
    follow(&mut video.tags, &from.tags, &to.tags);
    follow(&mut video.category, &from.category, &to.category);
    follow(&mut video.language, &from.language, &to.language);
    follow(&mut video.visibility, &from.visibility, &to.visibility);
    follow(
        &mut video.made_for_kids,
        &from.made_for_kids,
        &to.made_for_kids,
    );
    follow(&mut video.playlists, &from.playlists, &to.playlists);
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::memory;
    use crate::videos::{tests::input, VideoPatch};
    use serde_json::json;

    pub fn aulas() -> PresetInput {
        PresetInput {
            title_start: "AULA |".into(),
            title_end: "#estudo".into(),
            description: "Inscreva-se!".into(),
            tags: vec!["aula".into()],
            category: "27".into(),
            made_for_kids: Some(false),
            times: vec!["18:00".into(), "12:00".into(), "18:00".into()],
            ..PresetInput::default()
        }
    }

    #[test]
    fn saving_checks_and_replaces() {
        let db = memory();
        let saved = save(&db, 1, "video", aulas()).unwrap();
        assert_eq!(saved.input.times, ["12:00", "18:00"]);
        let shorter = PresetInput {
            title_end: String::new(),
            ..aulas()
        };
        save(&db, 1, "video", shorter).unwrap();
        save(&db, 1, "short", PresetInput::default()).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].input.title_end, "");
        all.iter().for_each(|preset| check(preset).unwrap());

        let refused = |change: fn(&mut PresetInput)| {
            let mut bad = aulas();
            change(&mut bad);
            save(&db, 1, "video", bad).is_err()
        };
        assert!(refused(|p| p.title_start = "x".repeat(61)));
        assert!(refused(|p| {
            p.title_start = "x".repeat(40);
            p.title_end = "y".repeat(21);
        }));
        assert!(refused(|p| p.title_start = "a\nb".into()));
        assert!(refused(|p| p.times = vec!["24:00".into()]));
        assert!(refused(
            |p| p.times = (0..7).map(|h| format!("0{h}:00")).collect()
        ));
        assert!(refused(|p| p.playlists = vec!["PL 1".into()]));
        assert!(refused(|p| p.visibility = "todos".into()));
        assert!(save(&db, 1, "live", aulas()).is_err());
        assert!(save(&db, 99, "video", aulas()).is_err());
        // Vão embora com o canal.
        channels::delete_channel(&db, 1).unwrap();
        assert!(list(&db).unwrap().is_empty());
    }

    #[test]
    fn titles_keep_what_the_person_wrote() {
        let blank = PresetInput::default();
        let aula = aulas();
        let game = PresetInput {
            title_start: "JOGO:".into(),
            ..PresetInput::default()
        };
        assert_eq!(retitle("Frações", &blank, &aula), "AULA | Frações #estudo");
        assert_eq!(
            retitle("AULA | Frações #estudo", &aula, &game),
            "JOGO: Frações"
        );
        assert_eq!(retitle("AULA | Frações #estudo", &aula, &blank), "Frações");
        // Repetir não duplica, e quem mudou o começo fica com o que escreveu.
        assert_eq!(
            retitle("AULA | Frações #estudo", &blank, &aula),
            "AULA | Frações #estudo"
        );
        assert_eq!(retitle("Frações #estudo", &aula, &game), "Frações #estudo");
        // Não cabe: nada é cortado.
        let long = "é".repeat(90);
        assert_eq!(retitle(&long, &blank, &aula), long);
        assert_eq!(aula.room(), 100 - 7 - 8);
    }

    #[test]
    fn a_new_video_is_born_filled_and_an_idea_only_when_it_moves_on() {
        let mut db = memory();
        save(&db, 1, "video", aulas()).unwrap();
        let mut ready = input(1, "Frações");
        ready.stage = "pronto".into();
        let video = videos::create(&mut db, ready).unwrap();
        assert_eq!(video.title, "AULA | Frações #estudo");
        assert_eq!(
            (
                video.description.as_str(),
                video.category.as_str(),
                video.made_for_kids
            ),
            ("Inscreva-se!", "27", Some(false))
        );

        let idea = videos::create(&mut db, input(1, "Potências")).unwrap();
        assert_eq!(
            (idea.title.as_str(), idea.description.as_str()),
            ("Potências", "")
        );
        let moved = videos::move_to(&mut db, idea.id, "pronto", None)
            .unwrap()
            .video;
        assert_eq!(moved.title, "AULA | Potências #estudo");
        // Ir e voltar não repete nada.
        videos::move_to(&mut db, idea.id, "ideia", None).unwrap();
        let again = videos::move_to(&mut db, idea.id, "roteiro", None)
            .unwrap()
            .video;
        assert_eq!(again.title, "AULA | Potências #estudo");
    }

    #[test]
    fn a_changed_preset_reaches_only_videos_still_waiting() {
        let mut db = memory();
        let mut new = |title: &str, stage: &str, format: &str| {
            let mut ready = input(1, title);
            ready.stage = stage.into();
            ready.format = format.into();
            videos::create(&mut db, ready).unwrap().id
        };
        let waiting = new("Frações", "pronto", "video");
        let own = new("Potências", "edicao", "live");
        new("Curto", "pronto", "short");
        new("Só ideia", "ideia", "video");
        new("Antigo", "publicado", "video");
        let patch = |value| serde_json::from_value::<VideoPatch>(value).unwrap();
        videos::update(&mut db, own, patch(json!({ "description": "Minha" }))).unwrap();

        let made = change(&mut db, 1, "video", aulas(), true).unwrap();
        let ids: Vec<i64> = made.videos.iter().map(|video| video.id).collect();
        assert_eq!(ids, [waiting, own]);
        assert_eq!(made.videos[0].title, "AULA | Frações #estudo");
        assert_eq!(made.videos[0].made_for_kids, Some(false));
        assert_eq!(made.videos[1].description, "Minha");
        let titles = |db: &Connection| -> Vec<String> {
            let all = videos::list(db).unwrap();
            all.into_iter().map(|video| video.title).collect()
        };
        let untouched = ["Curto", "Só ideia", "Antigo"];
        assert!(untouched
            .iter()
            .all(|title| titles(&db).contains(&title.to_string())));

        // Trocar o começo troca, não soma. Sem `waiting`, nada muda nos vídeos.
        let course = PresetInput {
            title_start: "CURSO |".into(),
            ..aulas()
        };
        change(&mut db, 1, "video", course.clone(), true).unwrap();
        assert!(titles(&db).contains(&"CURSO | Frações #estudo".to_string()));
        let made = change(&mut db, 1, "video", aulas(), false).unwrap();
        assert!(made.videos.is_empty());
        assert!(titles(&db).contains(&"CURSO | Frações #estudo".to_string()));
        assert!(change(&mut db, 1, "live", course, true).is_err());
    }

    #[test]
    fn changing_channel_or_format_only_replaces_what_was_untouched() {
        let mut db = memory();
        save(&db, 1, "video", aulas()).unwrap();
        let short = PresetInput {
            title_end: "#shorts".into(),
            description: "Vídeo curto".into(),
            playlists: vec!["PLcurtos".into()],
            ..PresetInput::default()
        };
        save(&db, 1, "short", short).unwrap();
        let mut ready = input(1, "Frações");
        ready.stage = "pronto".into();
        let id = videos::create(&mut db, ready).unwrap().id;
        let mut change = |value| {
            let patch: VideoPatch = serde_json::from_value(value).unwrap();
            videos::update(&mut db, id, patch).unwrap()
        };

        let video = change(json!({ "format": "short" }));
        assert_eq!(video.title, "Frações #shorts");
        assert_eq!((video.category.as_str(), video.made_for_kids), ("22", None));
        assert_eq!(video.playlists, ["PLcurtos"]);

        change(json!({ "description": "Escrevi esta", "tags": ["minha"] }));
        let video = change(json!({ "format": "video" }));
        assert_eq!(video.title, "AULA | Frações #estudo");
        assert_eq!(video.description, "Escrevi esta");
        assert_eq!(video.tags, ["minha"]);

        // As playlists são do outro canal: mesmo escolhidas à mão, não vão junto.
        change(json!({ "playlists": ["PLoutra"] }));
        let video = change(json!({ "channelId": 2 }));
        assert_eq!(
            (video.title.as_str(), video.playlists.len()),
            ("Frações", 0)
        );
        assert_eq!(video.description, "Escrevi esta");
    }
}
