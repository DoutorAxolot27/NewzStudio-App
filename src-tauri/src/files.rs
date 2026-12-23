//! O vídeo e a thumbnail no computador. O aplicativo só lê: nunca copia, move ou altera.

use crate::error::{AppError, Result};
use crate::uploads;
use crate::validate::TITLE_MAX;
use crate::videos::{self, Video, VideoInput};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use std::fs::{File, OpenOptions};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const VIDEO_TYPES: [&str; 11] = [
    "mp4", "mov", "m4v", "mkv", "webm", "avi", "wmv", "flv", "mpg", "mpeg", "3gp",
];
pub const THUMB_TYPES: [&str; 3] = ["jpg", "jpeg", "png"];
/// Limites do YouTube.
const VIDEO_MAX: u64 = 256 * 1024 * 1024 * 1024;
const THUMB_MAX: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Video,
    Thumb,
}

impl Kind {
    pub fn key(self) -> &'static str {
        match self {
            Self::Video => "video",
            Self::Thumb => "thumb",
        }
    }

    pub fn types(self) -> &'static [&'static str] {
        match self {
            Self::Video => &VIDEO_TYPES,
            Self::Thumb => &THUMB_TYPES,
        }
    }
}

/// O que a tela mostra: só o nome, porque a pasta pode dizer muito sobre a pessoa.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FileInfo {
    pub name: String,
    pub size: i64,
}

impl FileInfo {
    pub fn from_row(row: &Row, path: &str, size: &str) -> rusqlite::Result<Option<Self>> {
        let Some(path) = row.get::<_, Option<String>>(path)? else {
            return Ok(None);
        };
        Ok(Some(Self {
            name: file_name(&path),
            size: row.get(size)?,
        }))
    }
}

pub fn file_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map_or_else(String::new, |name| name.to_string_lossy().into_owned())
}

/// Um arquivo exatamente como estava quando foi escolhido.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FileRef {
    pub path: String,
    pub size: u64,
    /// Milissegundos desde 1970.
    pub modified: i64,
}

/// Abre sem deixar ninguém alterar enquanto estiver aberto. Falha se outro programa
/// ainda estiver escrevendo nele, como um editor de vídeo no meio da exportação.
pub fn open(path: &Path) -> Result<File> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        options.share_mode(FILE_SHARE_READ);
    }
    options.open(path).map_err(|error| {
        const SHARING_VIOLATION: i32 = 32;
        let name = file_name(&path.to_string_lossy());
        if cfg!(windows) && error.raw_os_error() == Some(SHARING_VIOLATION) {
            return AppError::Conflict(format!(
                "“{name}” está em uso por outro programa. Espere ele terminar e tente de novo."
            ));
        }
        match error.kind() {
            std::io::ErrorKind::NotFound => AppError::Conflict(format!(
                "“{name}” não está mais onde estava. Escolha o arquivo de novo."
            )),
            std::io::ErrorKind::PermissionDenied => {
                AppError::Conflict(format!("O Windows não deixou abrir “{name}”."))
            }
            _ => error.into(),
        }
    })
}

fn describe(path: &Path, file: &File) -> Result<FileRef> {
    let about = file.metadata()?;
    let modified = about
        .modified()?
        .duration_since(UNIX_EPOCH)
        .map_or(0, |age| age.as_millis() as i64);
    Ok(FileRef {
        path: path
            .to_str()
            .ok_or_else(|| AppError::invalid("O nome do arquivo tem um caractere inválido."))?
            .to_owned(),
        size: about.len(),
        modified,
    })
}

pub fn inspect(path: &Path, kind: Kind) -> Result<FileRef> {
    let name = file_name(&path.to_string_lossy());
    let extension = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if path.is_dir() || !kind.types().contains(&extension.as_str()) {
        return Err(AppError::invalid(match kind {
            Kind::Video => format!("“{name}” não é um vídeo que o YouTube aceita."),
            Kind::Thumb => "A thumbnail precisa ser uma imagem JPG ou PNG.".into(),
        }));
    }
    let mut file = open(path)?;
    let found = describe(path, &file)?;
    if found.size == 0 {
        return Err(AppError::invalid(format!("“{name}” está vazio.")));
    }
    match kind {
        Kind::Video if found.size > VIDEO_MAX => {
            return Err(AppError::invalid("O YouTube aceita vídeos de até 256 GB."));
        }
        Kind::Thumb if found.size > THUMB_MAX => {
            return Err(AppError::invalid("A thumbnail pode ter até 50 MB."));
        }
        Kind::Thumb => {
            let mut start = [0u8; 8];
            let read = file.read(&mut start)?;
            image_type(&start[..read]).ok_or_else(|| {
                AppError::invalid(format!("“{name}” não é uma imagem JPG ou PNG de verdade."))
            })?;
        }
        Kind::Video => {}
    }
    Ok(found)
}

