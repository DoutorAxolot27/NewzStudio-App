//! Exportação e importação de todos os dados em um arquivo JSON.
//!
//! O arquivo guarda as linhas das tabelas e a versão do banco. Ao importar, elas entram em um
//! banco novo naquela versão, que depois passa pelas mesmas migrations do banco de verdade.

use crate::error::{AppError, Result};
use crate::validate::{self, DESCRIPTION_MAX, TITLE_MAX};
use crate::{channels, db, presets, projects, tasks, templates, videos};
use rusqlite::types::{Value as Sql, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

const APP: &str = "NewzStudio";
/// Na ordem em que podem ser preenchidas. Uma tabela com dados sensíveis ou que só valem neste
/// computador nunca entra aqui: veja `LOCAL`. O número é a versão do banco em que ela surgiu.
const TABLES: [(&str, usize); 9] = [
    ("google_profiles", 1),
    ("channels", 1),
    ("projects", 1),
    ("videos", 1),
    ("drafts", 1),
    ("tasks", 1),
    ("templates", 1),
    ("settings", 1),
    ("presets", 3),
];

/// Ficam de fora: caminhos de arquivos, conexões, o que veio delas e envios.
#[cfg(test)]
const LOCAL: [&str; 4] = ["files", "connections", "playlists", "uploads"];

type Row = Map<String, Value>;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    app: String,
    schema: usize,
    tables: std::collections::BTreeMap<String, Vec<Row>>,
}

fn refused(reason: impl std::fmt::Display) -> AppError {
    AppError::invalid(format!(
        "Este arquivo não pode ser importado: {reason}. Nada foi alterado."
    ))
}

pub fn export(db: &Connection) -> Result<String> {
    let mut tables = std::collections::BTreeMap::new();
    for (table, _) in TABLES {
        let mut statement = db.prepare(&format!("SELECT * FROM {table} ORDER BY 1, 2"))?;
        let columns: Vec<String> = statement.column_names().map(String::from).collect();
        let rows = statement.query_map([], |row| {
            columns
                .iter()
                .enumerate()
                .map(|(index, column)| {
                    let value = match row.get_ref(index)? {
                        ValueRef::Integer(number) => Value::from(number),
                        ValueRef::Text(_) => Value::from(row.get::<_, String>(index)?),
                        _ => Value::Null,
                    };
                    Ok((column.clone(), value))
                })
                .collect::<rusqlite::Result<Row>>()
        })?;
        tables.insert(table.to_owned(), rows.collect::<rusqlite::Result<_>>()?);
    }
    let file = File {
        app: APP.into(),
        schema: db::VERSION,
        tables,
    };
    serde_json::to_string_pretty(&file).map_err(refused)
}

/// Monta e confere os dados do arquivo em um banco separado, na memória.
pub fn import(bytes: &[u8]) -> Result<Connection> {
    let text = std::str::from_utf8(bytes).map_err(|_| refused("o texto dele está corrompido"))?;
    // O Bloco de Notas pode acrescentar essa marca ao salvar.
    let text = text.trim_start_matches('\u{feff}');
    let file: File = serde_json::from_str(text)
        .map_err(|_| refused("ele não é uma exportação do NewzStudio ou está incompleto"))?;
    if file.app != APP {
        return Err(refused("ele é de outro programa"));
    }
    if file.schema > db::VERSION {
        return Err(refused("ele foi criado por uma versão mais nova"));
    }
    let expected: Vec<&str> = TABLES
        .iter()
        .filter(|(_, since)| *since <= file.schema)
        .map(|(table, _)| *table)
        .collect();
    if let Some(table) = file.tables.keys().find(|t| !expected.contains(&t.as_str())) {
        return Err(refused(format!("a parte “{table}” é desconhecida")));
    }

    let mut staging = db::staging(file.schema).map_err(refused)?;
    for table in expected.iter().rev() {
        staging.execute(&format!("DELETE FROM {table}"), [])?;
    }
    for table in expected {
        let rows = file
            .tables
            .get(table)
            .ok_or_else(|| refused(format!("falta a parte “{table}”")))?;
        for row in rows {
            insert(&staging, table, row)?;
        }
    }
    // Todo vídeo precisa do rascunho dele para aparecer nas telas.
    staging.execute(
        "INSERT OR IGNORE INTO drafts (video_id) SELECT id FROM videos",
        [],
    )?;
    db::upgrade(&mut staging).map_err(refused)?;
    check(&staging).map_err(|error| match error {
        AppError::Invalid(reason) => refused(reason.trim_end_matches('.')),
        other => other,
    })?;
    Ok(staging)
}

