//! Cópias de segurança do banco: uma por dia e uma antes de cada troca de dados.

use crate::error::{AppError, Result};
use chrono::{NaiveDateTime, TimeDelta, Utc};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

const FOLDER: &str = "copias";
/// De cada tipo, só as mais recentes ficam guardadas.
const KEEP: usize = 10;
const STAMP: &str = "%Y-%m-%dT%H-%M-%SZ";

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Diaria,
    /// Feita antes de restaurar ou importar, para dar para desfazer.
    Antes,
}

impl Kind {
    fn suffix(self) -> &'static str {
        match self {
            Self::Diaria => "-diaria.db",
            Self::Antes => "-antes.db",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Copy {
    pub name: String,
    pub kind: Kind,
    pub created_at: String,
    /// `None` quando o arquivo está ilegível.
    pub videos: Option<i64>,
}

fn parse(name: &str) -> Option<(NaiveDateTime, Kind)> {
    [Kind::Diaria, Kind::Antes].into_iter().find_map(|kind| {
        let stamp = name.strip_suffix(kind.suffix())?;
        let at = NaiveDateTime::parse_from_str(stamp, STAMP).ok()?;
        // Só vale o nome exato que o aplicativo escreveria.
        (at.format(STAMP).to_string() == stamp).then_some((at, kind))
    })
}

/// Nomes e datas das cópias, da mais nova para a mais antiga. Outros arquivos são ignorados.
fn files(dir: &Path) -> Vec<(String, NaiveDateTime, Kind)> {
    let Ok(entries) = fs::read_dir(dir.join(FOLDER)) else {
        return Vec::new();
    };
    let mut found: Vec<_> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let (at, kind) = parse(&name)?;
            Some((name, at, kind))
        })
        .collect();
    found.sort_by_key(|(_, at, _)| std::cmp::Reverse(*at));
    found
}

fn open_file(path: &Path) -> rusqlite::Result<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
}

pub fn list(dir: &Path) -> Vec<Copy> {
    files(dir)
        .into_iter()
        .map(|(name, at, kind)| {
            let videos = open_file(&dir.join(FOLDER).join(&name))
                .and_then(|db| {
                    let count = |condition: &str| {
                        let sql = format!("SELECT count(*) FROM videos {condition}");
                        db.query_row(&sql, [], |row| row.get(0))
                    };
                    // As cópias mais antigas são de antes da lixeira.
                    count("WHERE deleted_at IS NULL").or_else(|_| count(""))
                })
                .ok();
            Copy {
                name,
                kind,
                created_at: at.format("%Y-%m-%dT%H:%M:%SZ").to_string(),
                videos,
            }
        })
        .collect()
}

/// Abre uma cópia da lista, só para leitura, depois de conferir se está inteira.
pub fn open(dir: &Path, name: &str) -> Result<Connection> {
    // O nome vem da tela: só serve se for exatamente um dos que estão na pasta.
    if !files(dir).iter().any(|(known, _, _)| known == name) {
        return Err(AppError::NotFound("A cópia"));
    }
    let damaged = |_| AppError::invalid("Esta cópia está estragada. Nada foi alterado.");
    let db = open_file(&dir.join(FOLDER).join(name)).map_err(damaged)?;
    let health: String = db
        .query_row("PRAGMA quick_check(1)", [], |row| row.get(0))
        .map_err(damaged)?;
    if health != "ok" {
        return Err(AppError::invalid(
            "Esta cópia está estragada. Nada foi alterado.",
        ));
    }
    Ok(db)
}

/// Apaga uma cópia da lista, mesmo que esteja estragada.
pub fn delete(dir: &Path, name: &str) -> Result<()> {
    if !files(dir).iter().any(|(known, _, _)| known == name) {
        return Err(AppError::NotFound("A cópia"));
    }
    Ok(fs::remove_file(dir.join(FOLDER).join(name))?)
}

pub fn save(db: &Connection, dir: &Path, kind: Kind) -> Result<()> {
    let folder = dir.join(FOLDER);
    fs::create_dir_all(&folder)?;
    let target = free_name(&folder, kind);

    // Escreve ao lado e só então dá o nome final: uma cópia pela metade nunca aparece na lista.
    let partial = folder.join("em-andamento.tmp");
    if partial.exists() {
        fs::remove_file(&partial)?;
    }
    db.execute("VACUUM INTO ?1", [partial.to_string_lossy()])?;
    fs::OpenOptions::new()
        .write(true)
        .open(&partial)?
        .sync_all()?;
    fs::rename(&partial, &target)?;

    let old = files(dir)
        .into_iter()
        .filter(|(_, _, other)| *other == kind)
        .skip(KEEP);
    for (name, _, _) in old {
        // Se não der para apagar agora, a próxima cópia tenta de novo.
        let _ = fs::remove_file(folder.join(name));
    }
    Ok(())
}

