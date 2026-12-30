//! Abertura do banco e migrations. A versão aplicada fica em `PRAGMA user_version`.

use crate::copies::{self, Kind};
use crate::error::{AppError, Result};
use rusqlite::backup::{Backup, StepResult};
use rusqlite::{Connection, ErrorCode, TransactionBehavior};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

/// Nunca altere uma migration já distribuída: acrescente outra ao final.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_inicial.sql"),
    include_str!("../migrations/0002_publicar.sql"),
    include_str!("../migrations/0003_padroes_playlists_lixeira.sql"),
    include_str!("../migrations/0004_idioma.sql"),
];

pub const VERSION: usize = MIGRATIONS.len();

const FILE_NAME: &str = "newzstudio.db";

pub struct Store {
    connection: Mutex<std::result::Result<Connection, String>>,
    dir: PathBuf,
}

impl Store {
    /// Nunca falha: se o banco não abrir, o motivo aparece na tela do aplicativo.
    pub fn open(dir: &Path) -> Self {
        Self {
            connection: Mutex::new(open_file(dir)),
            dir: dir.to_owned(),
        }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn path(&self) -> PathBuf {
        self.dir.join(FILE_NAME)
    }

    /// Tenta abrir de novo, se da outra vez não deu.
    pub fn retry(&self) {
        let mut slot = self.lock();
        if slot.is_err() {
            *slot = open_file(&self.dir);
        }
    }

    fn lock(&self) -> MutexGuard<'_, std::result::Result<Connection, String>> {
        // Uma transação interrompida já foi desfeita pelo rusqlite, então a conexão segue válida.
        self.connection
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    pub fn with<T>(&self, run: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        match self.lock().as_mut() {
            Ok(connection) => run(connection),
            Err(reason) => Err(AppError::Unavailable(reason.clone())),
        }
    }

    /// Troca todos os dados pelos de `staging`, que já está migrado e conferido.
    /// Os atuais são copiados antes; um banco que não abre é guardado com outro nome.
    pub fn replace(&self, staging: &Connection) -> Result<()> {
        let mut slot = self.lock();
        if let Ok(connection) = slot.as_mut() {
            if crate::uploads::sending(connection)? {
                return Err(AppError::Conflict(
                    "Há um vídeo sendo enviado. Pause ou cancele antes de trocar os dados.".into(),
                ));
            }
            copies::save(connection, &self.dir, Kind::Antes)?;
            return copy(staging, connection);
        }
        let ready = self.dir.join("newzstudio-novo.tmp");
        if ready.exists() {
            std::fs::remove_file(&ready)?;
        }
        staging.execute("VACUUM INTO ?1", [ready.to_string_lossy()])?;
        set_aside(&self.path())?;
        std::fs::rename(&ready, self.path())?;
        *slot = open_file(&self.dir);
        match slot.as_ref() {
            Ok(_) => Ok(()),
            Err(reason) => Err(AppError::Unavailable(reason.clone())),
        }
    }
}

/// Copia um banco inteiro sobre outro, de uma vez só: se falhar, o destino fica como estava.
fn copy(from: &Connection, to: &mut Connection) -> Result<()> {
    match Backup::new(from, to)?.step(-1)? {
        StepResult::Done => Ok(()),
        _ => Err(AppError::Conflict(
            "Outro programa está usando os dados. Nada foi alterado; tente de novo.".into(),
        )),
    }
}

/// Renomeia o banco e os arquivos que o acompanham. Se um não puder, todos voltam.
fn set_aside(path: &Path) -> Result<()> {
    let with = |base: &Path, end: &str| PathBuf::from(format!("{}{end}", base.display()));
    let mut number = 1;
    let target = loop {
        let target = path.with_file_name(format!("newzstudio-com-defeito-{number}.db"));
        if !target.exists() {
            break target;
        }
        number += 1;
    };
    let mut moved = Vec::new();
    for end in ["-wal", "-shm", ""] {
        let (from, to) = (with(path, end), with(&target, end));
        if !from.exists() {
            continue;
        }
        if let Err(error) = std::fs::rename(&from, &to) {
            for (from, to) in moved {
                let _ = std::fs::rename(to, from);
            }
            return Err(error.into());
        }
        moved.push((from, to));
    }
    Ok(())
}

/// Banco vazio na memória, em uma versão antiga ou na atual, para montar dados importados.
pub fn staging(version: usize) -> std::result::Result<Connection, String> {
    let migrations = MIGRATIONS
        .get(..version)
        .filter(|list| !list.is_empty())
        .ok_or("a versão dele é inválida")?;
    let mut connection = Connection::open_in_memory().map_err(reason)?;
    prepare(&mut connection, None, migrations)?;
    Ok(connection)
}

/// Leva um banco na memória até a versão atual.
pub fn upgrade(connection: &mut Connection) -> std::result::Result<(), String> {
    migrate(connection, None, MIGRATIONS)
}

/// Passa uma cópia para a memória e a atualiza, sem tocar no arquivo dela.
pub fn stage_copy(source: &Connection) -> Result<Connection> {
    let refused = |reason: String| {
        AppError::invalid(format!(
            "Esta cópia não pode ser restaurada: {reason} Nada foi alterado."
        ))
    };
    let mut connection = Connection::open_in_memory()?;
    copy(source, &mut connection)?;
    prepare(&mut connection, None, MIGRATIONS).map_err(refused)?;
    let orphans = connection.prepare("PRAGMA foreign_key_check")?.exists([])?;
    if orphans {
        return Err(refused("há itens soltos.".into()));
    }
    Ok(connection)
}

fn open_file(dir: &Path) -> std::result::Result<Connection, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut connection = Connection::open(dir.join(FILE_NAME)).map_err(reason)?;
    prepare(&mut connection, Some(dir), MIGRATIONS)?;
    Ok(connection)
}