fn insert(db: &Connection, table: &str, row: &Row) -> Result<()> {
    let known: Vec<String> = db
        .prepare("SELECT name FROM pragma_table_info(?1)")?
        .query_map([table], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut values = Vec::with_capacity(row.len());
    for (column, value) in row {
        // O nome da coluna entra no SQL, então precisa ser um dos que o banco já tem.
        if !known.contains(column) {
            return Err(refused(format!("o campo “{column}” é desconhecido")));
        }
        values.push(match value {
            Value::Null => Sql::Null,
            Value::String(text) => Sql::Text(text.clone()),
            Value::Number(number) => match number.as_i64() {
                Some(number) => Sql::Integer(number),
                None => return Err(refused(format!("o campo “{column}” é inválido"))),
            },
            _ => return Err(refused(format!("o campo “{column}” é inválido"))),
        });
    }
    let columns: Vec<&str> = row.keys().map(String::as_str).collect();
    let marks = vec!["?"; values.len()].join(", ");
    db.execute(
        &format!(
            "INSERT INTO {table} ({}) VALUES ({marks})",
            columns.join(", ")
        ),
        params_from_iter(values),
    )
    .map_err(|_| refused(format!("há um item inválido em “{table}”")))?;
    Ok(())
}

/// Aplica as mesmas regras das telas a dados que podem ter sido editados à mão.
fn check(db: &Connection) -> Result<()> {
    let same = |valid: bool| {
        valid
            .then_some(())
            .ok_or_else(|| AppError::invalid("há um valor fora do formato."))
    };
    let instant = |value: &str| same(validate::utc(value)? == value);

    for profile in channels::list_profiles(db)? {
        same(validate::name(&profile.alias, "apelido", 40)? == profile.alias)?;
    }
    for channel in channels::list_channels(db)? {
        channels::check(&channel)?;
    }
    for project in projects::list(db)? {
        projects::check(&project)?;
        instant(&project.created_at)?;
        instant(&project.updated_at)?;
    }
    for video in videos::list_all(db)? {
        same(validate::name(&video.title, "título", TITLE_MAX)? == video.title)?;
        validate::text(&video.idea, "ideia", videos::IDEA_MAX)?;
        validate::text(&video.script, "roteiro", videos::SCRIPT_MAX)?;
        validate::text(&video.description, "descrição", DESCRIPTION_MAX)?;
        validate::name(&video.language, "idioma", 20)?;
        validate::one_of(&video.category, &validate::CATEGORIES, "categoria")?;
        same(validate::playlists(&video.playlists)? == video.playlists)?;
        instant(&video.created_at)?;
        instant(&video.updated_at)?;
        video.scheduled_at.as_deref().map(instant).transpose()?;
    }
    let mut statement = db.prepare("SELECT deleted_at FROM videos WHERE deleted_at IS NOT NULL")?;
    for at in statement.query_map([], |row| row.get::<_, String>(0))? {
        instant(&at?)?;
    }
    for task in tasks::list_all(db)? {
        same(validate::name(&task.title, "tarefa", 200)? == task.title)?;
        let due_on = task.due_on.as_deref().map(validate::day).transpose()?;
        same(due_on == task.due_on)?;
    }
    for template in templates::list(db)? {
        templates::check(&template)?;
    }
    // Fora do formato, as listas seriam lidas como vazias.
    let mut statement = db.prepare(
        "SELECT playlists_json FROM drafts UNION ALL SELECT playlists_json FROM presets
         UNION ALL SELECT times_json FROM presets UNION ALL SELECT tags_json FROM presets",
    )?;
    for json in statement.query_map([], |row| row.get::<_, String>(0))? {
        serde_json::from_str::<Vec<String>>(&json?)
            .map_err(|_| AppError::invalid("há uma lista fora do formato."))?;
    }
    for preset in presets::list(db)? {
        presets::check(&preset)?;
    }
    let mut statement =
        db.prepare("SELECT tags_json FROM drafts UNION ALL SELECT tags_json FROM templates")?;
    for json in statement.query_map([], |row| row.get::<_, String>(0))? {
        let tags: Vec<String> = serde_json::from_str(&json?)
            .map_err(|_| AppError::invalid("há tags fora do formato."))?;
        same(validate::tags(&tags)? == tags)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;
    use crate::settings::{self, SettingsPatch};
    use crate::tasks::TaskInput;
    use crate::templates::TemplateInput;
    use crate::videos::VideoPatch;

    fn filled() -> Connection {
        let mut db = memory();
        channels::delete_channel(&db, 6).unwrap();
        db.execute("INSERT INTO projects (title) VALUES ('Série nova')", [])
            .unwrap();
        let mut input = videos::tests::input(1, "Criei um “videogame” 🎮");
        input.project_id = Some(1);
        let video = videos::create(&mut db, input).unwrap();
        videos::update(
            &mut db,
            video.id,
            VideoPatch {
                script: Some("Cena 1\n\"aspas\" e \\ barra".into()),
                tags: Some(vec!["nes".into(), "jogo retrô".into()]),
                scheduled_at: Some(Some("2030-01-01T18:00:00-03:00".into())),
                ..Default::default()
            },
        )
        .unwrap();
        tasks::create(
            &db,
            TaskInput {
                title: "Gravar".into(),
                video_id: Some(video.id),
                due_on: Some("2030-01-01".into()),
            },
        )
        .unwrap();
        templates::create(
            &db,
            2,
            TemplateInput {
                name: "Padrão".into(),
                description: "Oi".into(),
                links: String::new(),
                credits: String::new(),
                tags: vec!["aula".into()],
            },
        )
        .unwrap();
        presets::save(&db, 1, "video", presets::tests::aulas()).unwrap();
        let trashed = videos::create(&mut db, videos::tests::input(2, "Desisti")).unwrap();
        videos::delete(&db, trashed.id).unwrap();
        settings::update(
            &mut db,
            SettingsPatch {
                theme: Some("dark".into()),
                ..Default::default()
            },
        )
        .unwrap();
        db
    }

    #[test]
    fn round_trip_keeps_everything() {
        let original = export(&filled()).unwrap();
        let copy = import(original.as_bytes()).unwrap();
        assert_eq!(export(&copy).unwrap(), original);
        assert_eq!(channels::list_channels(&copy).unwrap().len(), 5);
        // Um item novo não pode reaproveitar o número de outro.
        let next = videos::create(&mut { copy }, videos::tests::input(1, "Outro")).unwrap();
        assert_eq!(next.id, 3);
    }

    /// Um arquivo exportado antes desta versão não tem as partes novas.
    #[test]
    fn an_older_file_is_brought_up_to_date() {
        let mut file: Value = serde_json::from_str(&export(&filled()).unwrap()).unwrap();
        file["schema"] = 2.into();
        assert!(
            import(file.to_string().as_bytes()).is_err(),
            "aceitou uma parte de outra versão"
        );
        let tables = file["tables"].as_object_mut().unwrap();
        tables.remove("presets");
        for (table, column) in [("videos", "deleted_at"), ("drafts", "playlists_json")] {
            for row in tables[table].as_array_mut().unwrap() {
                row.as_object_mut().unwrap().remove(column);
            }
        }
        let db = import(file.to_string().as_bytes()).unwrap();
        assert_eq!(videos::list(&db).unwrap().len(), 2);
        assert!(presets::list(&db).unwrap().is_empty());
    }

    #[test]
    fn a_byte_order_mark_is_accepted() {
        let text = format!("\u{feff}{}", export(&filled()).unwrap());
        assert!(import(text.as_bytes()).is_ok());
    }

    #[test]
    fn a_video_without_a_draft_still_appears() {
        let mut file: Value = serde_json::from_str(&export(&filled()).unwrap()).unwrap();
        file["tables"]["drafts"] = Value::Array(vec![]);
        let db = import(file.to_string().as_bytes()).unwrap();
        assert_eq!(videos::list(&db).unwrap().len(), 1);
    }

    #[test]
    fn bad_files_are_refused() {
        let good = export(&filled()).unwrap();
        for text in ["", "oi", "{}", "[]", &good[..good.len() / 2]] {
            assert!(import(text.as_bytes()).is_err(), "aceitou {text:.20}");
        }
        let ansi: Vec<u8> = good.chars().map(|c| c as u8).collect();
        assert!(import(&ansi).is_err());

        let change = |path: &str, value: Value| {
            let mut file: Value = serde_json::from_str(&good).unwrap();
            *file.pointer_mut(path).unwrap() = value;
            import(file.to_string().as_bytes())
                .err()
                .map(|e| e.to_string())
        };
        let cases: [(&str, Value, &str); 21] = [
            ("/app", "Outro".into(), "outro programa"),
            ("/schema", 99.into(), "mais nova"),
            ("/tables/videos", Value::Null, "incompleto"),
            ("/tables/videos/0/title", "x".repeat(101).into(), "100"),
            ("/tables/videos/0/title", "".into(), "título"),
            ("/tables/videos/0/title", true.into(), "title"),
            ("/tables/videos/0/id", 1.5.into(), "id"),
            ("/tables/videos/0/stage", "voando".into(), "videos"),
            ("/tables/videos/0/channel_id", 77.into(), "videos"),
            (
                "/tables/videos/0/scheduled_at_utc",
                "2030-01-01T18:00:00-03:00".into(),
                "formato",
            ),
            ("/tables/drafts/0/tags_json", "{\"a\":1}".into(), "tags"),
            ("/tables/drafts/0/category", "999".into(), "categoria"),
            ("/tables/drafts/0/visibility", "todos".into(), "drafts"),
            ("/tables/drafts/0/made_for_kids", 2.into(), "drafts"),
            (
                "/tables/drafts/0/playlists_json",
                "[\"a b\"]".into(),
                "Playlist",
            ),
            ("/tables/drafts/0/playlists_json", "{}".into(), "lista"),
            ("/tables/videos/1/deleted_at", "ontem".into(), "Data"),
            (
                "/tables/presets/0/times_json",
                "[\"25:00\"]".into(),
                "Horário",
            ),
            ("/tables/presets/0/title_start", " x".into(), "padrão"),
            ("/tables/channels/0/color", "verde".into(), "cor"),
            ("/tables/tasks/0/due_on", "amanhã".into(), "Data"),
        ];
        for (path, value, expected) in cases {
            let error = change(path, value).unwrap_or_else(|| panic!("aceitou {path}"));
            assert!(error.contains(expected), "{path}: {error}");
            assert!(error.contains("Nada foi alterado"), "{path}: {error}");
        }

        let mut file: Value = serde_json::from_str(&good).unwrap();
        file["tables"]["videos"][0]["title, id) VALUES (1,2); --"] = 1.into();
        assert!(import(file.to_string().as_bytes()).is_err());
        let mut file: Value = serde_json::from_str(&good).unwrap();
        file["tables"]["sqlite_master"] = Value::Array(vec![]);
        assert!(import(file.to_string().as_bytes()).is_err());
        let mut file: Value = serde_json::from_str(&good).unwrap();
        file["tables"].as_object_mut().unwrap().remove("tasks");
        assert!(import(file.to_string().as_bytes()).is_err());
    }

    /// Lembra de decidir se uma tabela nova entra na exportação ou se guarda algo sensível.
    #[test]
    fn every_table_was_considered() {
        let db = memory();
        let mut statement = db
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            )
            .unwrap();
        let tables = statement.query_map([], |r| r.get::<_, String>(0)).unwrap();
        for table in tables {
            let table = table.unwrap();
            assert!(
                TABLES.iter().any(|(name, _)| *name == table) != LOCAL.contains(&&*table),
                "{table}"
            );
        }
    }
}
