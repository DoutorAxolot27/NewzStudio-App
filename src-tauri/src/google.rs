//! Conversa com o Google: login, identidade do canal e envio. Aqui não há banco nem tela.
//!
//! Regras oficiais conferidas em 22/12/2026:
//! - login: <https://developers.google.com/identity/protocols/oauth2/native-app>
//! - envio: <https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol>

use crate::playlists::Chosen;
use base64::prelude::{Engine, BASE64_STANDARD, BASE64_URL_SAFE_NO_PAD};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::Read;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};
use ureq::http::Response;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
use ureq::{Agent, Body, SendBody};

/// Enviar vídeos e thumbnails, e ler qual é o canal e como o vídeo ficou. Nada além disso.
pub const SCOPES: [&str; 2] = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
];
/// Pedida só a quem quer usar playlists. O Google não tem uma permissão menor para isso.
pub const PLAYLISTS: &str = "https://www.googleapis.com/auth/youtube.force-ssl";
/// O YouTube devolve até 50 por página.
const PLAYLIST_PAGES: usize = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// Sem resposta: internet fora ou conexão interrompida.
    Offline,
    /// O Google pediu para esperar ou está com problema.
    Busy,
    /// A autorização do canal não vale mais.
    Expired,
    /// Não adianta repetir sem mudar alguma coisa.
    Refused,
    /// A sessão de envio não existe mais.
    Gone,
}

/// Erro já explicado para quem usa. Nunca inclui endereço, token ou resposta crua.
#[derive(Debug, Clone, PartialEq)]
pub struct Failure {
    pub kind: Kind,
    pub message: String,
    pub wait: Option<Duration>,
}

impl Failure {
    pub fn new(kind: Kind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            wait: None,
        }
    }

    pub fn refused(message: impl Into<String>) -> Self {
        Self::new(Kind::Refused, message)
    }

    fn unexpected() -> Self {
        Self::new(
            Kind::Busy,
            "O YouTube respondeu algo que não dá para entender.",
        )
    }
}

type Result<T> = std::result::Result<T, Failure>;

/// Credencial de um projeto do Google Cloud, do tipo "App para computador".
#[derive(Debug, Clone, PartialEq, Deserialize, serde::Serialize)]
pub struct Client {
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
}