pub fn image_type(start: &[u8]) -> Option<&'static str> {
    if start.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if start.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else {
        None
    }
}

/// Reabre um arquivo já escolhido, se ele ainda for o mesmo.
pub fn reopen(known: &FileRef) -> Result<File> {
    let path = Path::new(&known.path);
    let file = open(path)?;
    if describe(path, &file)? != *known {
        return Err(AppError::Conflict(format!(
            "“{}” mudou depois de ser escolhido. Escolha o arquivo de novo.",
            file_name(&known.path)
        )));
    }
    Ok(file)
}

pub fn get(db: &Connection, video_id: i64, kind: Kind) -> Result<Option<FileRef>> {
    Ok(db
        .query_row(
            "SELECT path, size, modified FROM files WHERE video_id = ?1 AND kind = ?2",
            params![video_id, kind.key()],
            |row| {
                Ok(FileRef {
                    path: row.get(0)?,
                    size: row.get::<_, i64>(1)? as u64,
                    modified: row.get(2)?,
                })
            },
        )
        .optional()?)
}

fn put(db: &Connection, video_id: i64, kind: Kind, file: &FileRef) -> Result<()> {
    db.execute(
        "INSERT INTO files (video_id, kind, path, size, modified) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (video_id, kind)
         DO UPDATE SET path = excluded.path, size = excluded.size, modified = excluded.modified",
        params![
            video_id,
            kind.key(),
            file.path,
            file.size as i64,
            file.modified
        ],
    )?;
    Ok(())
}

pub fn attach(db: &mut Connection, video_id: i64, kind: Kind, file: &FileRef) -> Result<Video> {
    let tx = db.transaction()?;
    videos::get(&tx, video_id)?;
    uploads::require_unlocked(&tx, video_id)?;
    put(&tx, video_id, kind, file)?;
    let video = videos::get(&tx, video_id)?;
    tx.commit()?;
    Ok(video)
}

/// Só tira a ligação: o arquivo continua onde está.
pub fn detach(db: &mut Connection, video_id: i64, kind: Kind) -> Result<Video> {
    let tx = db.transaction()?;
    uploads::require_unlocked(&tx, video_id)?;
    tx.execute(
        "DELETE FROM files WHERE video_id = ?1 AND kind = ?2",
        params![video_id, kind.key()],
    )?;
    let video = videos::get(&tx, video_id)?;
    tx.commit()?;
    Ok(video)
}

/// Título provisório: o nome do arquivo sem a extensão.
fn title_from(path: &str) -> String {
    let stem = Path::new(path)
        .file_stem()
        .map(|s| s.to_string_lossy().replace('_', " "))
        .unwrap_or_default();
    let clean: String = stem
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| !c.is_control())
        .take(TITLE_MAX)
        .collect();
    match clean.trim() {
        "" => "Vídeo sem título".into(),
        title => title.into(),
    }
}

/// Um vídeo novo para cada arquivo, já na etapa Pronto.
pub fn create_videos(
    db: &mut Connection,
    channel_id: i64,
    files: &[FileRef],
) -> Result<Vec<Video>> {
    // A categoria costuma se repetir no canal. O público infantil, não: isso sempre é perguntado.
    let category: Option<String> = db
        .query_row(
            "SELECT d.category FROM drafts d JOIN videos v ON v.id = d.video_id
             WHERE v.channel_id = ?1 ORDER BY v.id DESC LIMIT 1",
            [channel_id],
            |row| row.get(0),
        )
        .optional()?;
    let mut created = Vec::new();
    for file in files {
        let video = videos::create(
            db,
            VideoInput {
                title: title_from(&file.path),
                channel_id,
                project_id: None,
                stage: "pronto".into(),
                format: "video".into(),
                scheduled_at: None,
            },
        )?;
        if let Some(category) = &category {
            db.execute(
                "UPDATE drafts SET category = ?2 WHERE video_id = ?1",
                params![video.id, category],
            )?;
        }
        created.push(attach(db, video.id, Kind::Video, file)?);
    }
    Ok(created)
}