/// Explica em português os problemas que a pessoa consegue resolver.
fn reason(error: rusqlite::Error) -> String {
    match error.sqlite_error_code() {
        Some(ErrorCode::NotADatabase | ErrorCode::DatabaseCorrupt) => {
            "O arquivo está estragado.".into()
        }
        Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => {
            "Outro programa está usando o arquivo.".into()
        }
        _ => error.to_string(),
    }
}

fn prepare(
    connection: &mut Connection,
    backup_dir: Option<&Path>,
    migrations: &[&str],
) -> std::result::Result<(), String> {
    configure(connection).map_err(reason)?;
    migrate(connection, backup_dir, migrations)
}

fn configure(connection: &mut Connection) -> rusqlite::Result<()> {
    // Sem isto, uma transação que lê antes de gravar falha na hora se o banco estiver ocupado,
    // em vez de esperar o tempo abaixo.
    connection.set_transaction_behavior(TransactionBehavior::Immediate);
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "synchronous", "NORMAL")?;
    connection.pragma_update(None, "foreign_keys", "ON")
}

fn migrate(
    connection: &mut Connection,
    backup_dir: Option<&Path>,
    migrations: &[&str],
) -> std::result::Result<(), String> {
    let current: usize = connection
        .pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))
        .map_err(reason)?
        .try_into()
        .map_err(|_| "A versão do banco é inválida.".to_owned())?;

    if current > migrations.len() {
        return Err("Eles foram criados por uma versão mais nova do aplicativo.".into());
    }
    if current == migrations.len() {
        return Ok(());
    }
    if let (true, Some(dir)) = (current > 0, backup_dir) {
        backup(connection, dir, current)
            .map_err(|e| format!("Falha na cópia de segurança: {e}"))?;
    }

    for (index, sql) in migrations.iter().enumerate().skip(current) {
        let version = index + 1;
        let apply = |connection: &mut Connection| -> rusqlite::Result<()> {
            let tx = connection.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", version as i64)?;
            tx.commit()
        };
        apply(connection).map_err(|e| format!("Falha na atualização {version} do banco: {e}"))?;
    }
    Ok(())
}

/// Guarda o banco como estava antes de migrar. Uma cópia já existente é mantida.
fn backup(connection: &Connection, dir: &Path, version: usize) -> rusqlite::Result<()> {
    let target = dir.join(format!("newzstudio-antes-da-v{}.db", version + 1));
    if target.exists() {
        return Ok(());
    }
    connection.execute("VACUUM INTO ?1", [target.to_string_lossy()])?;
    Ok(())
}

/// Banco de teste com três perfis e seis canais, de números 1 a 6.
#[cfg(test)]
pub fn memory() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    prepare(&mut connection, None, MIGRATIONS).unwrap();
    fill(&connection);
    connection
}

#[cfg(test)]
fn fill(connection: &Connection) {
    connection
        .execute_batch(
            "INSERT INTO google_profiles (alias, position) VALUES ('Um', 0), ('Dois', 1), ('Três', 2);
             INSERT INTO channels (name, code, color, profile_id, position) VALUES
               ('Canal A', 'A', '#c8f54b', 1, 0), ('Canal B', 'B', '#5ecf8b', 1, 1),
               ('Canal C', 'C', '#e6824a', 3, 2), ('Canal D', 'D', '#6f9bf5', 2, 3),
               ('Canal E', 'E', '#b07cf0', 1, 4), ('Canal F', 'F', '#f07ca8', 1, 5);",
        )
        .unwrap();
}