impl Client {
    /// Lê o arquivo que o Google Cloud oferece para baixar.
    pub fn from_file(text: &str) -> std::result::Result<Self, &'static str> {
        #[derive(Deserialize)]
        struct File {
            installed: Option<Client>,
            web: Option<Value>,
        }
        let file: File = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|_| "Este não é o arquivo de credencial do Google Cloud.")?;
        if file.web.is_some() {
            return Err(
                "Esta credencial é do tipo “Aplicativo da Web”. Crie outra do tipo “App para computador”.",
            );
        }
        let client = file
            .installed
            .ok_or("Este não é o arquivo de credencial do Google Cloud.")?;
        if !client.client_id.ends_with(".apps.googleusercontent.com") {
            return Err("O identificador desta credencial não é do Google.");
        }
        Ok(client)
    }

    /// Credencial embutida ao compilar, para quem instala não precisar criar a própria.
    pub fn built_in() -> Option<Self> {
        let client_id = option_env!("NEWZSTUDIO_GOOGLE_CLIENT_ID").filter(|id| !id.is_empty())?;
        Some(Self {
            client_id: client_id.into(),
            client_secret: option_env!("NEWZSTUDIO_GOOGLE_CLIENT_SECRET")
                .unwrap_or_default()
                .into(),
        })
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Identity {
    pub youtube_id: String,
    pub title: String,
    pub avatar: String,
}

/// O que a pessoa autorizou na página do Google.
pub struct Grant {
    /// Autorização permanente, que vai para o cofre.
    pub refresh: String,
    /// Autorização de uma hora.
    pub access: String,
    /// Também deixou mexer em playlists.
    pub playlists: bool,
}

/// Como um vídeo está no YouTube.
#[derive(Debug, Clone, PartialEq)]
pub struct Remote {
    pub id: String,
    pub channel_id: String,
    pub privacy: String,
    /// `uploaded`, `processed`, `failed`, `rejected` ou `deleted`.
    pub status: String,
    pub reason: String,
}

pub enum Progress {
    Done(Remote),
    /// Quantos bytes já estão lá.
    Partial(u64),
}

pub struct Pending {
    pub url: String,
    pub state: String,
    verifier: String,
    redirect: String,
}

pub struct Google {
    agent: Agent,
    urls: Urls,
    access: Mutex<HashMap<String, (String, Instant)>>,
}

struct Urls {
    auth: String,
    token: String,
    revoke: String,
    api: String,
    upload: String,
    /// Só nos testes: um servidor falso neste computador.
    local: bool,
}

impl Urls {
    fn real() -> Self {
        Self {
            auth: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            token: "https://oauth2.googleapis.com/token".into(),
            revoke: "https://oauth2.googleapis.com/revoke".into(),
            api: "https://www.googleapis.com/youtube/v3".into(),
            upload: "https://www.googleapis.com/upload/youtube/v3".into(),
            local: false,
        }
    }

    fn local(port: u16) -> Self {
        let base = format!("http://127.0.0.1:{port}");
        Self {
            auth: format!("{base}/auth"),
            token: format!("{base}/token"),
            revoke: format!("{base}/revoke"),
            api: format!("{base}/youtube/v3"),
            upload: format!("{base}/upload/youtube/v3"),
            local: true,
        }
    }
}

fn percent(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                char::from(b).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn form(pairs: &[(&str, &str)]) -> String {
    pairs
        .iter()
        .map(|(key, value)| format!("{key}={}", percent(value)))
        .collect::<Vec<_>>()
        .join("&")
}

fn random() -> Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes)
        .map_err(|_| Failure::refused("O sistema não gerou um código seguro para o login."))?;
    Ok(BASE64_URL_SAFE_NO_PAD.encode(bytes))
}

fn offline<E>(_: E) -> Failure {
    Failure::new(Kind::Offline, "Sem conexão com o YouTube.")
}

fn text(response: &mut Response<Body>) -> String {
    response
        .body_mut()
        .with_config()
        .limit(4 * 1024 * 1024)
        .read_to_string()
        .unwrap_or_default()
}

/// Traduz a recusa do Google em algo que a pessoa consiga resolver.
fn explain(response: &mut Response<Body>) -> Failure {
    let status = response.status().as_u16();
    let wait = response
        .headers()
        .get("retry-after")
        .and_then(|value| value.to_str().ok()?.parse().ok())
        .map(|seconds: u64| Duration::from_secs(seconds.min(600)));
    let body: Value = serde_json::from_str(&text(response)).unwrap_or_default();
    let reason = body["error"]["errors"][0]["reason"]
        .as_str()
        .or(body["error"]["details"][0]["reason"].as_str())
        .unwrap_or_default();
    Failure {
        wait,
        ..explain_reason(status, reason)
    }
}