/// Duas cópias no mesmo segundo não podem se sobrescrever.
fn free_name(folder: &Path, kind: Kind) -> PathBuf {
    let mut at = Utc::now().naive_utc();
    loop {
        let path = folder.join(format!("{}{}", at.format(STAMP), kind.suffix()));
        if !path.exists() {
            return path;
        }
        at += TimeDelta::seconds(1);
    }
}

/// Faz a cópia do dia, se ainda não houver. Devolve se fez.
pub fn daily(db: &Connection, dir: &Path) -> Result<bool> {
    let newest = files(dir)
        .into_iter()
        .find(|(_, _, kind)| *kind == Kind::Diaria);
    if let Some((_, at, _)) = newest {
        let done: bool = db.query_row(
            "SELECT date(?1, 'localtime') = date('now', 'localtime')",
            [at.format("%Y-%m-%d %H:%M:%S").to_string()],
            |row| row.get(0),
        )?;
        if done {
            return Ok(false);
        }
    }
    save(db, dir, Kind::Diaria)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{memory, TempDir};

    fn touch(dir: &Path, name: &str) {
        fs::create_dir_all(dir.join(FOLDER)).unwrap();
        fs::write(dir.join(FOLDER).join(name), "x").unwrap();
    }

    #[test]
    fn daily_copy_happens_once_a_day() {
        let dir = TempDir::new();
        let db = memory();
        touch(&dir.0, "2020-01-01T10-00-00Z-diaria.db");
        assert!(daily(&db, &dir.0).unwrap());
        assert!(!daily(&db, &dir.0).unwrap());

        let copies = list(&dir.0);
        assert_eq!(copies.len(), 2);
        assert_eq!((copies[0].kind, copies[0].videos), (Kind::Diaria, Some(0)));
        assert_eq!(copies[1].videos, None);
        assert_eq!(copies[1].created_at, "2020-01-01T10:00:00Z");
        assert_eq!(fs::read_dir(dir.0.join(FOLDER)).unwrap().count(), 2);
    }

    #[test]
    fn only_the_ten_newest_of_each_kind_stay() {
        let dir = TempDir::new();
        let db = memory();
        for day in 10..25 {
            touch(&dir.0, &format!("2020-01-{day}T10-00-00Z-diaria.db"));
        }
        touch(&dir.0, "2019-01-01T10-00-00Z-antes.db");
        touch(&dir.0, "anotações do dono.db");
        save(&db, &dir.0, Kind::Diaria).unwrap();

        let copies = list(&dir.0);
        let of = |kind| copies.iter().filter(|c| c.kind == kind).count();
        assert_eq!((of(Kind::Diaria), of(Kind::Antes)), (10, 1));
        assert!(copies
            .iter()
            .any(|c| c.name.starts_with("2020-01-24") && c.kind == Kind::Diaria));
        assert!(!copies.iter().any(|c| c.name.starts_with("2020-01-15")));
        assert!(dir.0.join(FOLDER).join("anotações do dono.db").exists());
    }

    #[test]
    fn only_a_listed_copy_can_be_deleted() {
        let dir = TempDir::new();
        save(&memory(), &dir.0, Kind::Antes).unwrap();
        touch(&dir.0, "2020-01-01T10-00-00Z-diaria.db");
        touch(&dir.0, "anotações do dono.db");
        fs::write(dir.0.join("newzstudio.db"), "x").unwrap();
        for name in ["anotações do dono.db", "../newzstudio.db", "", "."] {
            assert!(delete(&dir.0, name).is_err(), "{name}");
        }
        delete(&dir.0, "2020-01-01T10-00-00Z-diaria.db").unwrap();
        assert!(delete(&dir.0, "2020-01-01T10-00-00Z-diaria.db").is_err());
        assert_eq!(list(&dir.0).len(), 1);
        assert!(dir.0.join(FOLDER).join("anotações do dono.db").exists());
        assert!(dir.0.join("newzstudio.db").exists());
    }

    #[test]
    fn copies_in_the_same_second_do_not_overwrite() {
        let dir = TempDir::new();
        let db = memory();
        for _ in 0..4 {
            save(&db, &dir.0, Kind::Antes).unwrap();
        }
        assert_eq!(list(&dir.0).len(), 4);
    }

    #[test]
    fn only_listed_and_healthy_copies_open() {
        let dir = TempDir::new();
        save(&memory(), &dir.0, Kind::Antes).unwrap();
        assert!(open(&dir.0, &list(&dir.0)[0].name).is_ok());

        touch(&dir.0, "2020-01-01T10-00-00Z-antes.db");
        let error = open(&dir.0, "2020-01-01T10-00-00Z-antes.db").unwrap_err();
        assert!(error.to_string().contains("estragada"));
        for name in ["", "../newzstudio.db", "2021-01-01T10-00-00Z-antes.db"] {
            assert!(matches!(open(&dir.0, name), Err(AppError::NotFound(_))));
        }
    }
}
