//! Um Google de mentira neste computador, para testar o envio sem tocar no YouTube.

use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

/// O que dá errado em um pedaço do envio.
#[derive(Debug, Clone, Copy)]
pub enum Fault {
    /// Lê esta quantidade e derruba a conexão.
    Drop(usize),
    /// Lê tudo e responde com este erro, sem guardar nada do pedaço.
    Status(u16, &'static str),
    /// Recebe tudo, cria o vídeo e cai antes de responder.
    LoseAnswer,
    /// Guarda só esta quantidade, mesmo recebendo tudo.
    KeepOnly(usize),
}

#[derive(Default)]
pub struct Session {
    pub size: usize,
    pub metadata: Value,
    pub received: Vec<u8>,
    pub video: Option<String>,
    busy: bool,
    gone: bool,
}

pub struct World {
    pub youtube_id: &'static str,
    pub title: &'static str,
    /// Autorizações permanentes aceitas.
    pub granted: Vec<String>,
    /// Pedidos seguintes com a autorização curta que respondem 401.
    pub unauthorized: u32,
    pub deny_login: bool,
    pub scope: String,
    pub faults: VecDeque<Fault>,
    /// Resposta fixa ao abrir uma sessão.
    pub refuse: Option<(u16, &'static str)>,
    pub refuse_thumb: Option<(u16, &'static str)>,
    pub slow: bool,
    pub offline: bool,
    pub sessions: Vec<Session>,
    /// Vídeos no canal, como a API os devolve.
    pub videos: Vec<Value>,
    pub thumbs: Vec<(String, Vec<u8>)>,
    pub playlists: Vec<(&'static str, &'static str)>,
    /// O que foi colocado em cada playlist: (playlist, vídeo).
    pub listed: Vec<(String, String)>,
    /// O que dá errado ao colocar em playlists. Sem código, coloca e cai antes de responder.
    pub refuse_list: VecDeque<(u16, &'static str)>,
    pub dropped: usize,
    pub revoked: usize,
    pub chunked: bool,
}

impl World {
    pub fn forget_sessions(&mut self) {
        self.sessions
            .iter_mut()
            .for_each(|session| session.gone = true);
    }
}

pub struct Fake {
    pub port: u16,
    world: Arc<Mutex<World>>,
}

struct Request {
    method: String,
    path: String,
    query: HashMap<String, String>,
    headers: HashMap<String, String>,
}

struct Reply {
    status: u16,
    headers: Vec<(&'static str, String)>,
    body: Value,
}

fn reply(status: u16, body: Value) -> Option<Reply> {
    Some(Reply {
        status,
        headers: Vec::new(),
        body,
    })
}

fn failure(status: u16, reason: &str) -> Option<Reply> {
    reply(status, json!({"error": {"errors": [{"reason": reason}]}}))
}

fn lock(world: &Mutex<World>) -> MutexGuard<'_, World> {
    world
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

impl Fake {
    pub fn start() -> Self {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let world = Arc::new(Mutex::new(World {
            youtube_id: "UC1",
            title: "Canal de teste",
            granted: vec!["renova-UC1".into()],
            unauthorized: 0,
            deny_login: false,
            scope: crate::google::SCOPES.join(" "),
            faults: VecDeque::new(),
            refuse: None,
            refuse_thumb: None,
            slow: false,
            offline: false,
            sessions: Vec::new(),
            videos: Vec::new(),
            thumbs: Vec::new(),
            playlists: vec![("PLa", "Aulas"), ("PLb", "Curtos")],
            listed: Vec::new(),
            refuse_list: VecDeque::new(),
            dropped: 0,
            revoked: 0,
            chunked: false,
        }));
        let shared = Arc::clone(&world);
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let world = Arc::clone(&shared);
                std::thread::spawn(move || serve(stream, &world, port));
            }
        });
        Self { port, world }
    }

    pub fn world(&self) -> MutexGuard<'_, World> {
        lock(&self.world)
    }
}

/// Uma conexão atende um pedido só.
fn serve(stream: TcpStream, world: &Mutex<World>, port: u16) {
    if lock(world).offline {
        return;
    }
    let mut writer = stream.try_clone().unwrap();
    let mut reader = BufReader::new(stream);
    let Some(request) = read_head(&mut reader) else {
        return;
    };
    let Some(reply) = answer(&request, &mut reader, world, port) else {
        return;
    };
    let body = reply.body.to_string();
    let mut head = format!("HTTP/1.1 {} Resposta\r\n", reply.status);
    for (name, value) in &reply.headers {
        head += &format!("{name}: {value}\r\n");
    }
    head += &format!(
        "content-length: {}\r\nconnection: close\r\n\r\n",
        body.len()
    );
    let _ = writer.write_all((head + &body).as_bytes());
}

fn read_head(reader: &mut BufReader<TcpStream>) -> Option<Request> {
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut words = line.split_whitespace();
    let (method, target) = (words.next()?.to_owned(), words.next()?);
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let (path, query) = (path.to_owned(), pairs(query));
    let mut headers = HashMap::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        let Some((name, value)) = line.trim_end().split_once(':') else {
            break;
        };
        headers.insert(name.to_lowercase(), value.trim().to_owned());
    }
    Some(Request {
        method,
        path,
        query,
        headers,
    })
}