fn explain_reason(status: u16, reason: &str) -> Failure {
    let refused = Failure::refused;
    match (status, reason) {
        (_, "quotaExceeded" | "dailyLimitExceeded") => refused(
            "O limite diário de envios do aplicativo acabou. Ele volta de madrugada, à meia-noite da Califórnia.",
        ),
        (_, "uploadLimitExceeded") => refused(
            "O YouTube não aceita mais envios deste canal por hoje. Tente de novo amanhã.",
        ),
        (_, "youtubeSignupRequired") => refused("Esta conta do Google ainda não tem um canal no YouTube."),
        (_, "accessNotConfigured" | "SERVICE_DISABLED") => refused(
            "A YouTube Data API v3 está desativada no seu projeto do Google Cloud. Ative e tente de novo em alguns minutos.",
        ),
        (_, "insufficientPermissions" | "ACCESS_TOKEN_SCOPE_INSUFFICIENT") => Failure::new(
            Kind::Expired,
            "Faltou uma permissão. Conecte o canal de novo e deixe todas marcadas.",
        ),
        (_, "invalidTitle") => refused("O YouTube recusou o título."),
        (_, "invalidDescription") => refused("O YouTube recusou a descrição."),
        (_, "invalidTags") => refused("O YouTube recusou as tags."),
        (_, "invalidCategoryId") => refused("O YouTube não aceita esta categoria."),
        (_, "invalidPublishAt") => refused("O YouTube recusou o horário marcado."),
        (_, "forbiddenPrivacySetting") => refused("O YouTube não deixa este canal usar essa visibilidade."),
        (_, "playlistNotFound") => refused("A playlist não existe mais."),
        (_, "playlistContainsMaximumNumberOfVideos") => refused("A playlist está cheia."),
        (_, "playlistItemsNotAccessible") => refused("O YouTube não deixou mexer nesta playlist."),
        (_, "playlistOperationUnsupported") => refused("Esta playlist não aceita vídeos de aplicativos."),
        (_, "invalidImage") => refused("O YouTube recusou a imagem da thumbnail."),
        (_, "uploadTooLarge") | (413, _) => refused("O arquivo passa do tamanho que o YouTube aceita."),
        // 409: duas mudanças ao mesmo tempo. Quem repete pergunta antes se a primeira valeu.
        (_, "rateLimitExceeded" | "userRateLimitExceeded" | "uploadRateLimitExceeded") | (409 | 429, _) => {
            Failure::new(Kind::Busy, "O YouTube pediu para esperar um pouco.")
        }
        (401, _) => Failure::new(Kind::Expired, "A autorização deste canal venceu. Conecte de novo."),
        (404 | 410, _) => Failure::new(Kind::Gone, "O YouTube não encontrou o que foi pedido."),
        (403, "forbidden") => refused(
            "O YouTube não deixou este canal fazer isso. Confira no YouTube Studio se há alguma restrição.",
        ),
        (500.., _) | (408, _) => Failure::new(Kind::Busy, "O YouTube está com problemas no momento."),
        (_, reason) => {
            // O motivo é um código do Google; ainda assim, só passa o que parece um código.
            let code: String = reason.chars().filter(char::is_ascii_alphanumeric).take(40).collect();
            refused(&format!("O YouTube recusou o pedido ({status} {code}).").replace(" )", ")"))
        }
    }
}

fn check(mut response: Response<Body>) -> Result<Value> {
    if !response.status().is_success() {
        return Err(explain(&mut response));
    }
    serde_json::from_str(&text(&mut response)).map_err(|_| Failure::unexpected())
}

fn string(value: &Value) -> String {
    value.as_str().unwrap_or_default().to_owned()
}

fn remote(video: &Value) -> Option<Remote> {
    Some(Remote {
        id: video["id"].as_str().filter(|id| !id.is_empty())?.to_owned(),
        channel_id: string(&video["snippet"]["channelId"]),
        privacy: string(&video["status"]["privacyStatus"]),
        status: string(&video["status"]["uploadStatus"]),
        reason: video["status"]["rejectionReason"]
            .as_str()
            .or(video["status"]["failureReason"].as_str())
            .unwrap_or_default()
            .to_owned(),
    })
}

/// Lê a resposta de um pedaço ou de uma consulta à sessão.
fn progress(mut response: Response<Body>) -> Result<Progress> {
    match response.status().as_u16() {
        200 | 201 => serde_json::from_str::<Value>(&text(&mut response))
            .ok()
            .as_ref()
            .and_then(remote)
            .map(Progress::Done)
            .ok_or_else(Failure::unexpected),
        308 => {
            // "bytes=0-999999" quer dizer que um milhão de bytes já chegou. Sem isso, nenhum chegou.
            let last = response
                .headers()
                .get("range")
                .and_then(|value| value.to_str().ok()?.rsplit('-').next()?.parse::<u64>().ok());
            Ok(Progress::Partial(last.map_or(0, |last| last + 1)))
        }
        _ => Err(explain(&mut response)),
    }
}