/// Pasta temporária exclusiva, apagada ao sair do escopo.
#[cfg(test)]
pub struct TempDir(pub PathBuf);
#[cfg(test)]
impl TempDir {
    pub fn new() -> Self {
        use std::sync::atomic::{AtomicU32, Ordering};
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("newzstudio-{}-{id}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}
#[cfg(test)]
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(connection: &Connection, table: &str) -> i64 {
        connection
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap()
    }

    #[test]
    fn starts_empty_and_survives_reopening() {
        let dir = TempDir::new();
        {
            let store = Store::open(&dir.0);
            store
                .with(|c| {
                    for table in ["google_profiles", "channels", "videos", "connections"] {
                        assert_eq!(count(c, table), 0, "{table}");
                    }
                    c.execute("INSERT INTO projects (title) VALUES ('Um')", [])?;
                    Ok(())
                })
                .unwrap();
        }
        let store = Store::open(&dir.0);
        store
            .with(|c| {
                assert_eq!(count(c, "projects"), 1);
                Ok(())
            })
            .unwrap();
    }

    #[test]
    fn newer_database_is_refused_without_changes() {
        let mut connection = memory();
        connection.pragma_update(None, "user_version", 99).unwrap();
        assert!(migrate(&mut connection, None, MIGRATIONS)
            .unwrap_err()
            .contains("mais nova"));
        assert_eq!(count(&connection, "channels"), 6);
    }

    #[test]
    fn only_who_already_used_the_app_stays_in_portuguese() {
        let language = |fill_in: &str| {
            let mut db = staging(3).unwrap();
            db.execute_batch(fill_in).unwrap();
            upgrade(&mut db).unwrap();
            crate::settings::get(&db).unwrap().language
        };
        assert_eq!(language(""), "system");
        assert_eq!(
            language("INSERT INTO settings (key, value) VALUES ('theme', 'dark')"),
            "pt"
        );
        let mut used = staging(3).unwrap();
        fill(&used);
        upgrade(&mut used).unwrap();
        assert_eq!(crate::settings::get(&used).unwrap().language, "pt");
    }

    #[test]
    fn failed_migration_rolls_back_and_keeps_a_backup() {
        let dir = TempDir::new();
        let path = dir.0.join(FILE_NAME);
        // Um banco da primeira versão, com dados.
        let mut connection = Connection::open(&path).unwrap();
        prepare(&mut connection, None, &MIGRATIONS[..1]).unwrap();
        fill(&connection);
        let broken = [
            MIGRATIONS[0],
            "CREATE TABLE extra (id INTEGER); INSERT INTO nada VALUES (1);",
        ];
        assert!(prepare(&mut connection, Some(&dir.0), &broken).is_err());

        let version: i64 = connection
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(version, 1);
        assert!(connection.prepare("SELECT * FROM extra").is_err());

        let copy = Connection::open(dir.0.join("newzstudio-antes-da-v2.db")).unwrap();
        assert_eq!(count(&copy, "channels"), 6);

        // A atualização de verdade mantém o que já existia.
        connection
            .execute_batch(
                "INSERT INTO videos (channel_id, title, stage, format, position) VALUES (1, 'Antigo', 'ideia', 'video', 0);
                 INSERT INTO drafts (video_id, description) VALUES (1, 'Texto');",
            )
            .unwrap();
        drop(connection);
        let store = Store::open(&dir.0);
        let video = store.with(|c| crate::videos::get(c, 1)).unwrap();
        assert_eq!(
            (video.title.as_str(), video.description.as_str()),
            ("Antigo", "Texto")
        );
        assert_eq!(
            (video.visibility.as_str(), video.made_for_kids),
            ("private", None)
        );
    }

    #[test]
    fn unreadable_database_reports_instead_of_crashing() {
        let dir = TempDir::new();
        std::fs::write(
            dir.0.join(FILE_NAME),
            "isto não é um banco SQLite".repeat(100),
        )
        .unwrap();
        let store = Store::open(&dir.0);
        assert!(matches!(
            store.with(|_| Ok(())),
            Err(AppError::Unavailable(_))
        ));
        store.retry();
        let error = store.with(|_| Ok(())).unwrap_err().to_string();
        assert!(error.contains("O arquivo está estragado."), "{error}");
        // Se o arquivo voltar ao normal, dá para tentar de novo sem fechar o aplicativo.
        std::fs::remove_file(store.path()).unwrap();
        store.retry();
        store
            .with(|c| {
                assert_eq!(count(c, "channels"), 0);
                Ok(())
            })
            .unwrap();
    }

    fn add_project(store: &Store, title: &str) {
        store
            .with(|c| Ok(c.execute("INSERT INTO projects (title) VALUES (?1)", [title])?))
            .unwrap();
    }

    fn projects(store: &Store) -> i64 {
        store.with(|c| Ok(count(c, "projects"))).unwrap()
    }

    fn restore(store: &Store, name: &str) -> Result<()> {
        store.replace(&stage_copy(&copies::open(store.dir(), name)?)?)
    }

    #[test]
    fn restoring_replaces_everything_and_can_be_undone() {
        let dir = TempDir::new();
        let store = Store::open(&dir.0);
        add_project(&store, "Um");
        store.with(|c| copies::daily(c, &dir.0)).unwrap();
        let first = copies::list(&dir.0)[0].name.clone();
        add_project(&store, "Dois");
        add_project(&store, "Três");

        restore(&store, &first).unwrap();
        assert_eq!(projects(&store), 1);
        add_project(&store, "Depois de restaurar");

        // Continua valendo depois de reabrir, e o modo WAL e as chaves seguem ligados.
        drop(store);
        let store = Store::open(&dir.0);
        assert_eq!(projects(&store), 2);
        store
            .with(|c| {
                let mode: String = c.pragma_query_value(None, "journal_mode", |r| r.get(0))?;
                assert_eq!(mode, "wal");
                assert!(c
                    .execute("INSERT INTO tasks (video_id, title) VALUES (999, 'x')", [])
                    .is_err());
                Ok(())
            })
            .unwrap();

        let undo = copies::list(&dir.0)
            .into_iter()
            .find(|c| c.kind == Kind::Antes)
            .unwrap();
        restore(&store, &undo.name).unwrap();
        assert_eq!(projects(&store), 3);
    }

    #[test]
    fn a_locked_database_is_not_replaced() {
        let dir = TempDir::new();
        let store = Store::open(&dir.0);
        add_project(&store, "Um");
        store
            .with(|c| Ok(c.busy_timeout(Duration::from_millis(50))?))
            .unwrap();
        let other = Connection::open(store.path()).unwrap();
        other.execute_batch("BEGIN IMMEDIATE").unwrap();
        assert!(store.replace(&memory()).is_err());
        other.execute_batch("ROLLBACK").unwrap();
        assert_eq!(projects(&store), 1);
        store.replace(&memory()).unwrap();
        assert_eq!(projects(&store), 0);
    }

    #[test]
    fn a_write_waits_for_another_program_to_finish() {
        let dir = TempDir::new();
        let store = Store::open(&dir.0);
        store
            .with(|c| {
                fill(c);
                Ok(())
            })
            .unwrap();
        let input = crate::videos::tests::input(1, "Um");
        let video = store.with(|c| crate::videos::create(c, input)).unwrap();
        let other = Connection::open(store.path()).unwrap();
        other.execute_batch("BEGIN IMMEDIATE").unwrap();
        let release = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            other.execute_batch("ROLLBACK").unwrap();
        });
        let patch = crate::videos::VideoPatch {
            idea: Some("Esperou".into()),
            ..Default::default()
        };
        let saved = store.with(|c| crate::videos::update(c, video.id, patch));
        release.join().unwrap();
        assert_eq!(saved.unwrap().idea, "Esperou");
    }

