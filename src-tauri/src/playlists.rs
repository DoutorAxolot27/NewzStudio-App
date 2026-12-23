//! As playlists de cada canal, como o YouTube as informou da última vez.

use crate::error::{AppError, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub channel_id: i64,
    pub id: String,
    pub title: String,
}

/// Uma playlist escolhida para um envio.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Chosen {
    pub id: String,
    pub title: String,
}

pub fn list(db: &Connection) -> Result<Vec<Playlist>> {
    let mut statement = db.prepare("SELECT * FROM playlists ORDER BY channel_id, position")?;
    let rows = statement.query_map([], |row| {
        Ok(Playlist {
            channel_id: row.get("channel_id")?,
            id: row.get("id")?,
            title: row.get("title")?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Troca a lista de um canal pela que acabou de chegar.
pub fn replace(db: &mut Connection, channel_id: i64, found: &[Chosen]) -> Result<()> {
    let tx = db.transaction()?;
    forget(&tx, channel_id)?;
    for (position, playlist) in found.iter().enumerate() {
        tx.execute(
            "INSERT OR IGNORE INTO playlists (channel_id, id, title, position) VALUES (?1, ?2, ?3, ?4)",
            params![channel_id, playlist.id, playlist.title, position as i64],
        )?;
    }
    Ok(tx.commit()?)
}

pub fn forget(db: &Connection, channel_id: i64) -> Result<()> {
    db.execute("DELETE FROM playlists WHERE channel_id = ?1", [channel_id])?;
    Ok(())
}

/// Confere se as playlists marcadas ainda são deste canal e junta os nomes delas.
pub fn chosen(db: &Connection, channel_id: i64, ids: &[String]) -> Result<Vec<Chosen>> {
    ids.iter()
        .map(|id| {
            db.query_row(
                "SELECT title FROM playlists WHERE channel_id = ?1 AND id = ?2",
                params![channel_id, id],
                |row| row.get(0),
            )
            .optional()?
            .map(|title| Chosen {
                id: id.clone(),
                title,
            })
            .ok_or_else(|| {
                AppError::invalid(
                    "Uma das playlists marcadas não está mais neste canal. Confira as playlists.",
                )
            })
        })
        .collect()
}
