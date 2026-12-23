//! Canais e os perfis que os agrupam (só apelidos, sem ligação com a conta Google).

use crate::error::{AppError, Result};
use crate::validate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: i64,
    pub alias: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub id: i64,
    pub name: String,
    pub code: String,
    pub color: String,
    pub role: String,
    pub description: String,
    pub profile_id: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChannelInput {
    pub name: String,
    pub code: String,
    pub color: String,
    pub role: String,
    pub description: String,
    pub profile_id: Option<i64>,
}

impl ChannelInput {
    fn validated(self) -> Result<Self> {
        Ok(Self {
            name: validate::name(&self.name, "nome", 60)?,
            code: validate::name(&self.code, "sigla", 3)?.to_uppercase(),
            color: validate::color(&self.color)?,
            role: validate::text(self.role.trim(), "identidade", 40)?,
            description: validate::text(self.description.trim(), "descrição", 300)?,
            profile_id: self.profile_id,
        })
    }
}

fn profile_from(row: &Row) -> rusqlite::Result<Profile> {
    Ok(Profile {
        id: row.get("id")?,
        alias: row.get("alias")?,
    })
}

fn channel_from(row: &Row) -> rusqlite::Result<Channel> {
    Ok(Channel {
        id: row.get("id")?,
        name: row.get("name")?,
        code: row.get("code")?,
        color: row.get("color")?,
        role: row.get("role")?,
        description: row.get("description")?,
        profile_id: row.get("profile_id")?,
    })
}

