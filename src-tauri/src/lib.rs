mod accounts;
mod channels;
mod commands;
mod copies;
mod db;
mod error;
#[cfg(test)]
mod fake;
mod files;
mod google;
mod language;
mod playlists;
mod presets;
mod projects;
mod sender;
mod settings;
mod tasks;
mod templates;
mod transfer;
mod uploads;
mod validate;
mod vault;
mod videos;

use sender::{Event, Studio};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, PoisonError};
use tauri::window::Color;
use tauri::{
    App, AppHandle, DragDropEvent, Emitter, Manager, Theme, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

/// Permite usar outra pasta de dados, por exemplo nos testes de ponta a ponta.
const DATA_DIR_VAR: &str = "NEWZSTUDIO_DATA_DIR";

fn data_dir(app: &App) -> tauri::Result<PathBuf> {
    match std::env::var_os(DATA_DIR_VAR) {
        Some(dir) if !dir.is_empty() => Ok(PathBuf::from(dir)),
        _ => app.path().app_data_dir(),
    }
}

/// Nos testes, um servidor falso neste computador faz o papel do Google. Só vale junto com uma
/// pasta de dados própria, para nunca desviar o aplicativo de alguém.
fn fake_google() -> Option<u16> {
    std::env::var_os(DATA_DIR_VAR).filter(|dir| !dir.is_empty())?;
    std::env::var("NEWZSTUDIO_GOOGLE_PORT").ok()?.parse().ok()
}

/// Cada pasta de dados tem as próprias autorizações no cofre.
fn vault_name(dir: &Path) -> String {
    match std::env::var_os(DATA_DIR_VAR).filter(|dir| !dir.is_empty()) {
        Some(_) => format!("NewzStudio ({})", files::file_name(&dir.to_string_lossy())),
        None => "NewzStudio".into(),
    }
}

/// O que muda por causa do envio, sem a tela ter pedido.
#[derive(Clone, Serialize)]
struct News {
    uploads: Vec<uploads::Upload>,
    connections: Vec<accounts::Link>,
    video: Option<videos::Video>,
}

fn tell(app: &AppHandle, store: &db::Store, event: Event) {
    match event {
        Event::Progress(live) => {
            let _ = app.emit("envio-andamento", live);
        }
        Event::Changed { video } => {
            // Com o banco reservado, os avisos saem na mesma ordem em que foram lidos.
            let _ = store.with(|c| {
                let news = News {
                    uploads: uploads::list(c)?,
                    connections: accounts::list(c)?,
                    video: video.and_then(|id| videos::get(c, id).ok()),
                };
                let _ = app.emit("envio-mudou", news);
                Ok(())
            });
        }
    }
}

/// O que a tela fica sabendo de um arquivo arrastado.
#[derive(Clone, Serialize)]
struct Drag {
    count: usize,
    kind: &'static str,
}

impl Drag {
    fn of(paths: &[PathBuf]) -> Self {
        let image = |path: &PathBuf| {
            path.extension()
                .is_some_and(|e| files::THUMB_TYPES.contains(&&*e.to_string_lossy().to_lowercase()))
        };
        Self {
            count: paths.len(),
            kind: if paths.iter().all(image) {
                "thumb"
            } else {
                "video"
            },
        }
    }
}

/// Guarda o que foi solto na janela e só então avisa a tela, que não recebe os caminhos.
fn watch_drops(window: &WebviewWindow) {
    let handle = window.clone();
    window.on_window_event(move |event| {
        let WindowEvent::DragDrop(event) = event else {
            return;
        };
        let _ = match event {
            DragDropEvent::Enter { paths, .. } => handle.emit("arquivo-sobre", Drag::of(paths)),
            DragDropEvent::Drop { paths, .. } => {
                let state = handle.state::<commands::Dropped>();
                *state.0.lock().unwrap_or_else(PoisonError::into_inner) = paths.clone();
                handle.emit("arquivo-solto", Drag::of(paths))
            }
            DragDropEvent::Leave => handle.emit("arquivo-saiu", ()),
            _ => return,
        };
    });
}

fn theme_of(name: &str) -> Option<Theme> {
    match name {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None,
    }
}

/// Aplica o tema à barra de título e ao fundo da janela. Falhar aqui é só cosmético.
pub(crate) fn apply_theme(window: &WebviewWindow, name: &str) {
    let _ = window.set_theme(theme_of(name));
    let color = match window.theme() {
        Ok(Theme::Dark) => Color(23, 23, 23, 255),
        _ => Color(237, 243, 239, 255),
    };
    let _ = window.set_background_color(Some(color));
}

fn setup(app: &mut App) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let dir = data_dir(app)?;
    let store = Arc::new(db::Store::open(&dir));
    let theme = store
        .with(|c| settings::get(c))
        .map(|s| s.theme)
        .unwrap_or_else(|_| "system".into());
    let (handle, told) = (app.handle().clone(), Arc::clone(&store));
    let studio = Arc::new(Studio::new(
        Arc::clone(&store),
        google::Google::new(fake_google()),
        vault::Vault::system(vault_name(&dir)),
        Box::new(move |event| tell(&handle, &told, event)),
    ));
    app.manage(store);
    app.manage(Arc::clone(&studio));
    studio.start();
    app.manage(commands::Dropped::default());

    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("NewzStudio")
        .inner_size(1280.0, 800.0)
        .min_inner_size(960.0, 620.0)
        .center()
        .theme(theme_of(&theme))
        .build()?;
    apply_theme(&window, &theme);
    watch_drops(&window);
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            commands::load,
            commands::profile_create,
            commands::profile_rename,
            commands::profile_delete,
            commands::channel_create,
            commands::channel_update,
            commands::channel_delete,
            commands::channel_reorder,
            commands::project_create,
            commands::project_update,
            commands::project_delete,
            commands::video_create,
            commands::video_update,
            commands::video_move,
            commands::video_delete,
            commands::video_restore,
            commands::trash_list,
            commands::trash_empty,
            commands::task_create,
            commands::task_update,
            commands::task_delete,
            commands::template_create,
            commands::template_update,
            commands::template_delete,
            commands::preset_save,
            commands::settings_update,
            commands::language_use,
            commands::copy_list,
            commands::copy_daily,
            commands::copy_restore,
            commands::copy_delete,
            commands::data_export,
            commands::data_import,
            commands::data_folder,
            commands::file_videos,
            commands::file_attach,
            commands::file_detach,
            commands::file_measure,
            commands::file_preview,
            commands::google_credential,
            commands::google_credential_remove,
            commands::channel_connect,
            commands::channel_connect_stop,
            commands::channel_playlists,
            commands::channel_disconnect,
            commands::upload_create,
            commands::upload_pause,
            commands::upload_resume,
            commands::upload_cancel,
            commands::upload_forget,
            commands::upload_retry,
            commands::upload_open,
            commands::site_open,
        ])
        .run(tauri::generate_context!())
        .expect("não foi possível iniciar o NewzStudio");
}