pub fn path_of(db: &Connection, video_id: i64, kind: Kind) -> Result<PathBuf> {
    get(db, video_id, kind)?
        .map(|file| file.path.into())
        .ok_or(AppError::NotFound("O arquivo"))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::{memory, TempDir};

    pub fn sample(dir: &TempDir, name: &str, bytes: &[u8]) -> PathBuf {
        let path = dir.0.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn only_real_videos_and_images_are_accepted() {
        let dir = TempDir::new();
        assert_eq!(
            inspect(&sample(&dir, "a.MP4", b"xx"), Kind::Video)
                .unwrap()
                .size,
            2
        );
        let refused = |name: &str, bytes: &[u8], kind| {
            inspect(&sample(&dir, name, bytes), kind)
                .unwrap_err()
                .to_string()
        };
        assert!(refused("a.txt", b"xx", Kind::Video).contains("“a.txt” não é um vídeo"));
        assert!(refused("vazio.mp4", b"", Kind::Video).contains("vazio"));
        assert!(refused("falsa.png", b"GIF89a--", Kind::Thumb).contains("de verdade"));
        assert!(refused("curta.png", b"\x89", Kind::Thumb).contains("de verdade"));
        assert!(refused("a.gif", b"GIF89a", Kind::Thumb).contains("JPG ou PNG"));
        inspect(&sample(&dir, "a.jpg", b"\xFF\xD8\xFF\xE0"), Kind::Thumb).unwrap();
        inspect(&sample(&dir, "a.png", b"\x89PNG\r\n\x1a\n--"), Kind::Thumb).unwrap();

        std::fs::create_dir(dir.0.join("pasta.mp4")).unwrap();
        assert!(inspect(&dir.0.join("pasta.mp4"), Kind::Video).is_err());
        let gone = inspect(&dir.0.join("sumiu.mp4"), Kind::Video).unwrap_err();
        assert!(gone.to_string().contains("não está mais"));
    }

    #[test]
    fn a_changed_file_is_noticed() {
        let dir = TempDir::new();
        let path = sample(&dir, "a.mp4", b"original");
        let known = inspect(&path, Kind::Video).unwrap();
        reopen(&known).unwrap();
        std::fs::write(&path, b"outro tamanho").unwrap();
        assert!(reopen(&known).unwrap_err().to_string().contains("mudou"));
        // Mesmo tamanho, gravado em outra hora.
        std::fs::write(&path, b"original").unwrap();
        let other = FileRef {
            modified: known.modified - 5,
            ..known
        };
        assert!(reopen(&other).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn a_file_being_written_is_not_accepted_and_stays_protected_while_open() {
        let dir = TempDir::new();
        let path = sample(&dir, "a.mp4", b"x");
        let writing = OpenOptions::new().append(true).open(&path).unwrap();
        let error = inspect(&path, Kind::Video).unwrap_err().to_string();
        assert!(error.contains("em uso por outro programa"), "{error}");
        drop(writing);
        let reading = open(&path).unwrap();
        assert!(std::fs::write(&path, b"troca").is_err());
        assert!(std::fs::remove_file(&path).is_err());
        drop(reading);
    }

    #[test]
    fn files_become_videos_without_exposing_the_folder() {
        let dir = TempDir::new();
        let mut db = memory();
        let first = inspect(&sample(&dir, "Meu_vídeo  novo.mp4", b"1"), Kind::Video).unwrap();
        let videos = create_videos(&mut db, 1, std::slice::from_ref(&first)).unwrap();
        assert_eq!(videos[0].title, "Meu vídeo novo");
        assert_eq!(videos[0].stage, "pronto");
        assert_eq!(videos[0].made_for_kids, None);
        assert_eq!(videos[0].visibility, "private");
        let shown = serde_json::to_string(&videos).unwrap();
        assert!(shown.contains("Meu_vídeo  novo.mp4"));
        assert!(!shown.contains(&*dir.0.file_name().unwrap().to_string_lossy()));

        db.execute("UPDATE drafts SET category = '20', made_for_kids = 1", [])
            .unwrap();
        let next = create_videos(&mut db, 1, &[first]).unwrap();
        assert_eq!(
            (next[0].category.as_str(), next[0].made_for_kids),
            ("20", None)
        );

        let id = next[0].id;
        assert_eq!(detach(&mut db, id, Kind::Video).unwrap().file, None);
        assert!(path_of(&db, id, Kind::Video).is_err());
        assert!(dir.0.join("Meu_vídeo  novo.mp4").exists());
        assert_eq!(title_from("C:\\x\\___.mp4"), "Vídeo sem título");
        assert_eq!(
            title_from(&format!("{}.mp4", "é".repeat(150)))
                .chars()
                .count(),
            100
        );
    }
}