impl Google {
    pub fn new(local_port: Option<u16>) -> Self {
        let tls = TlsConfig::builder()
            .provider(TlsProvider::NativeTls)
            .root_certs(RootCerts::PlatformVerifier)
            .build();
        let agent = Agent::config_builder()
            .tls_config(tls)
            .https_only(local_port.is_none())
            .http_status_as_error(false)
            // O 308 do envio não é um redirecionamento, e nenhum outro é esperado.
            .max_redirects(0)
            .timeout_connect(Some(Duration::from_secs(20)))
            .timeout_per_write(Some(Duration::from_secs(60)))
            .timeout_per_read(Some(Duration::from_secs(120)))
            .user_agent("NewzStudio")
            .build()
            .new_agent();
        Self {
            agent,
            urls: local_port.map_or_else(Urls::real, Urls::local),
            access: Mutex::default(),
        }
    }

    pub fn is_local(&self) -> bool {
        self.urls.local
    }

    /// No lugar do navegador, quando o Google é o servidor falso dos testes: abre a página e
    /// segue para onde ela mandar.
    pub fn follow(&self, url: &str) {
        let agent = self.agent.clone();
        let url = url.to_owned();
        std::thread::spawn(move || {
            let next = agent.get(url).call().ok().and_then(|response| {
                Some(
                    response
                        .headers()
                        .get("location")?
                        .to_str()
                        .ok()?
                        .to_owned(),
                )
            });
            if let Some(next) = next {
                let _ = agent.get(next).call();
            }
        });
    }

    // Login ------------------------------------------------------------------

    pub fn begin(&self, client: &Client, port: u16, playlists: bool) -> Result<Pending> {
        let verifier = random()?;
        let state = random()?;
        let redirect = format!("http://127.0.0.1:{port}");
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let mut scopes = SCOPES.to_vec();
        if playlists {
            scopes.push(PLAYLISTS);
        }
        let query = form(&[
            ("client_id", &client.client_id),
            ("redirect_uri", &redirect),
            ("response_type", "code"),
            ("scope", &scopes.join(" ")),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
            ("state", &state),
            ("access_type", "offline"),
            // Sempre mostra a escolha de conta: é o que permite ligar vários canais.
            ("prompt", "consent select_account"),
        ]);
        Ok(Pending {
            url: format!("{}?{query}", self.urls.auth),
            state,
            verifier,
            redirect,
        })
    }

    /// Troca o código do navegador pela autorização permanente e pela de uma hora.
    pub fn finish(&self, client: &Client, pending: &Pending, code: &str) -> Result<Grant> {
        let body = self.token(&[
            ("client_id", &client.client_id),
            ("client_secret", &client.client_secret),
            ("code", code),
            ("code_verifier", &pending.verifier),
            ("grant_type", "authorization_code"),
            ("redirect_uri", &pending.redirect),
        ])?;
        let scope = string(&body["scope"]);
        let granted = |wanted: &str| scope.split(' ').any(|given| given == wanted);
        if !SCOPES.iter().all(|wanted| granted(wanted)) {
            return Err(Failure::refused(
                "Faltou uma permissão. Tente de novo e deixe todas marcadas na página do Google.",
            ));
        }
        match (
            body["refresh_token"].as_str(),
            body["access_token"].as_str(),
        ) {
            (Some(refresh), Some(access)) => Ok(Grant {
                refresh: refresh.into(),
                access: access.into(),
                playlists: granted(PLAYLISTS),
            }),
            _ => Err(Failure::unexpected()),
        }
    }

    fn token(&self, fields: &[(&str, &str)]) -> Result<Value> {
        let mut response = self
            .agent
            .post(&self.urls.token)
            .header("content-type", "application/x-www-form-urlencoded")
            .send(form(fields))
            .map_err(offline)?;
        let status = response.status().as_u16();
        let body: Value = serde_json::from_str(&text(&mut response)).unwrap_or_default();
        match (status, body["error"].as_str().unwrap_or_default()) {
            (200, _) => Ok(body),
            (_, "invalid_grant") => Err(Failure::new(
                Kind::Expired,
                "A autorização deste canal venceu. Conecte de novo.",
            )),
            (_, "invalid_client" | "unauthorized_client" | "deleted_client") => Err(Failure::new(
                Kind::Expired,
                "O Google não aceita mais a credencial do aplicativo. Confira em Configurações.",
            )),
            (500.. | 429, _) => Err(Failure::new(
                Kind::Busy,
                "O login do Google está com problemas no momento.",
            )),
            _ => Err(Failure::refused(
                "O Google recusou o login. Tente conectar de novo.",
            )),
        }
    }

