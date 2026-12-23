//! Modelos de descrição e tags de cada canal.

use crate::channels;
use crate::error::{AppError, Result};
use crate::validate::{self, DESCRIPTION_MAX};
use crate::videos::{parse_tags, tags_json};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Template {
    pub id: i64,
    pub channel_id: i64,
    pub name: String,
    pub description: String,
    pub links: String,
    pub credits: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TemplateInput {
    pub name: String,
    pub description: String,
    pub links: String,
    pub credits: String,
    pub tags: Vec<String>,
}

impl TemplateInput {
    fn validated(self) -> Result<Self> {
        Ok(Self {
            name: validate::name(&self.name, "nome do modelo", 60)?,
            description: validate::text(self.description.trim(), "descrição", DESCRIPTION_MAX)?,
            links: validate::text(self.links.trim(), "links", 2_000)?,
            credits: validate::text(self.credits.trim(), "créditos", 2_000)?,
            tags: validate::tags(&self.tags)?,
        })
    }
}

fn from_row(row: &Row) -> rusqlite::Result<Template> {
    let tags: String = row.get("tags_json")?;
    Ok(Template {
        id: row.get("id")?,
        channel_id: row.get("channel_id")?,
        name: row.get("name")?,
        description: row.get("description")?,
        links: row.get("links")?,
        credits: row.get("credits")?,
        tags: parse_tags(&tags),
    })
}

pub fn list(db: &Connection) -> Result<Vec<Template>> {
    let mut statement = db.prepare("SELECT * FROM templates ORDER BY id")?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Confere um modelo importado com as regras do formulário.
pub fn check(template: &Template) -> Result<()> {
    let input = TemplateInput {
        name: template.name.clone(),
        description: template.description.clone(),
        links: template.links.clone(),
        credits: template.credits.clone(),
        tags: template.tags.clone(),
    };
    input.validated().map(|_| ())
}

pub fn create(db: &Connection, channel_id: i64, input: TemplateInput) -> Result<Template> {
    let input = input.validated()?;
    channels::require_channel(db, channel_id)?;
    Ok(db.query_row(
        "INSERT INTO templates (channel_id, name, description, links, credits, tags_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING *",
        params![
            channel_id,
            input.name,
            input.description,
            input.links,
            input.credits,
            tags_json(&input.tags)
        ],
        from_row,
    )?)
}

pub fn update(db: &Connection, id: i64, input: TemplateInput) -> Result<Template> {
    let input = input.validated()?;
    db.query_row(
        "UPDATE templates
         SET name = ?2, description = ?3, links = ?4, credits = ?5, tags_json = ?6
         WHERE id = ?1 RETURNING *",
        params![
            id,
            input.name,
            input.description,
            input.links,
            input.credits,
            tags_json(&input.tags)
        ],
        from_row,
    )
    .optional()?
    .ok_or(AppError::NotFound("O modelo"))
}

pub fn delete(db: &Connection, id: i64) -> Result<()> {
    match db.execute("DELETE FROM templates WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound("O modelo")),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;

    #[test]
    fn template_crud_and_cascade_with_the_channel() {
        let db = memory();
        let input = TemplateInput {
            name: "Padrão".into(),
            description: "Olá!\n\nInscreva-se.".into(),
            links: String::new(),
            credits: "Trilha: Canal B".into(),
            tags: vec!["aula".into(), "aula".into()],
        };
        let created = create(&db, 3, input.clone()).unwrap();
        assert_eq!(created.tags, ["aula"]);

        let mut changed = input.clone();
        changed.name = "Curto".into();
        assert_eq!(update(&db, created.id, changed).unwrap().name, "Curto");
        assert!(create(&db, 999, input).is_err());

        channels::delete_channel(&db, 3).unwrap();
        assert!(list(&db).unwrap().is_empty());
        assert!(delete(&db, created.id).is_err());
    }
}
