//! Preferências do aplicativo. Um valor ausente ou inválido volta ao padrão.

use crate::error::Result;
use crate::validate;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const THEMES: [&str; 3] = ["system", "light", "dark"];
const WEEK_STARTS: [&str; 2] = ["sunday", "monday"];
const SWITCH: [&str; 2] = ["off", "on"];
/// O fuso do próprio computador, que só a tela conhece.
const SYSTEM_ZONE: &str = "system";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    pub time_zone: String,
    pub week_start: String,
    /// Mostra roteiro, etapas de produção e projetos.
    pub planning: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct SettingsPatch {
    pub theme: Option<String>,
    pub time_zone: Option<String>,
    pub week_start: Option<String>,
    pub planning: Option<bool>,
}

fn theme(value: &str) -> Result<String> {
    validate::one_of(value, &THEMES, "tema")
}

fn week_start(value: &str) -> Result<String> {
    validate::one_of(value, &WEEK_STARTS, "início da semana")
}

fn switch(value: &str) -> Result<String> {
    validate::one_of(value, &SWITCH, "opção")
}

fn read(
    db: &Connection,
    key: &str,
    check: fn(&str) -> Result<String>,
    fallback: &str,
) -> Result<String> {
    let stored: Option<String> = db
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .optional()?;
    Ok(stored
        .and_then(|value| check(&value).ok())
        .unwrap_or_else(|| fallback.to_owned()))
}

pub fn get(db: &Connection) -> Result<Settings> {
    Ok(Settings {
        theme: read(db, "theme", theme, "system")?,
        time_zone: read(db, "time_zone", validate::time_zone, SYSTEM_ZONE)?,
        week_start: read(db, "week_start", week_start, "sunday")?,
        planning: read(db, "planning", switch, "off")? == "on",
    })
}

pub fn update(db: &mut Connection, patch: SettingsPatch) -> Result<Settings> {
    let changes = [
        ("theme", patch.theme.as_deref().map(theme).transpose()?),
        (
            "time_zone",
            patch
                .time_zone
                .as_deref()
                .map(validate::time_zone)
                .transpose()?,
        ),
        (
            "week_start",
            patch.week_start.as_deref().map(week_start).transpose()?,
        ),
        (
            "planning",
            patch.planning.map(|on| SWITCH[usize::from(on)].to_owned()),
        ),
    ];
    let tx = db.transaction()?;
    for (key, value) in changes {
        if let Some(value) = value {
            tx.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )?;
        }
    }
    let settings = get(&tx)?;
    tx.commit()?;
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;

    #[test]
    fn defaults_updates_and_recovery() {
        let mut db = memory();
        let defaults = get(&db).unwrap();
        assert_eq!(defaults.time_zone, "system");
        assert!(!defaults.planning);
        assert_eq!(defaults.theme, "system");

        let patch = SettingsPatch {
            theme: Some("dark".into()),
            planning: Some(true),
            ..Default::default()
        };
        let changed = update(&mut db, patch).unwrap();
        assert_eq!(changed.theme, "dark");
        assert!(changed.planning);
        assert_eq!(changed.week_start, "sunday");

        let bad = SettingsPatch {
            theme: Some("light".into()),
            week_start: Some("friday".into()),
            ..Default::default()
        };
        assert!(update(&mut db, bad).is_err());
        assert_eq!(get(&db).unwrap().theme, "dark");

        db.execute("UPDATE settings SET value = 'neon'", [])
            .unwrap();
        assert_eq!(get(&db).unwrap().theme, "system");
        assert!(!get(&db).unwrap().planning);
    }
}
