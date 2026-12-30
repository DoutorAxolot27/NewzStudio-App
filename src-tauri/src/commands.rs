//! Comandos expostos ao frontend. Aqui só há repasse: as regras ficam nos módulos.
//! `command(async)` tira o acesso ao banco da thread da janela.

use crate::accounts::{self, Disconnected, GoogleState, Link};
use crate::channels::{self, Channel, ChannelInput, Profile};
use crate::copies::{self, Copy};
use crate::db::{self, Store};
use crate::error::{AppError, Result};
use crate::files::{self, FileRef, Kind};
use crate::language::say;
use crate::playlists::{self, Playlist};
use crate::presets::{self, Preset, PresetInput};
use crate::projects::{self, Project, ProjectInput};
use crate::sender::Studio;
use crate::settings::{self, Settings, SettingsPatch};
use crate::tasks::{self, Task, TaskInput, TaskPatch};
use crate::templates::{self, Template, TemplateInput};
use crate::transfer;
use crate::uploads::{self, Seen, Upload};
use crate::videos::{self, Moved, Trashed, Video, VideoInput, VideoPatch};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use tauri::{command, AppHandle, Manager, State, WebviewWindow};

type Db<'a> = State<'a, Arc<Store>>;
type Post<'a> = State<'a, Arc<Studio>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    profiles: Vec<Profile>,
    channels: Vec<Channel>,
    projects: Vec<Project>,
    videos: Vec<Video>,
    tasks: Vec<Task>,
    templates: Vec<Template>,
    presets: Vec<Preset>,
    playlists: Vec<Playlist>,
    connections: Vec<Link>,
    uploads: Vec<Upload>,
    google: GoogleState,
    settings: Settings,
    version: &'static str,
}

#[command(async)]
pub fn load(db: Db, studio: Post) -> Result<Snapshot> {
    db.retry();
    let google = studio.google_state();
    db.with(|c| {
        Ok(Snapshot {
            profiles: channels::list_profiles(c)?,
            channels: channels::list_channels(c)?,
            projects: projects::list(c)?,
            videos: videos::list(c)?,
            tasks: tasks::list(c)?,
            templates: templates::list(c)?,
            presets: presets::list(c)?,
            playlists: playlists::list(c)?,
            connections: accounts::list(c)?,
            uploads: uploads::list(c)?,
            google,
            settings: settings::get(c)?,
            version: env!("CARGO_PKG_VERSION"),
        })
    })
}

#[command(async)]
pub fn profile_create(db: Db, alias: String) -> Result<Profile> {
    db.with(|c| channels::create_profile(c, &alias))
}

#[command(async)]
pub fn profile_rename(db: Db, id: i64, alias: String) -> Result<Profile> {
    db.with(|c| channels::rename_profile(c, id, &alias))
}

#[command(async)]
pub fn profile_delete(db: Db, id: i64) -> Result<()> {
    db.with(|c| channels::delete_profile(c, id))
}

#[command(async)]
pub fn channel_create(db: Db, input: ChannelInput) -> Result<Channel> {
    db.with(|c| channels::create_channel(c, input))
}

#[command(async)]
pub fn channel_update(db: Db, id: i64, input: ChannelInput) -> Result<Channel> {
    db.with(|c| channels::update_channel(c, id, input))
}

#[command(async)]
pub fn channel_delete(db: Db, studio: Post, id: i64) -> Result<()> {
    db.with(|c| channels::require_empty(c, id))?;
    // Antes de apagar: depois, ninguém saberia mais qual autorização cancelar.
    studio.disconnect(id)?;
    db.with(|c| channels::delete_channel(c, id))
}

#[command(async)]
pub fn channel_reorder(db: Db, ids: Vec<i64>) -> Result<()> {
    db.with(|c| channels::reorder(c, &ids))
}

#[command(async)]
pub fn project_create(db: Db, input: ProjectInput) -> Result<Project> {
    db.with(|c| projects::create(c, input))
}