    /// Autorização de curta duração, renovada antes de vencer. Só existe na memória.
    pub fn access(&self, client: &Client, youtube_id: &str, refresh: &str) -> Result<String> {
        if let Some((token, until)) = self.tokens().get(youtube_id) {
            if *until > Instant::now() {
                return Ok(token.clone());
            }
        }
        let body = self.token(&[
            ("client_id", &client.client_id),
            ("client_secret", &client.client_secret),
            ("refresh_token", refresh),
            ("grant_type", "refresh_token"),
        ])?;
        let token = body["access_token"]
            .as_str()
            .ok_or_else(Failure::unexpected)?;
        let seconds = body["expires_in"]
            .as_u64()
            .unwrap_or(3600)
            .saturating_sub(300);
        self.tokens().insert(
            youtube_id.into(),
            (token.into(), Instant::now() + Duration::from_secs(seconds)),
        );
        Ok(token.into())
    }

    /// Esquece a autorização curta: o próximo pedido busca outra.
    pub fn forget(&self, youtube_id: &str) {
        self.tokens().remove(youtube_id);
    }

    fn tokens(&self) -> std::sync::MutexGuard<'_, HashMap<String, (String, Instant)>> {
        self.access.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Avisa o Google que o aplicativo não pode mais usar esta autorização.
    pub fn revoke(&self, refresh: &str) -> Result<()> {
        let response = self
            .agent
            .post(&self.urls.revoke)
            .header("content-type", "application/x-www-form-urlencoded")
            .send(form(&[("token", refresh)]))
            .map_err(offline)?;
        // 400: já não valia mais.
        match response.status().as_u16() {
            200 | 400 => Ok(()),
            _ => Err(Failure::new(Kind::Busy, "O Google não confirmou.")),
        }
    }

    // Consultas ---------------------------------------------------------------

    fn get(&self, access: &str, path: &str, query: &[(&str, &str)]) -> Result<Value> {
        let url = format!("{}/{path}?{}", self.urls.api, form(query));
        let response = self
            .agent
            .get(url)
            .header("authorization", format!("Bearer {access}"))
            .call()
            .map_err(offline)?;
        check(response)
    }