fn pairs(text: &str) -> HashMap<String, String> {
    let decode = |text: &str| {
        let mut bytes = Vec::new();
        let mut rest = text.bytes();
        while let Some(byte) = rest.next() {
            bytes.push(if byte == b'%' {
                let pair = [rest.next().unwrap(), rest.next().unwrap()];
                u8::from_str_radix(std::str::from_utf8(&pair).unwrap(), 16).unwrap()
            } else {
                byte
            });
        }
        String::from_utf8(bytes).unwrap()
    };
    text.split('&')
        .filter_map(|pair| pair.split_once('='))
        .map(|(key, value)| (key.to_owned(), decode(value)))
        .collect()
}

fn answer(
    request: &Request,
    reader: &mut impl Read,
    world: &Mutex<World>,
    port: u16,
) -> Option<Reply> {
    if request.headers.contains_key("transfer-encoding") {
        lock(world).chunked = true;
    }
    if request.method == "PUT" {
        return receive(request, reader, world);
    }
    let length = request
        .headers
        .get("content-length")
        .map_or(0, |n| n.parse().unwrap());
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;

    let mut world = lock(world);
    let get = |key: &str| request.query.get(key).cloned().unwrap_or_default();
    match request.path.as_str() {
        "/auth" => {
            assert_eq!(get("code_challenge_method"), "S256");
            assert_eq!(get("access_type"), "offline");
            let result = if world.deny_login {
                "error=access_denied"
            } else {
                "code=4%2Fcodigo"
            };
            let mut found = reply(302, Value::Null)?;
            let location = format!("{}/?state={}&{result}", get("redirect_uri"), get("state"));
            found.headers.push(("location", location));
            return Some(found);
        }
        "/token" => {
            let fields = pairs(std::str::from_utf8(&body).ok()?);
            let refresh = if fields["grant_type"] == "authorization_code" {
                assert_eq!(fields["code"], "4/codigo");
                assert!(fields["code_verifier"].len() >= 43);
                let refresh = format!("renova-{}", world.youtube_id);
                if !world.granted.contains(&refresh) {
                    world.granted.push(refresh.clone());
                }
                refresh
            } else {
                fields["refresh_token"].clone()
            };
            if !world.granted.contains(&refresh) {
                return reply(400, json!({"error": "invalid_grant"}));
            }
            return reply(
                200,
                json!({"access_token": "curta", "expires_in": 3600, "refresh_token": refresh, "scope": world.scope}),
            );
        }
        "/revoke" => {
            let fields = pairs(std::str::from_utf8(&body).ok()?);
            world.granted.retain(|token| *token != fields["token"]);
            world.revoked += 1;
            return reply(200, json!({}));
        }
        _ => {}
    }

    assert_eq!(request.headers["authorization"], "Bearer curta");
    if world.unauthorized > 0 {
        world.unauthorized -= 1;
        return failure(401, "authError");
    }
    match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/youtube/v3/channels") => reply(
            200,
            json!({"items": [{
                "id": world.youtube_id,
                "snippet": {"title": world.title},
                "contentDetails": {"relatedPlaylists": {"uploads": "UU1"}},
            }]}),
        ),
        ("GET", "/youtube/v3/playlists") => {
            assert_eq!(get("mine"), "true");
            // Uma por página, para a segunda também ser pedida.
            let page: usize = get("pageToken").parse().unwrap_or(0);
            let items: Vec<Value> = world
                .playlists
                .get(page)
                .map(|(id, title)| json!({"id": id, "snippet": {"title": title}}))
                .into_iter()
                .collect();
            let mut body = json!({"items": items});
            if page + 1 < world.playlists.len() {
                body["nextPageToken"] = (page + 1).to_string().into();
            }
            reply(200, body)
        }
        ("GET", "/youtube/v3/playlistItems") if !get("videoId").is_empty() => {
            let wanted = (get("playlistId"), get("videoId"));
            if !world.playlists.iter().any(|(id, _)| *id == wanted.0) {
                return failure(404, "playlistNotFound");
            }
            let found = world.listed.iter().filter(|item| **item == wanted);
            let items: Vec<Value> = found.map(|_| json!({"id": "item"})).collect();
            reply(200, json!({"items": items}))
        }
        ("POST", "/youtube/v3/playlistItems") => {
            assert_eq!(get("part"), "snippet");
            let item: Value = serde_json::from_slice(&body).unwrap();
            let resource = &item["snippet"]["resourceId"];
            assert_eq!(resource["kind"], "youtube#video");
            let text = |value: &Value| value.as_str().unwrap().to_owned();
            let pair = (
                text(&item["snippet"]["playlistId"]),
                text(&resource["videoId"]),
            );
            match world.refuse_list.pop_front() {
                Some((0, _)) => {
                    world.listed.push(pair);
                    None
                }
                Some((status, reason)) => failure(status, reason),
                None => {
                    world.listed.push(pair);
                    reply(200, json!({}))
                }
            }
        }
        ("GET", "/youtube/v3/playlistItems") => {
            assert_eq!(get("playlistId"), "UU1");
            let items: Vec<Value> = world
                .videos
                .iter()
                .map(|v| {
                    json!({"snippet": {
                        "title": v["snippet"]["title"],
                        "publishedAt": v["snippet"]["publishedAt"],
                        "resourceId": {"videoId": v["id"]},
                    }})
                })
                .collect();
            reply(200, json!({"items": items}))
        }
        ("GET", "/youtube/v3/videos") => {
            let id = get("id");
            let items: Vec<&Value> = world.videos.iter().filter(|v| v["id"] == *id).collect();
            reply(200, json!({"items": items}))
        }
        ("POST", "/upload/youtube/v3/videos") => {
            assert_eq!(get("uploadType"), "resumable");
            assert_eq!(get("part"), "snippet,status");
            if let Some((status, reason)) = world.refuse {
                return failure(status, reason);
            }
            world.sessions.push(Session {
                size: request.headers["x-upload-content-length"].parse().unwrap(),
                metadata: serde_json::from_slice(&body).unwrap(),
                ..Session::default()
            });
            let mut opened = reply(200, Value::Null)?;
            let number = world.sessions.len() - 1;
            opened.headers.push((
                "location",
                format!("http://127.0.0.1:{port}/sessao/{number}"),
            ));
            Some(opened)
        }
        ("POST", "/upload/youtube/v3/thumbnails/set") => {
            if let Some((status, reason)) = world.refuse_thumb {
                return failure(status, reason);
            }
            world.thumbs.push((get("videoId"), body));
            reply(200, json!({}))
        }
        ("DELETE", path) if path.starts_with("/sessao/") => {
            world.dropped += 1;
            reply(499, Value::Null)
        }
        (method, path) => panic!("pedido inesperado: {method} {path}"),
    }
}

