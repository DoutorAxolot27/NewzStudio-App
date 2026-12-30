//! Conexão dos canais com o YouTube. O login acontece no navegador, na página do próprio Google;
//! o aplicativo só recebe uma autorização, que fica no cofre do sistema.

use crate::error::{AppError, Result};
use crate::google::{Client, Identity, Pending};
use crate::language::say;
use crate::playlists::{self, Playlist};
use crate::sender::{Event, Studio};
use crate::uploads;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

const CLIENT_KEY: &str = "credencial";
const LOGIN_LIMIT: Duration = Duration::from_secs(5 * 60);
const COLORS: [&str; 8] = [
    "#3d7be0", "#e0823d", "#2f9e6e", "#a45fc0", "#d64f7a", "#d1a52c", "#2ba3b5", "#7a8794",
];

pub fn token_key(youtube_id: &str) -> String {
    format!("canal-{youtube_id}")
}

/// O canal do YouTube ligado a um canal daqui.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub channel_id: i64,
    pub youtube_id: String,
    pub title: String,
    pub avatar: String,
    pub status: String,
    /// A pessoa também deixou mexer em playlists.
    pub playlists: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleState {
    /// Já dá para conectar canais.
    pub ready: bool,
    /// A credencial veio com o aplicativo.
    pub built_in: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Disconnected {
    /// `false`: o Google não respondeu, e a pessoa precisa tirar o acesso na conta dela.
    pub revoked: bool,
}

pub fn list(db: &Connection) -> Result<Vec<Link>> {
    let mut statement = db.prepare("SELECT * FROM connections ORDER BY channel_id")?;
    let rows = statement.query_map([], |row| {
        Ok(Link {
            channel_id: row.get("channel_id")?,
            youtube_id: row.get("youtube_id")?,
            title: row.get("title")?,
            avatar: row.get("avatar")?,
            status: row.get("status")?,
            playlists: row.get("playlists")?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn expire(db: &Connection, youtube_id: &str) -> Result<()> {
    db.execute(
        "UPDATE connections SET status = 'expirada' WHERE youtube_id = ?1",
        [youtube_id],
    )?;
    Ok(())
}

/// Sem `avatar`, a foto continua a mesma.
pub fn confirm(db: &Connection, who: &Identity, avatar: Option<&str>) -> Result<()> {
    db.execute(
        "UPDATE connections
         SET title = ?2, avatar = coalesce(?3, avatar), status = 'ok',
             checked_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE youtube_id = ?1",
        params![who.youtube_id, who.title, avatar],
    )?;
    Ok(())
}

/// Sigla provisória: as iniciais das primeiras palavras ou o começo do nome.
fn code_from(title: &str) -> String {
    let words: Vec<Vec<char>> = title
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| w.chars().collect())
        .collect();
    let code: String = match words.as_slice() {
        [] => "YT".into(),
        [one] => one.iter().take(2).collect(),
        many => many.iter().take(3).map(|w| w[0]).collect(),
    };
    // Maiúsculas podem crescer: "ß" vira "SS".
    code.to_uppercase().chars().take(3).collect()
}

/// Liga o canal do YouTube a `channel_id` ou, sem ele, cria o canal aqui. Devolve o canal.
fn save(
    db: &mut Connection,
    channel_id: Option<i64>,
    who: &Identity,
    avatar: &str,
    playlists: bool,
) -> Result<i64> {
    let tx = db.transaction()?;
    let owner: Option<(i64, String)> = tx
        .query_row(
            "SELECT c.id, c.name FROM connections k JOIN channels c ON c.id = k.channel_id
             WHERE k.youtube_id = ?1",
            [&who.youtube_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let id = match (channel_id, owner) {
        (Some(wanted), Some((owner, name))) if wanted != owner => {
            return Err(AppError::Conflict(format!(
                "“{}” já está conectado em “{name}”. Escolha outro canal na página do Google.",
                who.title
            )));
        }
        (None, Some((owner, _))) => owner,
        (Some(wanted), _) => {
            crate::channels::require_channel(&tx, wanted)?;
            let other: Option<String> = tx
                .query_row(
                    "SELECT title FROM connections WHERE channel_id = ?1 AND youtube_id <> ?2",
                    params![wanted, who.youtube_id],
                    |row| row.get(0),
                )
                .optional()?;
            if let Some(expected) = other {
                return Err(AppError::Conflict(format!(
                    "Você escolheu “{}”, mas este canal é o “{expected}”. Tente de novo e escolha “{expected}”, ou desconecte antes para trocar.",
                    who.title
                )));
            }
            wanted
        }
        (None, None) => {
            let name: String = who
                .title
                .chars()
                .filter(|c| !c.is_control())
                .take(60)
                .collect();
            let name = match name.trim() {
                "" => say("Meu canal", "My channel"),
                name => name,
            };
            let count: i64 = tx.query_row("SELECT count(*) FROM channels", [], |r| r.get(0))?;
            tx.query_row(
                "INSERT INTO channels (name, code, color, position)
                 VALUES (?1, ?2, ?3, (SELECT coalesce(max(position), -1) + 1 FROM channels))
                 RETURNING id",
                params![name, code_from(name), COLORS[count as usize % COLORS.len()]],
                |row| row.get(0),
            )?
        }
    };
    tx.execute(
        "INSERT INTO connections (channel_id, youtube_id, title, avatar, playlists)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (channel_id, platform) DO UPDATE SET title = excluded.title, avatar = excluded.avatar,
             playlists = excluded.playlists, status = 'ok', checked_at = excluded.checked_at",
        params![id, who.youtube_id, who.title, avatar, playlists],
    )?;
    tx.commit()?;
    Ok(id)
}

impl Studio {
    // Credencial ---------------------------------------------------------------

    pub fn client(&self) -> Result<Client> {
        if let Some(client) = Client::built_in() {
            return Ok(client);
        }
        self.vault
            .get(CLIENT_KEY)?
            .and_then(|json| serde_json::from_str(&json).ok())
            .ok_or_else(|| {
                AppError::invalid("Falta a credencial do Google. Escolha uma ao conectar o canal.")
            })
    }

    pub fn google_state(&self) -> GoogleState {
        GoogleState {
            ready: self.client().is_ok(),
            built_in: Client::built_in().is_some(),
        }
    }

    /// Autorizações só valem para a credencial em que foram feitas.
    fn expire_all(&self) -> Result<()> {
        for link in self.store.with(|db| list(db))? {
            self.google.forget(&link.youtube_id);
            self.store.with(|db| expire(db, &link.youtube_id))?;
        }
        (self.notify)(Event::Changed { video: None });
        Ok(())
    }

    pub fn set_client(&self, file: &str) -> Result<()> {
        let client = Client::from_file(file).map_err(AppError::invalid)?;
        let before = self.client().ok();
        let json = serde_json::to_string(&client).map_err(|_| {
            AppError::invalid("Este não é o arquivo de credencial do Google Cloud.")
        })?;
        self.vault.set(CLIENT_KEY, &json)?;
        if before.is_some_and(|before| before.client_id != client.client_id) {
            self.expire_all()?;
        }
        Ok(())
    }

    pub fn remove_client(&self) -> Result<()> {
        self.vault.delete(CLIENT_KEY)?;
        self.expire_all()
    }

    // Login --------------------------------------------------------------------

    /// Faz o login no navegador. Devolve o canal conectado, ou `None` se a pessoa desistiu.
    pub fn connect(&self, channel_id: Option<i64>) -> Result<Option<i64>> {
        let client = self.client()?;
        // Um login novo encerra o anterior, que pode ter ficado esquecido em outra aba.
        let turn = self.login.fetch_add(1, Ordering::SeqCst) + 1;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let port = listener.local_addr()?.port();
        let pending = self.google.begin(&client, port)?;
        self.browse(&pending.url)?;
        let waiting = || self.login.load(Ordering::SeqCst) == turn;
        let Some(code) = wait_for_code(&listener, &pending, waiting)? else {
            return Ok(None);
        };
        drop(listener);

        let grant = self.google.finish(&client, &pending, &code)?;
        let who = self.google.identity(&grant.access)?;
        let avatar = self.google.picture(&who.avatar).unwrap_or_default();
        if !waiting() {
            return Ok(None);
        }
        let key = token_key(&who.youtube_id);
        let before = self.vault.get(&key)?;
        self.vault.set(&key, &grant.refresh)?;
        let saved = self
            .store
            .with(|db| save(db, channel_id, &who, &avatar, grant.playlists));
        match saved {
            Ok(id) => {
                self.google.forget(&who.youtube_id);
                if grant.playlists {
                    // Se não der agora, a tela tem um botão para buscar de novo.
                    let _ = self.sync_playlists(id);
                }
                Ok(Some(id))
            }
            Err(error) => {
                match before {
                    Some(before) => self.vault.set(&key, &before)?,
                    None => self.vault.delete(&key)?,
                }
                Err(error)
            }
        }
    }

    /// Pergunta ao YouTube quais são as playlists do canal. Devolve as de todos os canais.
    pub fn sync_playlists(&self, channel_id: i64) -> Result<Vec<Playlist>> {
        let youtube_id = self
            .store
            .with(|db| list(db))?
            .into_iter()
            .find(|link| link.channel_id == channel_id)
            .ok_or_else(|| AppError::invalid("Conecte este canal ao YouTube antes."))?
            .youtube_id;
        let access = self.access(&youtube_id)?;
        let found = self.google.playlists(&access)?;
        self.store.with(|db| {
            playlists::replace(db, channel_id, &found)?;
            playlists::list(db)
        })
    }

    pub fn stop_connecting(&self) {
        self.login.fetch_add(1, Ordering::SeqCst);
    }

    /// Abre um endereço fixo do código no navegador padrão.
    pub fn browse(&self, url: &str) -> Result<()> {
        if self.google.is_local() {
            self.google.follow(url);
            return Ok(());
        }
        open::that_detached(url)
            .map_err(|_| AppError::Conflict("Não foi possível abrir o navegador.".into()))
    }

    /// Tira a autorização daqui e pede ao Google para cancelá-la.
    pub fn disconnect(&self, channel_id: i64) -> Result<Disconnected> {
        let found = self.store.with(|db| {
            let link = list(db)?
                .into_iter()
                .find(|link| link.channel_id == channel_id);
            let Some(link) = link else { return Ok(None) };
            if uploads::jobs(db, "state = 'enviando'")?
                .iter()
                .any(|job| job.youtube_id == link.youtube_id)
            {
                return Err(AppError::Conflict(
                    "Há um vídeo sendo enviado para este canal. Pause ou cancele antes.".into(),
                ));
            }
            for job in uploads::jobs(db, "state = 'fila'")? {
                if job.youtube_id == link.youtube_id {
                    uploads::change(
                        db,
                        job.id,
                        &["fila"],
                        "pausado",
                        "O canal foi desconectado.",
                    )?;
                }
            }
            db.execute(
                "DELETE FROM connections WHERE channel_id = ?1",
                [channel_id],
            )?;
            playlists::forget(db, channel_id)?;
            Ok(Some(link.youtube_id))
        })?;
        let Some(youtube_id) = found else {
            return Ok(Disconnected { revoked: true });
        };
        let key = token_key(&youtube_id);
        let refresh = self.vault.get(&key)?;
        self.vault.delete(&key)?;
        self.google.forget(&youtube_id);
        let revoked = refresh.is_none_or(|refresh| self.google.revoke(&refresh).is_ok());
        Ok(Disconnected { revoked })
    }
}

// Resposta do navegador -------------------------------------------------------------

/// Espera o navegador voltar com o código. `None` se a pessoa desistiu no aplicativo.
fn wait_for_code(
    listener: &TcpListener,
    pending: &Pending,
    waiting: impl Fn() -> bool,
) -> Result<Option<String>> {
    listener.set_nonblocking(true)?;
    let deadline = Instant::now() + LOGIN_LIMIT;
    while waiting() {
        if Instant::now() > deadline {
            return Err(AppError::Google(
                "O login demorou demais. Tente de novo.".into(),
            ));
        }
        let Ok((stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(80));
            continue;
        };
        match answer(stream, &pending.state) {
            Some(Answer::Code(code)) => return Ok(Some(code)),
            Some(Answer::Denied) => {
                return Err(AppError::Google(
                    "O acesso não foi autorizado. Nada foi conectado.".into(),
                ));
            }
            // Outro programa, um ícone da página ou um login antigo: continua esperando.
            None => {}
        }
    }
    Ok(None)
}

#[derive(Debug, PartialEq)]
enum Answer {
    Code(String),
    Denied,
}

fn answer(mut stream: TcpStream, state: &str) -> Option<Answer> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(3))).ok()?;
    stream
        .set_write_timeout(Some(Duration::from_secs(3)))
        .ok()?;
    let mut request = Vec::new();
    let mut part = [0u8; 2048];
    while !request.windows(4).any(|w| w == b"\r\n\r\n") && request.len() < 16 * 1024 {
        match stream.read(&mut part) {
            Ok(0) | Err(_) => break,
            Ok(read) => request.extend_from_slice(&part[..read]),
        }
    }
    let answer = parse(&String::from_utf8_lossy(&request), state);
    let (status, title, text) = match answer {
        Some(Answer::Code(_)) => (
            "200 OK",
            say("Tudo certo por aqui", "All set here"),
            say(
                "Volte ao NewzStudio para terminar. Você já pode fechar esta aba.",
                "Go back to NewzStudio to finish. You can close this tab now.",
            ),
        ),
        Some(Answer::Denied) => (
            "200 OK",
            say("Nada foi autorizado", "Nothing was authorized"),
            say(
                "Volte ao NewzStudio se quiser tentar de novo. Você já pode fechar esta aba.",
                "Go back to NewzStudio if you want to try again. You can close this tab now.",
            ),
        ),
        None => (
            "404 Not Found",
            say("Nada por aqui", "Nothing here"),
            say(
                "Esta página só serve para o login do NewzStudio.",
                "This page is only used to sign in to NewzStudio.",
            ),
        ),
    };
    let lang = say("pt-BR", "en");
    let page = format!(
        "<!doctype html><html lang=\"{lang}\"><meta charset=\"utf-8\"><title>NewzStudio</title>\
         <style>:root{{color-scheme:light dark}}body{{font:16px/1.5 'Segoe UI',system-ui,sans-serif;\
         display:grid;place-content:center;min-height:90vh;margin:0 24px}}h1{{font-size:26px;margin:0}}\
         p{{margin:8px 0;max-width:44ch}}</style><h1>{title}</h1><p>{text}</p></html>"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Cache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\
         Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n\
         Connection: close\r\n\r\n{page}",
        page.len()
    );
    let _ = stream.flush();
    answer
}

fn parse(request: &str, state: &str) -> Option<Answer> {
    let path = request.strip_prefix("GET /?")?.split(' ').next()?;
    let value = |name: &str| {
        path.split('&')
            .find_map(|pair| pair.strip_prefix(name)?.strip_prefix('='))
            .and_then(decode)
    };
    // Sem o código desta tentativa, a resposta não é do login que começou aqui.
    if value("state")? != state {
        return None;
    }
    match value("code") {
        Some(code) if !code.is_empty() => Some(Answer::Code(code)),
        _ => Some(Answer::Denied),
    }
}

fn decode(text: &str) -> Option<String> {
    let mut bytes = Vec::with_capacity(text.len());
    let mut rest = text.bytes();
    while let Some(byte) = rest.next() {
        bytes.push(match byte {
            b'+' => b' ',
            b'%' => {
                let pair = [rest.next()?, rest.next()?];
                u8::from_str_radix(std::str::from_utf8(&pair).ok()?, 16).ok()?
            }
            other => other,
        });
    }
    String::from_utf8(bytes).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::channels;
    use crate::db::memory;

    fn who(id: &str, title: &str) -> Identity {
        Identity {
            youtube_id: id.into(),
            title: title.into(),
            avatar: String::new(),
        }
    }

    #[test]
    fn the_browser_answer_is_only_accepted_with_the_right_code() {
        let get = |path: &str| parse(&format!("GET {path} HTTP/1.1\r\nHost: x\r\n\r\n"), "abc-1");
        assert_eq!(
            get("/?state=abc-1&code=4%2F0Ab"),
            Some(Answer::Code("4/0Ab".into()))
        );
        assert_eq!(
            get("/?error=access_denied&state=abc-1"),
            Some(Answer::Denied)
        );
        for bad in [
            "/",
            "/favicon.ico",
            "/?code=1",
            "/?state=outro&code=1",
            "/?state=%zz&code=1",
            "/?state=%",
        ] {
            assert_eq!(get(bad), None, "{bad}");
        }
        assert_eq!(parse("POST /?state=abc-1&code=1 HTTP/1.1", "abc-1"), None);
        assert_eq!(parse("", "abc-1"), None);
    }

    #[test]
    fn a_first_login_creates_the_channel() {
        let mut db = memory();
        db.execute("DELETE FROM channels", []).unwrap();
        let first = save(&mut db, None, &who("UC1", "Ciência em Casa"), "", false).unwrap();
        let channel = channels::list_channels(&db).unwrap().remove(0);
        assert_eq!(
            (channel.id, channel.name.as_str(), channel.code.as_str()),
            (first, "Ciência em Casa", "CEC")
        );
        channels::check(&channel).unwrap();
        // Entrar de novo no mesmo canal só renova.
        db.execute("UPDATE connections SET status = 'expirada'", [])
            .unwrap();
        assert_eq!(
            save(&mut db, None, &who("UC1", "Ciência em Casa"), "", false).unwrap(),
            first
        );
        assert_eq!(list(&db).unwrap()[0].status, "ok");
        assert_eq!(channels::list_channels(&db).unwrap().len(), 1);
        for (title, code) in [
            ("Só", "SÓ"),
            ("🎮🎮", "YT"),
            ("ßeta", "SSE"),
            ("A B C D", "ABC"),
        ] {
            assert_eq!(code_from(title), code, "{title}");
        }
    }

    #[test]
    fn a_check_updates_the_photo_only_when_there_is_a_new_one() {
        let mut db = memory();
        save(&mut db, None, &who("UC1", "Antes"), "foto 1", false).unwrap();
        let check = |title: &str, avatar: Option<&str>| {
            confirm(&db, &who("UC1", title), avatar).unwrap();
            let link = list(&db).unwrap().remove(0);
            (link.title, link.avatar)
        };
        assert_eq!(check("Depois", None), ("Depois".into(), "foto 1".into()));
        assert_eq!(
            check("Depois", Some("foto 2")),
            ("Depois".into(), "foto 2".into())
        );
    }

    #[test]
    fn a_login_never_lands_on_the_wrong_channel() {
        let mut db = memory();
        save(&mut db, Some(1), &who("UC1", "Um"), "", false).unwrap();
        let wrong = save(&mut db, Some(1), &who("UC2", "Dois"), "", false)
            .unwrap_err()
            .to_string();
        assert!(wrong.contains("Você escolheu “Dois”"), "{wrong}");
        let taken = save(&mut db, Some(2), &who("UC1", "Um"), "", false)
            .unwrap_err()
            .to_string();
        assert!(taken.contains("já está conectado"), "{taken}");
        assert!(save(&mut db, Some(99), &who("UC3", "Três"), "", false).is_err());
        assert_eq!(list(&db).unwrap().len(), 1);
    }
}