pub fn list_profiles(db: &Connection) -> Result<Vec<Profile>> {
    let mut statement = db.prepare("SELECT * FROM google_profiles ORDER BY position, id")?;
    let rows = statement.query_map([], profile_from)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn create_profile(db: &Connection, alias: &str) -> Result<Profile> {
    let alias = validate::name(alias, "apelido", 40)?;
    Ok(db.query_row(
        "INSERT INTO google_profiles (alias, position)
         VALUES (?1, (SELECT coalesce(max(position), -1) + 1 FROM google_profiles))
         RETURNING *",
        [alias],
        profile_from,
    )?)
}

pub fn rename_profile(db: &Connection, id: i64, alias: &str) -> Result<Profile> {
    let alias = validate::name(alias, "apelido", 40)?;
    db.query_row(
        "UPDATE google_profiles SET alias = ?2 WHERE id = ?1 RETURNING *",
        params![id, alias],
        profile_from,
    )
    .optional()?
    .ok_or(AppError::NotFound("O perfil"))
}

/// Os canais do perfil continuam existindo, apenas ficam sem perfil.
pub fn delete_profile(db: &Connection, id: i64) -> Result<()> {
    match db.execute("DELETE FROM google_profiles WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound("O perfil")),
        _ => Ok(()),
    }
}

pub fn list_channels(db: &Connection) -> Result<Vec<Channel>> {
    let mut statement = db.prepare("SELECT * FROM channels ORDER BY position, id")?;
    let rows = statement.query_map([], channel_from)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn require_channel(db: &Connection, id: i64) -> Result<()> {
    db.query_row("SELECT 1 FROM channels WHERE id = ?1", [id], |_| Ok(()))
        .optional()?
        .ok_or(AppError::NotFound("O canal"))
}

fn require_profile(db: &Connection, id: Option<i64>) -> Result<()> {
    let Some(id) = id else { return Ok(()) };
    db.query_row("SELECT 1 FROM google_profiles WHERE id = ?1", [id], |_| {
        Ok(())
    })
    .optional()?
    .ok_or(AppError::NotFound("O perfil"))
}

pub fn create_channel(db: &Connection, input: ChannelInput) -> Result<Channel> {
    let input = input.validated()?;
    require_profile(db, input.profile_id)?;
    Ok(db.query_row(
        "INSERT INTO channels (name, code, color, role, description, profile_id, position)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT coalesce(max(position), -1) + 1 FROM channels))
         RETURNING *",
        params![
            input.name,
            input.code,
            input.color,
            input.role,
            input.description,
            input.profile_id
        ],
        channel_from,
    )?)
}

pub fn update_channel(db: &Connection, id: i64, input: ChannelInput) -> Result<Channel> {
    let input = input.validated()?;
    require_profile(db, input.profile_id)?;
    db.query_row(
        "UPDATE channels
         SET name = ?2, code = ?3, color = ?4, role = ?5, description = ?6, profile_id = ?7
         WHERE id = ?1 RETURNING *",
        params![
            id,
            input.name,
            input.code,
            input.color,
            input.role,
            input.description,
            input.profile_id
        ],
        channel_from,
    )
    .optional()?
    .ok_or(AppError::NotFound("O canal"))
}

/// Recebe todos os canais, na ordem em que devem aparecer.
pub fn reorder(db: &mut Connection, ids: &[i64]) -> Result<()> {
    let tx = db.transaction()?;
    let mut current: Vec<i64> = list_channels(&tx)?.iter().map(|c| c.id).collect();
    let mut wanted = ids.to_vec();
    current.sort_unstable();
    wanted.sort_unstable();
    if current != wanted {
        return Err(AppError::Conflict(
            "A lista de canais mudou. Tente de novo.".into(),
        ));
    }
    for (position, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE channels SET position = ?2 WHERE id = ?1",
            params![id, position as i64],
        )?;
    }
    Ok(tx.commit()?)
}

/// Confere um canal importado com as regras do formulário.
pub fn check(channel: &Channel) -> Result<()> {
    let Channel {
        name,
        code,
        color,
        role,
        description,
        profile_id,
        ..
    } = channel.clone();
    let input = ChannelInput {
        name,
        code,
        color,
        role,
        description,
        profile_id,
    };
    input.validated().map(|_| ())
}

/// Um canal com vídeos não pode ser excluído, para nenhum vídeo sumir junto.
pub fn require_empty(db: &Connection, id: i64) -> Result<()> {
    require_channel(db, id)?;
    let (videos, trashed): (i64, i64) = db.query_row(
        "SELECT count(*) FILTER (WHERE deleted_at IS NULL), count(deleted_at)
         FROM videos WHERE channel_id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let count = |count: i64| format!("{count} {}", if count == 1 { "vídeo" } else { "vídeos" });
    if videos > 0 {
        return Err(AppError::Conflict(format!(
            "Este canal tem {}. Mova ou exclua antes de remover o canal.",
            count(videos)
        )));
    }
    if trashed > 0 {
        return Err(AppError::Conflict(format!(
            "Este canal tem {} na lixeira. Esvazie a lixeira antes de remover o canal.",
            count(trashed)
        )));
    }
    Ok(())
}

pub fn delete_channel(db: &Connection, id: i64) -> Result<()> {
    require_empty(db, id)?;
    match db.execute("DELETE FROM channels WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound("O canal")),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;
    use crate::videos;

    fn input(name: &str) -> ChannelInput {
        ChannelInput {
            name: name.into(),
            code: "nv".into(),
            color: "#ABCDEF".into(),
            role: String::new(),
            description: String::new(),
            profile_id: Some(2),
        }
    }

    #[test]
    fn channel_crud() {
        let db = memory();
        let created = create_channel(&db, input(" Novo ")).unwrap();
        assert_eq!(
            (created.name.as_str(), created.code.as_str()),
            ("Novo", "NV")
        );
        assert_eq!(created.color, "#abcdef");
        assert_eq!(list_channels(&db).unwrap().last(), Some(&created));

        let renamed = update_channel(&db, created.id, input("Outro")).unwrap();
        assert_eq!(renamed.name, "Outro");
        delete_channel(&db, created.id).unwrap();
        assert!(matches!(
            update_channel(&db, created.id, input("X")),
            Err(AppError::NotFound(_))
        ));

        let mut bad = input("X");
        bad.profile_id = Some(999);
        assert!(matches!(
            create_channel(&db, bad),
            Err(AppError::NotFound(_))
        ));
    }

    #[test]
    fn reorder_needs_every_channel_once() {
        let mut db = memory();
        reorder(&mut db, &[6, 1, 2, 3, 4, 5]).unwrap();
        let order = |db: &Connection| -> Vec<i64> {
            list_channels(db).unwrap().iter().map(|c| c.id).collect()
        };
        assert_eq!(order(&db), [6, 1, 2, 3, 4, 5]);
        for bad in [&[1, 2][..], &[1, 1, 2, 3, 4, 5], &[1, 2, 3, 4, 5, 9], &[]] {
            assert!(reorder(&mut db, bad).is_err());
        }
        assert_eq!(order(&db), [6, 1, 2, 3, 4, 5]);
        let created = create_channel(&db, input("Último")).unwrap();
        assert_eq!(order(&db).last(), Some(&created.id));
    }

    #[test]
    fn channel_with_videos_is_protected() {
        let mut db = memory();
        videos::create(&mut db, videos::tests::input(1, "Vídeo")).unwrap();
        let error = delete_channel(&db, 1).unwrap_err();
        assert!(matches!(&error, AppError::Conflict(m) if m.contains("1 vídeo.")));
        assert_eq!(list_channels(&db).unwrap().len(), 6);
    }

    #[test]
    fn deleting_a_profile_keeps_its_channels() {
        let db = memory();
        let created = create_profile(&db, "Extra").unwrap();
        assert_eq!(
            rename_profile(&db, created.id, "Quarto").unwrap().alias,
            "Quarto"
        );
        delete_profile(&db, 1).unwrap();
        let channels = list_channels(&db).unwrap();
        assert_eq!(channels.len(), 6);
        assert_eq!(
            channels.iter().filter(|c| c.profile_id.is_none()).count(),
            4
        );
        assert!(delete_profile(&db, 1).is_err());
    }
}
