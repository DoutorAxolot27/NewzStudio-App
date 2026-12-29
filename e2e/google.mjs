/**
 * Um Google de mentira neste computador: login, canal, envio em partes, thumbnail, playlists e situação dos vídeos.
 * Confere o que o aplicativo manda e anota em `problems` tudo o que o Google de verdade recusaria.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const BASIC = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];
const MANAGE = "https://www.googleapis.com/auth/youtube.force-ssl";

/** O arquivo que a pessoa baixa do Google Cloud. */
export const credential = JSON.stringify({
  installed: { client_id: "123-teste.apps.googleusercontent.com", client_secret: "segredo-de-teste", project_id: "teste" },
});
/** Nada disto pode aparecer nos arquivos do aplicativo. */
export const SECRETS = ["segredo-de-teste", "renova-", "acesso-", "/sessao/"];

export async function fakeGoogle() {
  const world = {
    youtubeId: "UC1", title: "Canal de teste", titles: {}, granted: new Set(), deny: false, offline: false,
    /** A pessoa desmarca a permissão de gerenciar o canal na página do Google. */
    untick: false,
    /** Bytes por segundo que aceita receber; 0 não limita. */
    rate: 0,
    refuse: null, refuseThumb: null, refusePlaylist: null,
    playlists: [{ id: "PLaulas", title: "Aulas" }, { id: "PLviagens", title: "Viagens" }],
    /** Vídeos postos em playlists, na ordem em que chegaram. */
    placed: [],
    /** O que foi pedido no último login e o que cada autorização vale. */
    asked: "", scopes: {},
    sessions: [], videos: [], thumbs: [], revoked: 0, dropped: 0, problems: [],
    /** Derruba o que estiver no ar, como um cabo puxado. */
    cut() {
      world.offline = true;
      server.closeAllConnections();
    },
  };
  const check = (ok, text) => ok || world.problems.push(text);

  const server = createServer((request, response) => {
    if (world.offline) return request.socket.destroy();
    answer(request, response).catch((error) => {
      if (!request.destroyed) world.problems.push(error.stack);
      response.destroy();
    });
  });
  server.requestTimeout = 0;
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();

  const send = (response, status, body, headers = {}) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    response.writeHead(status, { "content-length": Buffer.byteLength(text), connection: "close", ...headers }).end(text);
  };
  const fail = (response, [status, reason]) => send(response, status, { error: { errors: [{ reason }] } });
  const status = (response, session) => {
    if (session.video) return send(response, 200, session.video);
    send(response, 308, undefined, session.received ? { range: `bytes=0-${session.received - 1}` } : {});
  };

  async function receive(request, response, session) {
    if (session.gone) return fail(response, [404, "notFound"]);
    const [span, total] = request.headers["content-range"].replace("bytes ", "").split("/");
    check(Number(total) === session.size, "o tamanho mudou no meio do envio");
    if (span === "*") return status(response, session);
    const [from, to] = span.split("-").map(Number);
    if (from !== session.received) {
      check(false, `continuou em ${from}, mas o servidor tinha ${session.received}`);
      return fail(response, [400, "badRequest"]);
    }
    check(to === session.size - 1 && Number(request.headers["content-length"]) === session.size - from, "faixa errada");
    try {
      for await (const part of request) {
        session.received += part.length;
        session.hash.update(part);
        if (world.rate) await new Promise((done) => setTimeout(done, (part.length / world.rate) * 1000));
      }
    } catch {
      return; // A conexão caiu ou o aplicativo pausou: o que chegou fica guardado.
    }
    if (session.received < session.size) return;
    session.video = {
      ...session.metadata,
      id: `video${world.videos.length + 1}`,
      snippet: { ...session.metadata.snippet, channelId: session.youtubeId, publishedAt: new Date().toISOString() },
      status: { ...session.metadata.status, uploadStatus: "uploaded" },
    };
    session.sha256 = session.hash.digest("hex");
    world.videos.push(session.video);
    status(response, session);
  }

  async function answer(request, response) {
    const url = new URL(request.url, "http://127.0.0.1");
    const get = (key) => url.searchParams.get(key);
    const session = world.sessions[url.pathname.match(/^\/sessao\/(\d+)$/)?.[1]];
    check(!request.headers["transfer-encoding"], "envio sem tamanho declarado");
    if (request.method === "PUT") return receive(request, response, session);

    const parts = [];
    for await (const part of request) parts.push(part);
    const body = Buffer.concat(parts);

    if (url.pathname === "/auth") {
      check(get("code_challenge_method") === "S256" && get("access_type") === "offline", "login sem proteção");
      check(get("redirect_uri").startsWith("http://127.0.0.1:"), "o retorno do login não é deste computador");
      world.challenge = get("code_challenge");
      world.asked = get("scope");
      check(world.asked === [...BASIC, MANAGE].join(" "), "permissões diferentes das três combinadas");
      const result = world.deny ? "error=access_denied" : "code=codigo";
      return send(response, 302, undefined, { location: `${get("redirect_uri")}/?state=${get("state")}&${result}` });
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(body.toString());
      let refresh = form.get("refresh_token");
      if (form.get("grant_type") === "authorization_code") {
        const proof = createHash("sha256").update(form.get("code_verifier")).digest("base64url");
        check(proof === world.challenge, "a prova do login não confere");
        refresh = `renova-${world.youtubeId}`;
        world.granted.add(refresh);
        world.titles[world.youtubeId] = world.title;
        world.scopes[refresh] = world.untick ? BASIC.join(" ") : world.asked;
      }
      if (!world.granted.has(refresh)) return send(response, 400, { error: "invalid_grant" });
      const access = refresh.replace("renova", "acesso");
      return send(response, 200, { access_token: access, expires_in: 3600, refresh_token: refresh, scope: world.scopes[refresh] });
    }
    if (url.pathname === "/revoke") {
      world.granted.delete(new URLSearchParams(body.toString()).get("token"));
      world.revoked++;
      return send(response, 200, {});
    }

    const access = request.headers.authorization?.replace("Bearer ", "") ?? "";
    if (!world.granted.has(access.replace("acesso", "renova"))) return fail(response, [401, "authError"]);
    const youtubeId = access.replace("acesso-", "");
    const manages = world.scopes[access.replace("acesso", "renova")].includes(MANAGE);
    const own = world.videos.filter((v) => v.snippet.channelId === youtubeId);
    switch (`${request.method} ${url.pathname.replace(/\d+$/, "")}`) {
      case "GET /youtube/v3/channels":
        return send(response, 200, {
          items: [{ id: youtubeId, snippet: { title: world.titles[youtubeId] }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }],
        });
      case "GET /youtube/v3/playlists":
        return send(response, 200, { items: world.playlists.map(({ id, title }) => ({ id, snippet: { title } })) });
      case "POST /youtube/v3/playlistItems": {
        check(manages, "mexeu em playlist sem permissão");
        if (world.refusePlaylist) return fail(response, world.refusePlaylist);
        const { playlistId, resourceId } = JSON.parse(body.toString()).snippet;
        check(own.some((v) => v.id === resourceId.videoId), "playlist recebeu um vídeo que não existe");
        world.placed.push([playlistId, resourceId.videoId]);
        return send(response, 200, {});
      }
      case "GET /youtube/v3/playlistItems":
        if (get("videoId")) {
          const there = world.placed.filter(([list, video]) => list === get("playlistId") && video === get("videoId"));
          return send(response, 200, { items: there.map(() => ({ id: "item" })) });
        }
        return send(response, 200, {
          items: own.map((v) => ({
            snippet: { title: v.snippet.title, publishedAt: v.snippet.publishedAt, resourceId: { videoId: v.id } },
          })),
        });
      case "GET /youtube/v3/videos":
        return send(response, 200, { items: own.filter((v) => v.id === get("id")) });
      case "POST /upload/youtube/v3/videos": {
        if (world.refuse) return fail(response, world.refuse);
        const metadata = JSON.parse(body.toString());
        check(["private", "unlisted", "public"].includes(metadata.status?.privacyStatus), "envio sem dizer quem pode ver");
        check(!metadata.status?.publishAt || metadata.status.privacyStatus === "private", "agendado sem ser privado");
        check(typeof metadata.status?.selfDeclaredMadeForKids === "boolean", "não disse se é para crianças");
        const size = Number(request.headers["x-upload-content-length"]);
        world.sessions.push({ youtubeId, size, metadata, received: 0, hash: createHash("sha256") });
        return send(response, 200, undefined, { location: `http://127.0.0.1:${port}/sessao/${world.sessions.length - 1}` });
      }
      case "POST /upload/youtube/v3/thumbnails/set":
        if (world.refuseThumb) return fail(response, world.refuseThumb);
        world.thumbs.push({ id: get("videoId"), sha256: createHash("sha256").update(body).digest("hex") });
        return send(response, 200, {});
      case "DELETE /sessao/":
        world.dropped++;
        session.gone = true;
        return send(response, 499);
      default:
        check(false, `pedido inesperado: ${request.method} ${url.pathname}`);
        return send(response, 404, {});
    }
  }
  return { port, world, close: () => (server.closeAllConnections(), server.close()) };
}