fn status_of(world: &World, number: usize) -> Option<Reply> {
    let session = &world.sessions[number];
    if let Some(id) = &session.video {
        let video = world.videos.iter().find(|v| v["id"] == **id);
        return reply(200, video.cloned().unwrap_or_else(|| json!({"id": id})));
    }
    let mut partial = reply(308, Value::Null)?;
    if !session.received.is_empty() {
        partial
            .headers
            .push(("range", format!("bytes=0-{}", session.received.len() - 1)));
    }
    Some(partial)
}

fn receive(request: &Request, reader: &mut impl Read, world: &Mutex<World>) -> Option<Reply> {
    let number: usize = request.path.strip_prefix("/sessao/")?.parse().unwrap();
    // Um pedaço interrompido ainda pode estar terminando de ser lido.
    for _ in 0..500 {
        if !lock(world).sessions[number].busy {
            break;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    let (from, length, fault, slow) = {
        let mut world = lock(world);
        if world.sessions[number].gone {
            return failure(404, "notFound");
        }
        let size = world.sessions[number].size;
        let range = request.headers["content-range"]
            .strip_prefix("bytes ")
            .unwrap();
        let (span, total) = range.split_once('/').unwrap();
        assert_eq!(total, size.to_string());
        if span == "*" {
            return status_of(&world, number);
        }
        let (from, to) = span.split_once('-').unwrap();
        let (from, to): (usize, usize) = (from.parse().unwrap(), to.parse().unwrap());
        assert_eq!(to, size - 1);
        assert_eq!(
            from,
            world.sessions[number].received.len(),
            "não continuou de onde parou"
        );
        assert_eq!(request.headers["content-length"], (size - from).to_string());
        world.sessions[number].busy = true;
        (from, size - from, world.faults.pop_front(), world.slow)
    };
    let limit = match fault {
        Some(Fault::Drop(limit)) => limit.min(length),
        _ => length,
    };
    let mut received = Vec::new();
    let mut part = vec![0; 64 * 1024];
    while received.len() < limit {
        let want = part.len().min(limit - received.len());
        match reader.read(&mut part[..want]) {
            Ok(0) | Err(_) => break,
            Ok(read) => received.extend_from_slice(&part[..read]),
        }
        if slow {
            std::thread::sleep(Duration::from_millis(1));
        }
    }
    let complete = received.len() == length;
    let mut world = lock(world);
    world.sessions[number].busy = false;
    match fault {
        Some(Fault::Status(status, reason)) if complete => return failure(status, reason),
        Some(Fault::KeepOnly(limit)) => {
            received.truncate(limit);
            world.sessions[number].received.extend(received);
            return status_of(&world, number);
        }
        _ => {}
    }
    world.sessions[number].received.extend(received);
    if !complete {
        return None;
    }
    assert_eq!(world.sessions[number].received.len(), from + length);
    let id = format!("video{}", world.videos.len() + 1);
    let mut video = world.sessions[number].metadata.clone();
    video["id"] = json!(id);
    video["snippet"]["channelId"] = json!(world.youtube_id);
    video["snippet"]["publishedAt"] = json!(chrono::Utc::now().to_rfc3339());
    video["status"]["uploadStatus"] = json!("uploaded");
    world.videos.push(video);
    world.sessions[number].video = Some(id);
    match fault {
        Some(Fault::LoseAnswer) => None,
        _ => status_of(&world, number),
    }
}