#[command(async)]
pub fn project_update(db: Db, id: i64, input: ProjectInput) -> Result<Project> {
    db.with(|c| projects::update(c, id, input))
}

#[command(async)]
pub fn project_delete(db: Db, id: i64) -> Result<()> {
    db.with(|c| projects::delete(c, id))
}

#[command(async)]
pub fn video_create(db: Db, input: VideoInput) -> Result<Video> {
    db.with(|c| videos::create(c, input))
}

#[command(async)]
pub fn video_update(db: Db, id: i64, patch: VideoPatch) -> Result<Video> {
    db.with(|c| videos::update(c, id, patch))
}

#[command(async)]
pub fn video_move(db: Db, id: i64, stage: String, before: Option<i64>) -> Result<Moved> {
    db.with(|c| videos::move_to(c, id, &stage, before))
}

/// Vai para a lixeira. O vídeo do computador e o do YouTube não são tocados.
#[command(async)]
pub fn video_delete(db: Db, studio: Post, id: i64) -> Result<()> {
    db.with(|c| videos::delete(c, id))?;
    studio.changed(id);
    Ok(())
}

#[derive(Serialize)]
pub struct Restored {
    video: Video,
    tasks: Vec<Task>,
}

#[command(async)]
pub fn video_restore(db: Db, studio: Post, id: i64) -> Result<Restored> {
    let restored = db.with(|c| {
        videos::restore(c, id)?;
        Ok(Restored {
            video: videos::get(c, id)?,
            tasks: tasks::list(c)?,
        })
    })?;
    studio.changed(id);
    Ok(restored)
}

#[command(async)]
pub fn trash_list(db: Db) -> Result<Vec<Trashed>> {
    db.with(|c| videos::trash(c))
}

/// Apaga de vez um vídeo da lixeira ou, sem `id`, todos.
#[command(async)]
pub fn trash_empty(db: Db, id: Option<i64>) -> Result<()> {
    db.with(|c| match id {
        Some(id) => videos::destroy(c, id),
        None => videos::empty_trash(c),
    })
}

#[command(async)]
pub fn task_create(db: Db, input: TaskInput) -> Result<Task> {
    db.with(|c| tasks::create(c, input))
}

#[command(async)]
pub fn task_update(db: Db, id: i64, patch: TaskPatch) -> Result<Task> {
    db.with(|c| tasks::update(c, id, patch))
}

#[command(async)]
pub fn task_delete(db: Db, id: i64) -> Result<()> {
    db.with(|c| tasks::delete(c, id))
}

#[command(async)]
pub fn template_create(db: Db, channel_id: i64, input: TemplateInput) -> Result<Template> {
    db.with(|c| templates::create(c, channel_id, input))
}

#[command(async)]
pub fn template_update(db: Db, id: i64, input: TemplateInput) -> Result<Template> {
    db.with(|c| templates::update(c, id, input))
}

#[command(async)]
pub fn template_delete(db: Db, id: i64) -> Result<()> {
    db.with(|c| templates::delete(c, id))
}

#[command(async)]
pub fn preset_save(
    db: Db,
    channel_id: i64,
    format: String,
    input: PresetInput,
    waiting: bool,
) -> Result<presets::Changed> {
    db.with(|c| presets::change(c, channel_id, &format, input, waiting))
}

#[command(async)]
pub fn settings_update(db: Db, window: WebviewWindow, patch: SettingsPatch) -> Result<Settings> {
    let settings = db.with(|c| settings::update(c, patch))?;
    crate::apply_theme(&window, &settings.theme);
    Ok(settings)
}

/// A tela avisa sempre que o idioma dela muda. Sem `async`, para valerem na ordem em que chegam.
#[command]
pub fn language_use(language: &str, videos: &str) -> Result<()> {
    crate::language::set(language, videos)
}

