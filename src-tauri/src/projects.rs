//! Projetos: agrupam os vídeos que nascem da mesma ideia, em canais diferentes.

use crate::error::{AppError, Result};
use crate::validate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProjectInput {
    pub title: String,
    pub description: String,
}

impl ProjectInput {
    fn validated(self) -> Result<Self> {
        Ok(Self {
            title: validate::name(&self.title, "nome do projeto", 100)?,
            description: validate::text(self.description.trim(), "descrição", 2_000)?,
        })
    }
}

fn from_row(row: &Row) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get("id")?,
        title: row.get("title")?,
        description: row.get("description")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

pub fn list(db: &Connection) -> Result<Vec<Project>> {
    let mut statement = db.prepare("SELECT * FROM projects ORDER BY id DESC")?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Confere um projeto importado com as regras do formulário.
pub fn check(project: &Project) -> Result<()> {
    let input = ProjectInput {
        title: project.title.clone(),
        description: project.description.clone(),
    };
    input.validated().map(|_| ())
}

pub fn require(db: &Connection, id: Option<i64>) -> Result<()> {
    let Some(id) = id else { return Ok(()) };
    db.query_row("SELECT 1 FROM projects WHERE id = ?1", [id], |_| Ok(()))
        .optional()?
        .ok_or(AppError::NotFound("O projeto"))
}

pub fn create(db: &Connection, input: ProjectInput) -> Result<Project> {
    let input = input.validated()?;
    Ok(db.query_row(
        "INSERT INTO projects (title, description) VALUES (?1, ?2) RETURNING *",
        params![input.title, input.description],
        from_row,
    )?)
}

pub fn update(db: &Connection, id: i64, input: ProjectInput) -> Result<Project> {
    let input = input.validated()?;
    db.query_row(
        "UPDATE projects
         SET title = ?2, description = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1 RETURNING *",
        params![id, input.title, input.description],
        from_row,
    )
    .optional()?
    .ok_or(AppError::NotFound("O projeto"))
}

/// Os vídeos do projeto são mantidos, apenas deixam de pertencer a ele.
pub fn delete(db: &Connection, id: i64) -> Result<()> {
    match db.execute("DELETE FROM projects WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound("O projeto")),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;
    use crate::videos;

    #[test]
    fn one_project_many_channels_and_delete_keeps_videos() {
        let mut db = memory();
        let project = create(
            &db,
            ProjectInput {
                title: "Série nova".into(),
                description: " ".into(),
            },
        )
        .unwrap();
        assert_eq!(project.description, "");

        for channel in 1..=6 {
            let mut input = videos::tests::input(channel, "Vídeo");
            input.project_id = Some(project.id);
            videos::create(&mut db, input).unwrap();
        }
        delete(&db, project.id).unwrap();
        let videos = videos::list(&db).unwrap();
        assert_eq!(videos.len(), 6);
        assert!(videos.iter().all(|v| v.project_id.is_none()));
        assert!(matches!(
            delete(&db, project.id),
            Err(AppError::NotFound(_))
        ));
    }
}