    /// Pergunta ao YouTube de qual canal é esta autorização.
    pub fn identity(&self, access: &str) -> Result<Identity> {
        let body = self.get(access, "channels", &[("part", "snippet"), ("mine", "true")])?;
        let channel = &body["items"][0];
        let youtube_id = channel["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or_else(|| Failure::refused("Esta conta do Google não tem um canal no YouTube."))?;
        Ok(Identity {
            youtube_id: youtube_id.into(),
            title: string(&channel["snippet"]["title"]),
            avatar: string(&channel["snippet"]["thumbnails"]["default"]["url"]),
        })
    }

    /// Baixa a foto do canal e a transforma em texto, para a tela não acessar a internet.
    pub fn picture(&self, url: &str) -> Option<String> {
        let host = url.strip_prefix("https://")?.split('/').next()?;
        if !(host.ends_with(".ggpht.com") || host.ends_with(".googleusercontent.com")) {
            return None;
        }
        let mut response = self.agent.get(url).call().ok()?;
        let kind = response
            .headers()
            .get("content-type")?
            .to_str()
            .ok()?
            .to_owned();
        if !response.status().is_success()
            || !["image/jpeg", "image/png", "image/webp"].contains(&&*kind)
        {
            return None;
        }
        let bytes = response
            .body_mut()
            .with_config()
            .limit(200_000)
            .read_to_vec()
            .ok()?;
        Some(format!(
            "data:{kind};base64,{}",
            BASE64_STANDARD.encode(bytes)
        ))
    }

    /// Como o vídeo está agora; `None` se ele não existe mais.
    pub fn video(&self, access: &str, id: &str) -> Result<Option<Remote>> {
        let body = self.get(access, "videos", &[("part", "status,snippet"), ("id", id)])?;
        Ok(remote(&body["items"][0]))
    }

    /// Procura entre os últimos envios do canal um com este título, a partir de `since` (UTC).
    pub fn recent(&self, access: &str, title: &str, since: &str) -> Result<Option<Remote>> {
        let body = self.get(
            access,
            "channels",
            &[("part", "contentDetails"), ("mine", "true")],
        )?;
        let list = string(&body["items"][0]["contentDetails"]["relatedPlaylists"]["uploads"]);
        if list.is_empty() {
            return Ok(None);
        }
        let query = [
            ("part", "snippet"),
            ("maxResults", "25"),
            ("playlistId", &*list),
        ];
        let body = match self.get(access, "playlistItems", &query) {
            // Um canal que nunca recebeu vídeo ainda não tem essa lista.
            Err(failure) if failure.kind == Kind::Gone => return Ok(None),
            other => other?,
        };
        let found = body["items"].as_array().into_iter().flatten().find(|item| {
            let snippet = &item["snippet"];
            // As duas datas estão em UTC no formato ISO, então comparam como texto.
            snippet["title"] == title
                && snippet["publishedAt"]
                    .as_str()
                    .is_some_and(|at| at >= since)
        });
        match found.and_then(|item| item["snippet"]["resourceId"]["videoId"].as_str()) {
            Some(id) => self.video(access, id),
            None => Ok(None),
        }
    }

    // Playlists ---------------------------------------------------------------

    /// As playlists do canal, na ordem do YouTube.
    pub fn playlists(&self, access: &str) -> Result<Vec<Chosen>> {
        let mut found = Vec::new();
        let mut page = String::new();
        for _ in 0..PLAYLIST_PAGES {
            let mut query = vec![("part", "snippet"), ("mine", "true"), ("maxResults", "50")];
            if !page.is_empty() {
                query.push(("pageToken", &page));
            }
            let body = match self.get(access, "playlists", &query) {
                // Um canal novo, sem nada, ainda não existe para esta consulta.
                Err(failure) if failure.kind == Kind::Gone => break,
                other => other?,
            };
            for item in body["items"].as_array().into_iter().flatten() {
                let id = string(&item["id"]);
                if crate::validate::playlists(std::slice::from_ref(&id)).is_ok() {
                    let title = string(&item["snippet"]["title"]);
                    found.push(Chosen { id, title });
                }
            }
            page = string(&body["nextPageToken"]);
            if page.is_empty() {
                break;
            }
        }
        Ok(found)
    }

    /// Põe o vídeo no fim da playlist, se ele ainda não estiver lá. Dá para repetir sem duplicar.
    pub fn add_to_playlist(&self, access: &str, playlist: &str, video: &str) -> Result<()> {
        let query = [("part", "id"), ("playlistId", playlist), ("videoId", video)];
        let there = self.get(access, "playlistItems", &query)?;
        if there["items"]
            .as_array()
            .is_some_and(|items| !items.is_empty())
        {
            return Ok(());
        }
        let response = self
            .agent
            .post(format!("{}/playlistItems?part=snippet", self.urls.api))
            .header("authorization", format!("Bearer {access}"))
            .send_json(json!({"snippet": {
                "playlistId": playlist,
                "resourceId": {"kind": "youtube#video", "videoId": video},
            }}))
            .map_err(offline)?;
        check(response).map(|_| ())
    }

    // Envio -------------------------------------------------------------------

    /// Abre a sessão de envio e devolve o endereço dela, que é secreto.
    pub fn open_session(
        &self,
        access: &str,
        video: &Value,
        mime: &str,
        size: u64,
    ) -> Result<String> {
        let mut response = self
            .agent
            .post(format!(
                "{}/videos?uploadType=resumable&part=snippet,status",
                self.urls.upload
            ))
            .header("authorization", format!("Bearer {access}"))
            .header("x-upload-content-length", size.to_string())
            .header("x-upload-content-type", mime)
            .send_json(video)
            .map_err(offline)?;
        if !response.status().is_success() {
            return Err(explain(&mut response));
        }
        let session = response
            .headers()
            .get("location")
            .and_then(|value| value.to_str().ok())
            .ok_or_else(Failure::unexpected)?;
        // O arquivo só vai para o próprio Google.
        let expected = self.urls.upload.trim_end_matches("/upload/youtube/v3");
        let trusted = session.starts_with(&format!("{expected}/"))
            || session
                .strip_prefix("https://")
                .and_then(|rest| rest.split('/').next())
                .is_some_and(|host| host.ends_with(".googleapis.com") && !host.contains('@'));
        if !trusted {
            return Err(Failure::refused(
                "O YouTube indicou um endereço de envio desconhecido.",
            ));
        }
        Ok(session.to_owned())
    }

    /// Quanto do arquivo já chegou.
    pub fn ask_session(&self, access: &str, session: &str, size: u64) -> Result<Progress> {
        let response = self
            .agent
            .put(session)
            .header("authorization", format!("Bearer {access}"))
            .header("content-range", format!("bytes */{size}"))
            .send(&[][..])
            .map_err(offline)?;
        progress(response)
    }

    /// Manda o arquivo de `from` até o fim, em um pedido só, como o YouTube recomenda.
    pub fn send(
        &self,
        access: &str,
        session: &str,
        mime: &str,
        (from, size): (u64, u64),
        mut file: impl Read,
    ) -> Result<Progress> {
        let response = self
            .agent
            .put(session)
            .header("authorization", format!("Bearer {access}"))
            .header("content-type", mime)
            .header("content-length", (size - from).to_string())
            .header("content-range", format!("bytes {from}-{}/{size}", size - 1))
            .send(SendBody::from_reader(&mut file))
            .map_err(offline)?;
        progress(response)
    }

    /// Desiste da sessão, para o YouTube descartar o que já recebeu.
    pub fn drop_session(&self, access: &str, session: &str) {
        let _ = self
            .agent
            .delete(session)
            .header("authorization", format!("Bearer {access}"))
            .call();
    }

    pub fn thumbnail(&self, access: &str, video_id: &str, mime: &str, image: &[u8]) -> Result<()> {
        let url = format!(
            "{}/thumbnails/set?{}",
            self.urls.upload,
            form(&[("videoId", video_id)])
        );
        let response = self
            .agent
            .post(url)
            .header("authorization", format!("Bearer {access}"))
            .header("content-type", mime)
            .send(image)
            .map_err(offline)?;
        check(response).map(|_| ())
    }
}

/// Corpo do pedido de envio. A privacidade vai sempre: sem ela, o YouTube publica como público.
pub struct Metadata<'a> {
    pub title: &'a str,
    pub description: &'a str,
    pub tags: &'a [String],
    pub category: &'a str,
    pub language: &'a str,
    pub visibility: &'a str,
    pub publish_at: Option<&'a str>,
    pub made_for_kids: bool,
    pub synthetic: bool,
}

