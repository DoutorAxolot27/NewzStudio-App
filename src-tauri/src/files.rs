//! O vídeo e a thumbnail no computador. O aplicativo só lê: nunca copia, move ou altera.

use crate::error::{AppError, Result};
use crate::presets;
use crate::uploads;
use crate::validate::TITLE_MAX;
use crate::videos::{self, Video, VideoInput, VideoPatch};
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
    /// `None` até a tela conseguir medir, e sempre em uma thumbnail.
    pub shape: Option<Shape>,
}

/// Medidas do vídeo. Quem mede é a tela, que sabe abrir o arquivo.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Shape {
    pub width: i64,
    pub height: i64,
    pub seconds: f64,
    /// O YouTube trata como Short.
    pub short: bool,
}

impl Shape {
    /// Um Short é um vídeo em pé ou quadrado de até 3 minutos.
    pub fn new(width: i64, height: i64, seconds: f64) -> Option<Self> {
        let real = width > 0 && height > 0 && seconds.is_finite() && seconds > 0.0;
        real.then_some(Self {
            width,
            height,
            seconds,
            short: height >= width && seconds <= 180.0,
        })
    }

    pub fn from_row(row: &Row) -> rusqlite::Result<Option<Self>> {
        let size: (Option<i64>, Option<i64>) = (row.get("width")?, row.get("height")?);
        let seconds: Option<f64> = row.get("seconds")?;
        Ok(match (size, seconds) {
            ((Some(width), Some(height)), Some(seconds)) => Self::new(width, height, seconds),
            _ => None,
        })
    }
}

impl FileInfo {
    pub fn from_row(row: &Row, path: &str, size: &str) -> rusqlite::Result<Option<Self>> {
        let Some(path) = row.get::<_, Option<String>>(path)? else {
            return Ok(None);
        };
        Ok(Some(Self {
            name: file_name(&path),
            size: row.get(size)?,
            shape: None,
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
         DO UPDATE SET path = excluded.path, size = excluded.size, modified = excluded.modified,
                       width = NULL, height = NULL, seconds = NULL",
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

/// Guarda as medidas. Na primeira vez, elas também dizem se é um Short ou um vídeo longo; depois,
/// vale o que a pessoa escolher.
pub fn measure(
    db: &mut Connection,
    video_id: i64,
    width: i64,
    height: i64,
    seconds: f64,
) -> Result<Video> {
    let shape = Shape::new(width, height, seconds)
        .ok_or_else(|| AppError::invalid("Não deu para medir este vídeo."))?;
    let tx = db.transaction()?;
    let mut video = videos::get(&tx, video_id)?;
    let first = video.file.as_ref().is_some_and(|file| file.shape.is_none());
    tx.execute(
        "UPDATE files SET width = ?2, height = ?3, seconds = ?4 WHERE video_id = ?1 AND kind = 'video'",
        params![video_id, width, height, seconds],
    )?;
    let format = if shape.short { "short" } else { "video" };
    if first
        && video.format != "live"
        && video.format != format
        && uploads::require_unlocked(&tx, video_id).is_ok()
    {
        let patch = VideoPatch {
            format: Some(format.into()),
            ..VideoPatch::default()
        };
        videos::update_in(&tx, video_id, patch)?;
    }
    video = videos::get(&tx, video_id)?;
    tx.commit()?;
    Ok(video)
}

/// Título provisório: o nome do arquivo sem a extensão.
fn title_from(path: &str, room: usize) -> String {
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
        .take(room)
        .collect();
    match clean.trim() {
        "" => crate::language::say("Vídeo sem título", "Untitled video").into(),
        title => title.into(),
    }
}

/// Um vídeo novo para cada arquivo, já na etapa Pronto.
pub fn create_videos(
    db: &mut Connection,
    channel_id: i64,
    files: &[FileRef],
) -> Result<Vec<Video>> {
    // Sem um padrão do canal, ao menos a categoria costuma se repetir. O público infantil, não:
    // isso só vem respondido se a pessoa deixou assim no padrão.
    let category: Option<String> = db
        .query_row(
            "SELECT d.category FROM drafts d JOIN videos v ON v.id = d.video_id
             WHERE v.channel_id = ?1 AND NOT EXISTS (SELECT 1 FROM presets WHERE channel_id = ?1)
             ORDER BY v.id DESC LIMIT 1",
            [channel_id],
            |row| row.get(0),
        )
        .optional()?;
    // O padrão do canal ainda acrescenta o começo e o fim do título.
    let room = presets::find(db, channel_id, "video")?.map_or(TITLE_MAX, |preset| preset.room());
    let mut created = Vec::new();
    for file in files {
        let video = videos::create(
            db,
            VideoInput {
                title: title_from(&file.path, room),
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
        assert_eq!(title_from("C:\\x\\___.mp4", 100), "Vídeo sem título");
        let long = format!("{}.mp4", "é".repeat(150));
        assert_eq!(title_from(&long, 100).chars().count(), 100);
    }

    #[test]
    fn the_channel_pattern_fills_new_videos() {
        let dir = TempDir::new();
        let mut db = memory();
        let pattern = presets::tests::aulas();
        presets::save(&db, 1, "video", pattern).unwrap();
        let path = sample(&dir, &format!("{}.mp4", "é".repeat(150)), b"1");
        let file = inspect(&path, Kind::Video).unwrap();
        let video = create_videos(&mut db, 1, &[file]).unwrap().remove(0);
        // O nome do arquivo cede lugar para o começo e o fim.
        assert_eq!(video.title.chars().count(), 100);
        assert!(video.title.starts_with("AULA | é") && video.title.ends_with("é #estudo"));
        assert_eq!(video.category, "27");
    }

    #[test]
    fn measuring_says_if_it_is_a_short_only_once() {
        let dir = TempDir::new();
        let mut db = memory();
        let file = inspect(&sample(&dir, "a.mp4", b"1"), Kind::Video).unwrap();
        let id = create_videos(&mut db, 1, std::slice::from_ref(&file)).unwrap()[0].id;
        let video = measure(&mut db, id, 1080, 1920, 45.5).unwrap();
        assert_eq!(video.format, "short");
        let shape = video.file.unwrap().shape.unwrap();
        assert_eq!(
            (shape.width, shape.seconds, shape.short),
            (1080, 45.5, true)
        );

        // A escolha da pessoa não é desfeita quando a prévia abre de novo.
        let choice = VideoPatch {
            format: Some("video".into()),
            ..Default::default()
        };
        videos::update(&mut db, id, choice).unwrap();
        assert_eq!(
            measure(&mut db, id, 1080, 1920, 45.5).unwrap().format,
            "video"
        );
        // Outro arquivo é medido de novo.
        let video = attach(&mut db, id, Kind::Video, &file).unwrap();
        assert_eq!(video.file.unwrap().shape, None);
        assert_eq!(
            measure(&mut db, id, 1080, 1080, 180.0).unwrap().format,
            "short"
        );

        for (width, height, seconds, short) in [
            (1080, 1920, 180.5, false),
            (1920, 1080, 30.0, false),
            (1080, 1080, 1.0, true),
        ] {
            assert_eq!(Shape::new(width, height, seconds).unwrap().short, short);
        }
        for (width, height, seconds) in [(0, 0, 9.0), (1, 1, f64::INFINITY), (1, 1, f64::NAN)] {
            assert!(measure(&mut db, id, width, height, seconds).is_err());
        }
        detach(&mut db, id, Kind::Video).unwrap();
        assert_eq!(measure(&mut db, id, 1, 1, 1.0).unwrap().file, None);
    }
}