    #[test]
    fn a_copy_rescues_a_damaged_database_and_keeps_the_original() {
        let dir = TempDir::new();
        {
            let store = Store::open(&dir.0);
            add_project(&store, "Um");
            store.with(|c| copies::daily(c, &dir.0)).unwrap();
        }
        let garbage = "estragado ".repeat(500);
        std::fs::write(dir.0.join(FILE_NAME), &garbage).unwrap();
        let store = Store::open(&dir.0);
        assert!(store.with(|_| Ok(())).is_err());

        restore(&store, &copies::list(&dir.0)[0].name).unwrap();
        assert_eq!(projects(&store), 1);
        let kept = std::fs::read_to_string(dir.0.join("newzstudio-com-defeito-1.db")).unwrap();
        assert_eq!(kept, garbage);
        assert!(!dir.0.join("newzstudio-novo.tmp").exists());
    }

    #[test]
    fn a_copy_from_a_newer_version_is_refused() {
        let dir = TempDir::new();
        let store = Store::open(&dir.0);
        let newer = memory();
        newer.pragma_update(None, "user_version", 99).unwrap();
        copies::save(&newer, &dir.0, Kind::Diaria).unwrap();
        let error = restore(&store, &copies::list(&dir.0)[0].name).unwrap_err();
        assert!(error.to_string().contains("mais nova"));
        assert_eq!(copies::list(&dir.0).len(), 1);
    }
}