impl Metadata<'_> {
    pub fn body(&self) -> Value {
        // Agendado é um vídeo privado com data para virar público.
        let privacy = match self.visibility {
            "public" => "public",
            "unlisted" => "unlisted",
            _ => "private",
        };
        let mut status = json!({
            "privacyStatus": privacy,
            "selfDeclaredMadeForKids": self.made_for_kids,
            "containsSyntheticMedia": self.synthetic,
        });
        if let ("scheduled", Some(at)) = (self.visibility, self.publish_at) {
            status["publishAt"] = at.into();
        }
        json!({
            "snippet": {
                "title": self.title,
                "description": self.description,
                "tags": self.tags,
                "categoryId": self.category,
                "defaultLanguage": self.language,
                "defaultAudioLanguage": self.language,
            },
            "status": status,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn privacy_is_always_explicit() {
        let mut data = Metadata {
            title: "Um",
            description: "",
            tags: &[],
            category: "22",
            language: "pt-BR",
            visibility: "private",
            publish_at: None,
            made_for_kids: false,
            synthetic: false,
        };
        for (visibility, privacy) in [
            ("private", "private"),
            ("unlisted", "unlisted"),
            ("public", "public"),
            ("scheduled", "private"),
            ("qualquer coisa", "private"),
        ] {
            data.visibility = visibility;
            data.publish_at = Some("2030-01-01T00:00:00Z");
            let body = data.body();
            assert_eq!(body["status"]["privacyStatus"], privacy);
            assert_eq!(
                body["status"]["publishAt"].is_string(),
                visibility == "scheduled"
            );
            assert_eq!(body["status"]["selfDeclaredMadeForKids"], false);
        }
    }

    #[test]
    fn login_address_follows_the_rules() {
        let google = Google::new(None);
        let client = Client {
            client_id: "a b".into(),
            client_secret: "segredo".into(),
        };
        let pending = google.begin(&client, 5123, false).unwrap();
        assert!(pending
            .url
            .starts_with("https://accounts.google.com/o/oauth2/v2/auth?client_id=a%20b&"));
        for part in [
            "redirect_uri=http%3A%2F%2F127.0.0.1%3A5123&",
            "code_challenge_method=S256",
            "youtube.upload%20https%3A%2F%2F",
            "access_type=offline",
        ] {
            assert!(pending.url.contains(part), "{part}");
        }
        // O segredo e o código de conferência nunca passam pelo navegador.
        assert!(!pending.url.contains("segredo") && !pending.url.contains(&pending.verifier));
        assert!((43..=128).contains(&pending.verifier.len()));
        // A permissão maior só é pedida a quem quer playlists.
        assert!(!pending.url.contains("force-ssl"));
        let other = google.begin(&client, 5123, true).unwrap();
        assert!(other.url.contains("youtube.force-ssl&"));
        assert_ne!(pending.state, other.state);
    }

    #[test]
    fn credential_file_is_checked() {
        let file = |kind: &str, id: &str| {
            format!(r#"{{"{kind}":{{"client_id":"{id}","client_secret":"x","auth_uri":"y"}}}}"#)
        };
        let good = Client::from_file(&file("installed", "1-a.apps.googleusercontent.com")).unwrap();
        assert_eq!(good.client_secret, "x");
        let web = Client::from_file(&file("web", "1-a.apps.googleusercontent.com"));
        assert!(web.unwrap_err().contains("App para computador"));
        assert!(Client::from_file(&file("installed", "1-a.example.com")).is_err());
        assert!(Client::from_file("{}").is_err());
        assert!(Client::from_file("não é json").is_err());
    }

    #[test]
    fn refusals_are_explained_without_raw_text() {
        assert_eq!(explain_reason(401, "authError").kind, Kind::Expired);
        assert_eq!(explain_reason(503, "backendError").kind, Kind::Busy);
        assert_eq!(explain_reason(403, "rateLimitExceeded").kind, Kind::Busy);
        assert_eq!(explain_reason(403, "quotaExceeded").kind, Kind::Refused);
        assert_eq!(explain_reason(404, "").kind, Kind::Gone);
        assert_eq!(explain_reason(404, "playlistNotFound").kind, Kind::Refused);
        assert_eq!(explain_reason(409, "aborted").kind, Kind::Busy);
        let odd = explain_reason(400, "novo<script>");
        assert_eq!(odd.message, "O YouTube recusou o pedido (400 novoscript).");
        assert_eq!(
            explain_reason(418, "").message,
            "O YouTube recusou o pedido (418)."
        );
    }

    #[test]
    fn pictures_only_come_from_google() {
        let google = Google::new(None);
        for url in [
            "http://yt3.ggpht.com/a",
            "https://exemplo.com/a.ggpht.com",
            "https://ggpht.com.exemplo.com/a",
            "file:///c:/a",
        ] {
            assert_eq!(google.picture(url), None);
        }
    }
}
