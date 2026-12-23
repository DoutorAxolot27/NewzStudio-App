//! Tarefas soltas ou ligadas a um vídeo.

use crate::error::{AppError, Result};
use crate::validate::{self, present};
use crate::videos;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub video_id: Option<i64>,
    pub title: String,
    pub done: bool,
    pub due_on: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskInput {
    pub title: String,
    pub video_id: Option<i64>,
    pub due_on: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct TaskPatch {
    pub title: Option<String>,
    pub done: Option<bool>,
    #[serde(deserialize_with = "present")]
    pub due_on: Option<Option<String>>,
}

fn from_row(row: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get("id")?,
        video_id: row.get("video_id")?,
        title: row.get("title")?,
        done: row.get("done")?,
        due_on: row.get("due_on")?,
    })
}

/// As de um vídeo na lixeira esperam lá com ele.
pub fn list(db: &Connection) -> Result<Vec<Task>> {
    read(db, "WHERE v.deleted_at IS NULL")
}

/// Também as da lixeira.
pub fn list_all(db: &Connection) -> Result<Vec<Task>> {
    read(db, "")
}

fn read(db: &Connection, condition: &str) -> Result<Vec<Task>> {
    let mut statement = db.prepare(&format!(
        "SELECT t.* FROM tasks t LEFT JOIN videos v ON v.id = t.video_id {condition} ORDER BY t.id"
    ))?;
    let rows = statement.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn create(db: &Connection, input: TaskInput) -> Result<Task> {
    let title = validate::name(&input.title, "tarefa", 200)?;
    let due_on = input.due_on.as_deref().map(validate::day).transpose()?;
    if let Some(video) = input.video_id {
        videos::get(db, video)?;
    }
    Ok(db.query_row(
        "INSERT INTO tasks (video_id, title, due_on) VALUES (?1, ?2, ?3) RETURNING *",
        params![input.video_id, title, due_on],
        from_row,
    )?)
}

pub fn update(db: &Connection, id: i64, patch: TaskPatch) -> Result<Task> {
    let mut task = db
        .query_row("SELECT * FROM tasks WHERE id = ?1", [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound("A tarefa"))?;
    if let Some(title) = patch.title {
        task.title = validate::name(&title, "tarefa", 200)?;
    }
    if let Some(done) = patch.done {
        task.done = done;
    }
    if let Some(due_on) = patch.due_on {
        task.due_on = due_on.as_deref().map(validate::day).transpose()?;
    }
    db.execute(
        "UPDATE tasks SET title = ?2, done = ?3, due_on = ?4 WHERE id = ?1",
        params![id, task.title, task.done, task.due_on],
    )?;
    Ok(task)
}

pub fn delete(db: &Connection, id: i64) -> Result<()> {
    match db.execute("DELETE FROM tasks WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound("A tarefa")),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::memory;

    fn input(video_id: Option<i64>) -> TaskInput {
        TaskInput {
            title: "Gravar narração".into(),
            video_id,
            due_on: Some("2026-12-30".into()),
        }
    }

    #[test]
    fn task_crud_and_cascade_with_the_video() {
        let mut db = memory();
        let video = videos::create(&mut db, videos::tests::input(1, "Vídeo")).unwrap();
        let loose = create(&db, input(None)).unwrap();
        let linked = create(&db, input(Some(video.id))).unwrap();

        let patch = serde_json::from_str(r#"{ "done": true, "dueOn": null }"#).unwrap();
        let done = update(&db, linked.id, patch).unwrap();
        assert!(done.done && done.due_on.is_none());
        assert_eq!(done.title, "Gravar narração");

        videos::delete(&db, video.id).unwrap();
        assert_eq!(list(&db).unwrap(), std::slice::from_ref(&loose));
        assert!(create(&db, input(Some(video.id))).is_err());
        delete(&db, loose.id).unwrap();
        assert!(update(&db, loose.id, TaskPatch::default()).is_err());
    }
}