/// O que passou a valer depois de restaurar ou importar.
#[derive(Serialize)]
pub struct Replaced {
    videos: usize,
    projects: usize,
}

fn replace(studio: &Studio, window: &WebviewWindow, staging: &Connection) -> Result<Replaced> {
    uploads::retire(staging)?;
    let leftovers = studio.leftovers();
    let replaced = Replaced {
        videos: videos::list(staging)?.len(),
        projects: projects::list(staging)?.len(),
    };
    studio.store.replace(staging)?;
    studio.sweep(&leftovers);
    crate::apply_theme(window, &settings::get(staging)?.theme);
    Ok(replaced)
}

#[command(async)]
pub fn copy_list(db: Db) -> Vec<Copy> {
    copies::list(db.dir())
}

#[command(async)]
pub fn copy_daily(db: Db) -> Result<bool> {
    db.with(|c| {
        let made = copies::daily(c, db.dir())?;
        // Só depois da cópia, que ainda guarda o que sai da lixeira.
        videos::purge(c)?;
        Ok(made)
    })
}

#[command(async)]
pub fn copy_delete(db: Db, name: String) -> Result<()> {
    copies::delete(db.dir(), &name)
}

#[command(async)]
pub fn copy_restore(db: Db, studio: Post, window: WebviewWindow, name: String) -> Result<Replaced> {
    let staging = db::stage_copy(&copies::open(db.dir(), &name)?)?;
    replace(&studio, &window, &staging)
}

fn json_dialog(window: &WebviewWindow, title: &str) -> rfd::FileDialog {
    rfd::FileDialog::new()
        .set_parent(window)
        .set_title(title)
        .add_filter(say("Dados do NewzStudio", "NewzStudio data"), &["json"])
}

/// O caminho é escolhido na janela do sistema, nunca enviado pela interface.
/// Devolve só o nome do arquivo, ou `None` se a pessoa cancelar.
#[command(async)]
pub fn data_export(db: Db, window: WebviewWindow) -> Result<Option<String>> {
    let today: String =
        db.with(|c| Ok(c.query_row("SELECT date('now', 'localtime')", [], |r| r.get(0))?))?;
    let Some(path) = json_dialog(&window, say("Exportar dados", "Export data"))
        .set_file_name(format!("newzstudio-{today}.json"))
        .save_file()
    else {
        return Ok(None);
    };
    let text = db.with(|c| transfer::export(c))?;
    std::fs::write(&path, text)?;
    Ok(Some(files::file_name(&path.to_string_lossy())))
}

const IMPORT_MAX: u64 = 200 * 1024 * 1024;

#[command(async)]
pub fn data_import(studio: Post, window: WebviewWindow) -> Result<Option<Replaced>> {
    let Some(path) = json_dialog(&window, say("Importar dados", "Import data")).pick_file() else {
        return Ok(None);
    };
    if std::fs::metadata(&path)?.len() > IMPORT_MAX {
        return Err(AppError::invalid(
            "Este arquivo é grande demais para ser uma exportação do NewzStudio.",
        ));
    }
    let staging = transfer::import(&std::fs::read(&path)?)?;
    replace(&studio, &window, &staging).map(Some)
}

#[command(async)]
pub fn data_folder(db: Db) -> Result<()> {
    Ok(open::that_detached(db.dir())?)
}

// Arquivos --------------------------------------------------------------------------

/// O que foi solto na janela por último. A tela só fica sabendo que algo chegou.
#[derive(Default)]
pub struct Dropped(pub Mutex<Vec<PathBuf>>);

fn choose(
    window: &WebviewWindow,
    dropped: &Dropped,
    kind: Kind,
    drop: bool,
    many: bool,
) -> Result<Vec<FileRef>> {
    let paths = if drop {
        std::mem::take(&mut *dropped.0.lock().unwrap_or_else(PoisonError::into_inner))
    } else {
        let (title, filter) = match kind {
            Kind::Video => (
                say("Escolher vídeo", "Choose video"),
                say("Vídeos", "Videos"),
            ),
            Kind::Thumb => (
                say("Escolher thumbnail", "Choose thumbnail"),
                say("Imagens", "Images"),
            ),
        };
        let dialog = rfd::FileDialog::new()
            .set_parent(window)
            .set_title(title)
            .add_filter(filter, kind.types());
        if many {
            dialog.pick_files()
        } else {
            dialog.pick_file().map(|path| vec![path])
        }
        .unwrap_or_default()
    };
    if !many && paths.len() > 1 {
        return Err(AppError::invalid("Solte um arquivo só."));
    }
    paths
        .iter()
        .map(|path| files::inspect(path, kind))
        .collect()
}

/// Um vídeo novo para cada arquivo. Vazio se a pessoa cancelar.
#[command(async)]
pub fn file_videos(
    db: Db,
    window: WebviewWindow,
    dropped: State<Dropped>,
    channel_id: i64,
    drop: bool,
) -> Result<Vec<Video>> {
    let chosen = choose(&window, &dropped, Kind::Video, drop, true)?;
    db.with(|c| files::create_videos(c, channel_id, &chosen))
}

#[command(async)]
pub fn file_attach(
    db: Db,
    window: WebviewWindow,
    dropped: State<Dropped>,
    video_id: i64,
    kind: Kind,
    drop: bool,
) -> Result<Option<Video>> {
    db.with(|c| uploads::require_unlocked(c, video_id))?;
    let chosen = choose(&window, &dropped, kind, drop, false)?;
    chosen
        .first()
        .map(|file| db.with(|c| files::attach(c, video_id, kind, file)))
        .transpose()
}

#[command(async)]
pub fn file_detach(db: Db, video_id: i64, kind: Kind) -> Result<Video> {
    db.with(|c| files::detach(c, video_id, kind))
}

/// Guarda as medidas que a tela leu do arquivo.
#[command(async)]
pub fn file_measure(db: Db, video_id: i64, width: i64, height: i64, seconds: f64) -> Result<Video> {
    db.with(|c| files::measure(c, video_id, width, height, seconds))
}

/// Libera a leitura só deste arquivo, para a prévia, e devolve o endereço dele.
#[command(async)]
pub fn file_preview(app: AppHandle, db: Db, video_id: i64, kind: Kind) -> Result<PathBuf> {
    let path = db.with(|c| files::path_of(c, video_id, kind))?;
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|_| AppError::invalid("Não foi possível mostrar a prévia."))?;
    Ok(path)
}

// YouTube ---------------------------------------------------------------------------

/// Conversas com o Google podem demorar: não podem ocupar as linhas que atendem a tela.
async fn apart<T: Send + 'static>(
    studio: Post<'_>,
    job: impl FnOnce(&Studio) -> Result<T> + Send + 'static,
) -> Result<T> {
    let studio = Arc::clone(&studio);
    tauri::async_runtime::spawn_blocking(move || job(&studio))
        .await
        .unwrap_or_else(|_| Err(AppError::Google("Algo deu errado. Tente de novo.".into())))
}

/// O arquivo da credencial é lido uma vez e guardado no cofre do sistema.
#[command(async)]
pub fn google_credential(studio: Post, window: WebviewWindow) -> Result<Option<GoogleState>> {
    let title = say(
        "Escolher a credencial do Google Cloud",
        "Choose the Google Cloud credential",
    );
    let Some(path) = json_dialog(&window, title).pick_file() else {
        return Ok(None);
    };
    if std::fs::metadata(&path)?.len() > 64 * 1024 {
        return Err(AppError::invalid(
            "Este não é o arquivo de credencial do Google Cloud.",
        ));
    }
    studio.set_client(&String::from_utf8_lossy(&std::fs::read(&path)?))?;
    Ok(Some(studio.google_state()))
}

#[command(async)]
pub fn google_credential_remove(studio: Post) -> Result<GoogleState> {
    studio.remove_client()?;
    Ok(studio.google_state())
}

#[derive(Serialize)]
pub struct Connected {
    id: i64,
    channels: Vec<Channel>,
    connections: Vec<Link>,
    playlists: Vec<Playlist>,
}

#[command]
pub async fn channel_connect(
    studio: Post<'_>,
    window: WebviewWindow,
    channel_id: Option<i64>,
) -> Result<Option<Connected>> {
    let connected = apart(studio, move |studio| {
        let Some(id) = studio.connect(channel_id)? else {
            return Ok(None);
        };
        studio.store.with(|c| {
            Ok(Some(Connected {
                id,
                channels: channels::list_channels(c)?,
                connections: accounts::list(c)?,
                playlists: playlists::list(c)?,
            }))
        })
    })
    .await;
    // O navegador ficou na frente.
    if !matches!(connected, Ok(None)) {
        let _ = window.set_focus();
    }
    connected
}

#[command(async)]
pub fn channel_connect_stop(studio: Post) {
    studio.stop_connecting();
}

#[command]
pub async fn channel_playlists(studio: Post<'_>, id: i64) -> Result<Vec<Playlist>> {
    apart(studio, move |studio| studio.sync_playlists(id)).await
}

#[command]
pub async fn channel_disconnect(studio: Post<'_>, id: i64) -> Result<Disconnected> {
    apart(studio, move |studio| studio.disconnect(id)).await
}

#[command(async)]
pub fn upload_create(db: Db, studio: Post, video_id: i64, seen: Seen) -> Result<()> {
    db.with(|c| uploads::create(c, video_id, &seen, chrono::Utc::now()))?;
    studio.changed(video_id);
    studio.wake();
    Ok(())
}

#[command(async)]
pub fn upload_pause(studio: Post, id: i64) -> Result<()> {
    studio.pause(id)
}

#[command(async)]
pub fn upload_resume(studio: Post, id: i64) -> Result<()> {
    studio.resume(id)
}

#[command]
pub async fn upload_cancel(studio: Post<'_>, id: i64) -> Result<()> {
    apart(studio, move |studio| studio.cancel(id)).await
}

#[command(async)]
pub fn upload_forget(db: Db, studio: Post, id: i64) -> Result<()> {
    let video = db.with(|c| {
        let video = uploads::get(c, id)?.video_id;
        uploads::forget(c, id)?;
        Ok(video)
    })?;
    studio.changed(video);
    Ok(())
}

#[command(async)]
pub fn upload_retry(studio: Post, id: i64) -> Result<()> {
    studio.retry(id)
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Page {
    Watch,
    Studio,
}

/// Abre o vídeo no navegador.
#[command(async)]
pub fn upload_open(db: Db, studio: Post, id: i64, page: Page) -> Result<()> {
    let video = db
        .with(|c| uploads::get(c, id))?
        .remote_id
        .unwrap_or_default();
    if video.is_empty()
        || !video
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
    {
        return Err(AppError::NotFound("O vídeo"));
    }
    studio.browse(&match page {
        Page::Watch => format!("https://www.youtube.com/watch?v={video}"),
        Page::Studio => format!("https://studio.youtube.com/video/{video}/edit"),
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Site {
    Terms,
    Privacy,
    Permissions,
    Cloud,
    Emgn,
}

/// A tela só escolhe entre estes endereços; nunca manda um.
#[command(async)]
pub fn site_open(studio: Post, site: Site) -> Result<()> {
    studio.browse(match site {
        Site::Terms => "https://www.youtube.com/t/terms",
        Site::Privacy => "https://policies.google.com/privacy",
        Site::Permissions => "https://security.google.com/settings/security/permissions",
        Site::Cloud => "https://console.cloud.google.com/",
        Site::Emgn => "https://emgngroup.com/",
    })
}
