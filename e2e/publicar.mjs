/** Conectar e enviar no aplicativo real, contra um Google falso neste computador. Nada chega ao YouTube. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { launch, tempDir } from "./app.mjs";
import { SECRETS, credential, fakeGoogle } from "./google.mjs";
import { eventually, fileDialog, reader, suite } from "./kit.mjs";

const google = await fakeGoogle();
const { world } = google;
const dir = tempDir();
const media = tempDir();
const query = reader(dir);
const one = (sql, ...params) => query(sql, ...params)[0];
const run = (sql, ...params) => {
  const db = new DatabaseSync(join(dir, "newzstudio.db"));
  db.prepare(sql).run(...params);
  db.close();
};
let app = await launch(dir, google.port);
let page = app.page;
const problems = [];
const { step, finish } = suite(() => page);

const samples = join(import.meta.dirname, "amostras");
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
/** Um vídeo que toca de verdade, com o tamanho pedido: o resto vai em uma parte que os programas ignoram. */
function film(name, megabytes = 0, sample = "deitado.mp4") {
  const path = join(media, name);
  if (!megabytes) copyFileSync(join(samples, sample), path);
  else {
    const extra = Buffer.alloc(megabytes * 1024 * 1024);
    for (let i = 8; i < extra.length; i += 4096) extra.writeUInt32LE((i * 2654435761) % 4294967296, i);
    extra.writeUInt32BE(extra.length, 0);
    extra.write("free", 4);
    writeFileSync(path, Buffer.concat([readFileSync(join(samples, sample)), extra]));
  }
  return path;
}

const go = (name) => page.locator(".sidebar").getByRole("button", { name }).click();
const button = (name) => page.getByRole("button", { name, exact: true });
const editor = () => page.locator(".editor");
const noDialogs = () => page.waitForFunction(() => document.querySelector("dialog[open]") === null);
const upload = (id) => one("SELECT * FROM uploads WHERE id = ?", id) ?? {};
const state = (id, wanted) => eventually(() => assert.equal(upload(id).state, wanted, `envio ${id}`));
const pick = async (path, title = "Escolher vídeo") => fileDialog(app.child.pid, title, path);
const pane = () => page.locator(".publish");

/** Escolhe o arquivo na tela Publicar e responde o que falta. */
async function prepare(path, name) {
  await go("Publicar");
  await button("Escolher vídeo").click();
  await pick(path);
  await editor().waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Título" }).inputValue(), name);
  await pane().getByRole("group", { name: /crianças/ }).getByRole("radio", { name: "Não", exact: true }).click();
  await page.getByText("Tudo pronto para enviar.").waitFor();
}
async function send(label = "Enviar como privado") {
  await button("Enviar").click();
  const dialog = page.getByRole("dialog", { name: "Enviar ao YouTube" });
  await dialog.getByText(world.title).waitFor();
  const before = query("SELECT * FROM uploads").length;
  await dialog.getByRole("button", { name: label }).click();
  await dialog.waitFor({ state: "detached" });
  await eventually(() => assert.equal(query("SELECT * FROM uploads").length, before + 1));
  return one("SELECT max(id) id FROM uploads").id;
}
async function closeEditor() {
  await editor().getByRole("button", { name: "Fechar" }).click();
  await noDialogs();
}
async function reopen(how) {
  problems.push(...app.problems);
  await app[how]();
  app = await launch(dir, google.port);
  page = app.page;
}

await step("sem credencial, ensina a criar uma e recusa o arquivo errado", async () => {
  await page.locator(".start").getByRole("button", { name: "Conectar canal" }).click();
  await page.getByRole("heading", { name: "Preparar o acesso ao YouTube" }).waitFor();
  const wrong = join(media, "web.json");
  writeFileSync(wrong, credential.replace("installed", "web"));
  await button("Escolher o arquivo").click();
  await pick(wrong, "Escolher a credencial do Google Cloud");
  await page.locator(".toast.error", { hasText: "App para computador" }).waitFor();
  const right = join(media, "client_secret.json");
  writeFileSync(right, credential);
  await button("Escolher o arquivo").click();
  await pick(right, "Escolher a credencial do Google Cloud");
  await page.getByRole("heading", { name: "Conectar ao YouTube" }).waitFor();
});

await step("login recusado explica e deixa tentar de novo", async () => {
  world.deny = true;
  await button("Abrir a página do Google").click();
  await page.getByText("O acesso não foi autorizado. Nada foi conectado.").waitFor();
  assert.equal(one("SELECT count(*) n FROM channels").n, 0);
  world.deny = false;
});

await step("conectar cria o canal com o nome que vem do YouTube e avisa se faltou uma permissão", async () => {
  world.untick = true;
  await button("Abrir a página do Google").click();
  await page.getByText("“Canal de teste” está conectado, mas faltou uma permissão.").waitFor();
  await noDialogs();
  assert.deepEqual(one("SELECT youtube_id, title, status FROM connections"), { youtube_id: "UC1", title: "Canal de teste", status: "ok" });
  assert.equal(one("SELECT name FROM channels").name, "Canal de teste");
  assert.equal(await page.locator(".start").count(), 0);
  assert.equal(await page.locator(".drop.tall").count(), 1);
});

await step("mostra a foto do canal no lugar da sigla", async () => {
  const photo = `data:image/jpeg;base64,${readFileSync(join(import.meta.dirname, "amostras/thumbnail.jpg")).toString("base64")}`;
  run("UPDATE connections SET avatar = ?", photo);
  await page.reload();
  await go("Canais");
  await page.waitForFunction(() => document.querySelector(".channel-list .badge.photo img")?.naturalWidth > 0);
  run("UPDATE connections SET avatar = ''");
  await page.reload();
  await go("Canais");
  await page.locator(".channel-list .badge", { hasText: "CDT" }).waitFor();
  await go("Publicar");
});

await step("escolhe o vídeo, mostra a prévia e pede só o que falta", async () => {
  const path = film("Minha viagem (final) ç🎮.mp4");
  await button("Escolher vídeo").click();
  await pick("");
  assert.equal(one("SELECT count(*) n FROM videos").n, 0, "cancelar não cria nada");
  await button("Escolher vídeo").click();
  await pick(path);
  await editor().waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Título" }).inputValue(), "Minha viagem (final) ç🎮");
  await pane().getByText(/^0:03, 7 KB$/).waitFor();
  const video = await pane().locator("video").evaluate((v) => ({ width: v.videoWidth, error: v.error?.message }));
  assert.deepEqual(video, { width: 320, error: undefined });
  await page.getByText("Falta responder se é para crianças.").waitFor();
  assert.equal(await button("Enviar").isDisabled(), true);
  // O caminho do arquivo não aparece em lugar nenhum da tela.
  assert.ok(!(await editor().innerText()).includes(basename(media)));
});

await step("thumbnail, descrição, tags e respostas ficam gravadas", async () => {
  const image = join(media, "capa.jpg");
  copyFileSync(join(samples, "thumbnail.jpg"), image);
  await pane().getByRole("button", { name: /Thumbnail/ }).click();
  await pick(image, "Escolher thumbnail");
  await page.waitForFunction(() => document.querySelector(".thumb img")?.naturalWidth === 640);
  await page.getByRole("textbox", { name: "Descrição" }).fill("Três dias de estrada.\nCom “aspas” & acentos.");
  await page.getByText("Mais opções").click();
  await page.getByRole("textbox", { name: "Tags" }).fill("viagem, estrada");
  await page.getByLabel("Categoria").selectOption({ label: "Viagens e eventos" });
  await pane().getByRole("group", { name: /crianças/ }).getByRole("radio", { name: "Não", exact: true }).click();
  await page.getByRole("checkbox", { name: /parece real/ }).check();
  await page.getByText("Tudo pronto para enviar.").waitFor();
  await eventually(() => {
    const row = one("SELECT * FROM drafts");
    assert.deepEqual([row.category, row.made_for_kids, row.synthetic, row.visibility], ["19", 0, 1, "private"]);
  });
});

await step("nada sai antes de confirmar", async () => {
  await button("Enviar").click();
  const dialog = page.getByRole("dialog", { name: "Enviar ao YouTube" });
  await dialog.getByText("Só você vê.").waitFor();
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual([one("SELECT count(*) n FROM uploads").n, world.sessions.length], [0, 0]);
});

await step("envia o arquivo inteiro, privado, com tudo o que foi preenchido", async () => {
  const id = await send();
  await state(id, "enviado");
  const [session] = world.sessions;
  assert.equal(session.sha256, sha256(join(media, "Minha viagem (final) ç🎮.mp4")));
  assert.deepEqual(session.metadata.status, {
    privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: true,
    ...("publishAt" in session.metadata.status && { publishAt: "não devia existir" }),
    ...Object.fromEntries(Object.entries(session.metadata.status).filter(([key]) => ["embeddable", "license", "publicStatsViewable"].includes(key))),
  });
  const { title, description, tags, categoryId } = session.metadata.snippet;
  assert.deepEqual([title, description, tags, categoryId],
    ["Minha viagem (final) ç🎮", "Três dias de estrada.\nCom “aspas” & acentos.", ["viagem", "estrada"], "19"]);
  await eventually(() => assert.deepEqual(world.thumbs, [{ id: "video1", sha256: sha256(join(media, "capa.jpg")) }]));
  world.videos[0].status.uploadStatus = "processed";
  await editor().getByText("No YouTube, privado").waitFor();
  assert.equal(one("SELECT stage FROM videos").stage, "enviado");
  // Depois de entregue, o que foi confirmado não muda aqui.
  assert.equal(await page.getByRole("textbox", { name: "Descrição" }).isDisabled(), true);
  assert.equal(await button("Enviar").count(), 0);
  await closeEditor();
  // Com vídeos na lista, a área de soltar encolhe para eles caberem na tela.
  assert.equal(await page.locator(".drop.tall").count(), 0);
});

await step("vídeo em pé e curto vira Short sozinho", async () => {
  await button("Escolher vídeo").click();
  await pick(film("curtinho.mp4", 0, "em-pe.mp4"));
  await pane().getByText(/^Short, 0:02/).waitFor();
  await eventually(() => assert.equal(one("SELECT format FROM videos WHERE title = 'curtinho'").format, "short"));
  await closeEditor();
  await page.locator(".waiting-row", { hasText: "curtinho" }).getByText("Falta responder se é para crianças").waitFor();
});

await step("as abas separam Shorts de vídeos longos", async () => {
  const short = page.locator(".waiting-row", { hasText: "curtinho" });
  const long = page.locator(".upload", { hasText: "Minha viagem" });
  await short.getByText("0:02").waitFor();
  await page.getByRole("radio", { name: "Shorts (1)" }).click();
  await long.waitFor({ state: "detached" });
  assert.equal(await short.count(), 1);
  await page.getByRole("radio", { name: "Vídeos longos (1)" }).click();
  await long.waitFor();
  assert.equal(await short.count(), 0);
  await page.getByRole("radio", { name: "Todos (2)" }).click();
  await short.waitFor();
});

let big;
await step("mostra o andamento, pausa e continua de onde parou", async () => {
  const path = film("grande.mp4", 48);
  big = sha256(path);
  await prepare(path, "grande");
  world.rate = 12_000_000;
  const id = await send();
  await closeEditor();
  await page.locator(".sidebar small", { hasText: /^[1-9]\d?%$/ }).waitFor();
  await page.locator(".upload-status", { hasText: / MB de 48(,\d)? MB/ }).waitFor();
  await button("Pausar envio").click();
  await state(id, "pausado");
  const session = world.sessions.at(-1);
  await page.waitForTimeout(400);
  const stopped = session.received;
  assert.ok(stopped > 0 && stopped < session.size, "parou no meio");
  await page.waitForTimeout(500);
  assert.equal(session.received, stopped, "continuou mandando depois de pausar");
  assert.equal(await page.locator(".sidebar small").count(), 0);
  await button("Continuar").click();
  await state(id, "enviando");
  await eventually(() => assert.ok(session.received > stopped));
});

await step("sem internet, espera e segue sozinho quando ela volta", async () => {
  world.cut();
  await page.locator(".upload-status", { hasText: "Sem conexão" }).waitFor();
  assert.equal(upload(2).state, "enviando");
  world.offline = false;
  await eventually(() => page.locator(".upload-status", { hasText: / MB de 48/ }).waitFor({ timeout: 50 }));
});

await step("avisa antes de fechar no meio de um envio e não perde o que já foi", async () => {
  const ask = () => spawnSync("taskkill", ["/PID", String(app.child.pid)], { stdio: "ignore" });
  ask();
  await page.locator(".toast", { hasText: /envi/ }).waitFor();
  assert.equal(app.child.exitCode, null);
  await reopen("kill");
  await page.locator(".upload-status", { hasText: "O aplicativo foi fechado antes do fim." }).waitFor();
  assert.equal(upload(2).state, "pausado", "reabrir não pode enviar nada sozinho");
  const before = world.sessions.at(-1).received;
  await page.waitForTimeout(500);
  assert.equal(world.sessions.at(-1).received, before);
  world.rate = 0;
  await button("Continuar").click();
  await state(2, "enviado");
  assert.equal(world.sessions.length, 2, "recomeçou do zero em vez de continuar");
  assert.equal(world.sessions[1].sha256, big, "o arquivo chegou diferente");
  assert.equal(world.videos.length, 2);
  world.videos[1].status.uploadStatus = "processed";
});

await step("cancela só depois de perguntar e avisa o YouTube", async () => {
  await prepare(film("desistir.mp4", 40), "desistir");
  world.rate = 8_000_000;
  const id = await send();
  await closeEditor();
  await page.locator(".sidebar small").waitFor();
  await button("Cancelar envio").click();
  await page.locator(".confirm").getByRole("button", { name: "Continuar enviando" }).click();
  await page.locator(".confirm").waitFor({ state: "detached" });
  assert.equal(upload(id).state, "enviando");
  await button("Cancelar envio").click();
  await page.locator(".confirm").getByRole("button", { name: "Cancelar envio" }).click();
  await state(id, "cancelado");
  await eventually(() => assert.equal(world.dropped, 1));
  assert.equal(world.videos.length, 2);
  world.rate = 0;
  // O vídeo volta para a lista, pronto para outra tentativa.
  await page.locator(".waiting-row", { hasText: "desistir" }).waitFor();
  await button("Tirar da lista").click();
  await eventually(() => assert.equal(upload(id).id, undefined));
});

await step("dois vídeos entram na fila, um de cada vez", async () => {
  world.rate = 20_000_000;
  await prepare(film("fila um.mp4", 24), "fila um");
  const first = await send();
  await closeEditor();
  await prepare(film("fila dois.mp4", 1), "fila dois");
  const second = await send("Enviar como privado");
  await editor().getByText("Esperando a vez").waitFor();
  assert.deepEqual([upload(first).state, upload(second).state], ["enviando", "fila"]);
  world.rate = 0;
  await state(second, "enviado");
  assert.equal(upload(first).state, "enviado");
  await closeEditor();
});

await step("agendado vai privado com a data e pede folga no horário", async () => {
  await prepare(film("agendado.mp4"), "agendado");
  await pane().getByRole("radio", { name: "Agendado", exact: true }).click();
  await page.getByText("Falta escolher o dia e o horário.").waitFor();
  await page.getByLabel("Dia", { exact: true }).fill("2031-03-08");
  await page.getByLabel("Horário", { exact: true }).fill("09:30");
  await page.getByText("Tudo pronto para enviar.").waitFor();
  const id = await send("Enviar e agendar");
  await state(id, "enviado");
  const { privacyStatus, publishAt } = world.videos.at(-1).status;
  assert.equal(privacyStatus, "private");
  assert.equal(new Date(publishAt).getTime(), new Date(2031, 2, 8, 9, 30).getTime());
  await editor().getByText(/^Publica 8 de mar/).waitFor();
  await closeEditor();
});

await step("público exige um aviso à parte", async () => {
  await prepare(film("aberto.mp4"), "aberto");
  await pane().getByRole("radio", { name: "Público", exact: true }).click();
  await button("Enviar").click();
  await page.getByText(/Qualquer pessoa vai poder ver/).waitFor();
  await page.getByRole("dialog", { name: "Enviar ao YouTube" }).getByRole("button", { name: "Voltar" }).click();
  const id = await send("Enviar e publicar");
  await state(id, "enviado");
  assert.equal(world.videos.at(-1).status.privacyStatus, "public");
  world.videos.at(-1).status.uploadStatus = "processed";
  await editor().getByText("Público no YouTube").waitFor();
  assert.equal(one("SELECT stage FROM videos WHERE title = 'aberto'").stage, "publicado");
  await closeEditor();
});

await step("arquivo que sumiu ou limite do dia viram um aviso claro", async () => {
  const path = film("sumido.mp4");
  await prepare(path, "sumido");
  renameSync(path, `${path}.bak`);
  await button("Enviar").click();
  await page.getByRole("dialog", { name: "Enviar ao YouTube" }).getByRole("button", { name: "Enviar como privado" }).click();
  await page.locator(".toast.error", { hasText: "sumido.mp4" }).waitFor();
  assert.equal(query("SELECT 1 FROM uploads u JOIN videos v ON v.id = u.video_id WHERE v.title = 'sumido'").length, 0);
  renameSync(`${path}.bak`, path);
  world.refuse = [403, "quotaExceeded"];
  await page.getByRole("dialog", { name: "Enviar ao YouTube" }).getByRole("button", { name: "Voltar" }).click();
  const id = await send();
  await state(id, "falhou");
  await editor().getByText(/O limite diário de envios/).waitFor();
  world.refuse = null;
  await editor().getByRole("button", { name: "Tentar de novo" }).click();
  await state(id, "enviado");
  await closeEditor();
});

async function reconnect() {
  await go("Canais");
  await page.getByRole("button", { name: "Conectar de novo Canal de teste" }).click();
  await button("Abrir a página do Google").click();
  await noDialogs();
  await eventually(() => assert.equal(one("SELECT status FROM connections").status, "ok"));
  await go("Publicar");
}

await step("acesso cancelado durante o uso: para, pede para conectar e continua", async () => {
  await prepare(film("depois.mp4"), "depois");
  world.granted.clear();
  const id = await send();
  await state(id, "falhou");
  await closeEditor();
  assert.equal(one("SELECT status FROM connections").status, "expirada");
  await reconnect();
  await button("Tentar de novo").click();
  await state(id, "enviado");
});

await step("acesso cancelado com o aplicativo fechado: percebe ao abrir", async () => {
  await prepare(film("amanhã.mp4"), "amanhã");
  await closeEditor();
  world.granted.clear();
  await reopen("close");
  await page.locator(".waiting-row", { hasText: "amanhã" }).getByText("Falta conectar o canal de novo").waitFor();
  await reconnect();
  await page.locator(".waiting-row", { hasText: "amanhã" }).getByText("Conferir e enviar").waitFor();
});

const video = (title) => one("SELECT v.*, d.* FROM videos v JOIN drafts d ON d.video_id = v.id WHERE v.title = ?", title);

await step("o padrão do canal vale para os vídeos novos e os que esperam", async () => {
  await page.locator(".intake").getByRole("button", { name: "Padrão do canal" }).click();
  const dialog = page.getByRole("dialog", { name: "Padrão do canal" });
  await dialog.getByLabel("Começo do título").fill("AULA |");
  await dialog.getByText("AULA | Nome do vídeo").waitFor();
  await dialog.getByLabel("Descrição").fill("Inscreva-se!");
  await dialog.getByRole("button", { name: "Horário", exact: true }).click();
  await dialog.getByLabel("Horário 1", { exact: true }).fill("09:30");
  await dialog.getByRole("group", { name: /crianças/ }).getByRole("radio", { name: "Não", exact: true }).click();
  await dialog.getByRole("radio", { name: "Short", exact: true }).click();
  await dialog.getByLabel("Fim do título").fill("#shorts");
  await dialog.getByRole("button", { name: "Salvar padrão" }).click();
  await noDialogs();
  await page.locator(".waiting-row", { hasText: "AULA | amanhã" }).waitFor();
  await page.locator(".waiting-row", { hasText: "curtinho #shorts" }).waitFor();
  assert.equal(video("AULA | amanhã").description, "Inscreva-se!");
  // O que já foi enviado não muda.
  assert.equal(one("SELECT count(*) n FROM videos WHERE title LIKE '%Minha viagem%' AND title NOT LIKE 'AULA%'").n, 1);
  await button("Escolher vídeo").click();
  await pick(film("novo.mp4"));
  await page.getByText("Tudo pronto para enviar.").waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Título" }).inputValue(), "AULA | novo");
  assert.equal(await page.getByRole("textbox", { name: "Descrição" }).inputValue(), "Inscreva-se!");
});

await step("trocar para Short troca o padrão e avisa que o arquivo está deitado", async () => {
  const title = page.getByRole("textbox", { name: "Título" });
  await page.getByRole("textbox", { name: "Descrição" }).fill("Escrita à mão");
  await editor().getByRole("radio", { name: "Short", exact: true }).click();
  await eventually(async () => assert.equal(await title.inputValue(), "novo #shorts"));
  await editor().getByText(/Este arquivo está deitado/).waitFor();
  await editor().getByRole("radio", { name: "Vídeo longo", exact: true }).click();
  await eventually(async () => assert.equal(await title.inputValue(), "AULA | novo"));
  await eventually(() => assert.equal(video("AULA | novo").description, "Escrita à mão"));
  assert.equal(await page.getByRole("textbox", { name: "Descrição" }).inputValue(), "Escrita à mão");
});

await step("um clique agenda no horário de costume, sem repetir o de outro vídeo", async () => {
  const slots = pane().locator(".slot");
  assert.equal(await slots.count(), 4);
  const first = await slots.first().innerText();
  assert.match(first, / 09:30$/);
  await slots.first().click();
  await pane().locator('.slot[aria-pressed="true"]').waitFor();
  await eventually(() => assert.equal(video("AULA | novo").visibility, "scheduled"));
  assert.equal(new Date(video("AULA | novo").scheduled_at_utc).getHours(), 9);
  await closeEditor();
  await page.locator(".waiting-row", { hasText: "AULA | amanhã" }).click();
  assert.notEqual(await slots.first().innerText(), first);
  await closeEditor();
});

await step("playlists: dá para permitir depois, e o vídeo entra nelas", async () => {
  await page.locator(".waiting-row", { hasText: "AULA | amanhã" }).click();
  const lists = pane().getByRole("group", { name: "Playlists" });
  await lists.getByRole("button", { name: "Permitir playlists" }).click();
  world.untick = false;
  await button("Abrir a página do Google").click();
  await lists.getByRole("checkbox", { name: "Aulas" }).check();
  await lists.getByRole("checkbox", { name: "Viagens" }).check();
  world.refusePlaylist = [403, "playlistItemsNotAccessible"];
  await button("Enviar").click();
  await page.getByRole("dialog", { name: "Enviar ao YouTube" }).getByText("Aulas, Viagens").waitFor();
  await page.getByRole("dialog", { name: "Enviar ao YouTube" }).getByRole("button", { name: "Voltar" }).click();
  const id = await send();
  await state(id, "enviado");
  await editor().getByText(/mas não entrou em “Aulas”/).waitFor();
  world.refusePlaylist = null;
  await editor().getByRole("button", { name: "Repetir playlists" }).click();
  await eventually(() => assert.equal(upload(id).playlists, "ok"));
  assert.deepEqual(world.placed, [["PLaulas", upload(id).remote_id], ["PLviagens", upload(id).remote_id]]);
  await editor().getByText(/mas não entrou em/).waitFor({ state: "detached" });
});

await step("explica a tela final e os cards depois do envio", async () => {
  await editor().getByRole("button", { name: "Como colocar" }).click();
  const dialog = page.getByRole("dialog", { name: "Tela final e cards" });
  await dialog.getByText(/menos de 25 segundos/).waitFor();
  await dialog.getByRole("button", { name: "Abrir no YouTube Studio" }).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await closeEditor();
});

await step("excluir vai para a lixeira, desfaz, recupera e só apaga de vez perguntando", async () => {
  const row = page.locator(".waiting-row", { hasText: "AULA | novo" });
  const gone = () => one("SELECT deleted_at d FROM videos WHERE title = 'AULA | novo'");
  const remove = async () => {
    await button("Excluir AULA | novo").click();
    await row.waitFor({ state: "detached" });
    await eventually(() => assert.ok(gone().d));
  };
  await remove();
  await button("Desfazer").click();
  await row.waitFor();
  assert.equal(gone().d, null);
  await remove();
  await button("Lixeira").click();
  await button("Recuperar AULA | novo").click();
  await page.getByText("A lixeira está vazia").waitFor();
  await page.keyboard.press("Escape");
  await noDialogs();
  await row.click();
  // Volta inteiro: texto, arquivo e agendamento.
  await page.getByText("Tudo pronto para enviar.").waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Descrição" }).inputValue(), "Escrita à mão");
  await button("Excluir").click();
  await noDialogs();
  await button("Lixeira").click();
  await button("Apagar AULA | novo de vez").click();
  await page.locator(".confirm").getByRole("button", { name: "Apagar de vez" }).click();
  await page.getByText("A lixeira está vazia").waitFor();
  assert.equal(gone(), undefined);
  assert.ok(existsSync(join(media, "novo.mp4")), "o arquivo da pessoa não pode ser apagado");
  await page.keyboard.press("Escape");
  await noDialogs();
});

/** Entradas deste teste no cofre do Windows. */
const vault = () =>
  spawnSync("cmdkey", ["/list"], { encoding: "latin1" }).stdout.split(/\r?\n/).filter((line) => line.includes(basename(dir)));

await step("autorizações ficam só no cofre do Windows", async () => {
  assert.ok(vault().length >= 2, "o cofre devia ter a credencial e a autorização");
  const found = [];
  const look = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) look(path);
      else {
        let data;
        try {
          data = readFileSync(path).toString("latin1");
        } catch {
          continue; // O WebView2 mantém alguns arquivos trancados.
        }
        found.push(...SECRETS.filter((s) => data.includes(s) || data.includes([...s].join("\0"))).map((s) => `${s} em ${entry.name}`));
      }
    }
  };
  look(dir);
  assert.deepEqual(found, []);
});

await step("exportação não leva conexões, envios nem caminhos", async () => {
  await go("Configurações");
  await button("Exportar").click();
  const file = join(media, "tudo.json");
  await pick(file, "Exportar dados");
  await eventually(() => assert.ok(existsSync(file)));
  await page.locator(".toast", { hasText: "Exportado" }).waitFor();
  const text = readFileSync(file, "utf8");
  const tables = Object.keys(JSON.parse(text).tables);
  assert.deepEqual(tables.filter((t) => ["files", "connections", "uploads", "playlists"].includes(t)), []);
  for (const secret of [...SECRETS, basename(media), "UC1"]) assert.ok(!text.includes(secret), secret);
});

await step("desconectar apaga a autorização daqui e avisa o Google", async () => {
  await go("Canais");
  await page.locator(".channel-list button", { hasText: "Canal de teste" }).click();
  await page.getByText("Conectado ao YouTube").waitFor();
  await button("Desconectar").click();
  await page.locator(".confirm").getByRole("button", { name: "Desconectar" }).click();
  await eventually(() => assert.equal(one("SELECT count(*) n FROM connections").n, 0));
  await eventually(() => assert.equal(world.revoked, 1));
  await page.getByText("Este canal ainda não está ligado ao YouTube.").waitFor();
  await page.getByRole("button", { name: "Fechar" }).last().click();
  await noDialogs();
  await button("Conectar canal").click();
  await page.getByText("Usar outra credencial").click();
  await button("Apagar credencial").click();
  await page.locator(".confirm").getByRole("button", { name: "Apagar" }).click();
  await page.getByRole("heading", { name: "Preparar o acesso ao YouTube" }).waitFor();
  assert.deepEqual(vault(), []);
  await button("Agora não").click();
  await noDialogs();
});

await step("nada de estranho no que foi pedido ao Google nem no console", async () => {
  assert.deepEqual(world.problems, []);
  assert.deepEqual([...problems, ...app.problems], []);
});

await app.close();
google.close();
// Uma falha no meio do caminho não pode deixar restos no cofre de quem roda o teste.
spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(import.meta.dirname, "limpar-cofre.ps1"), "-Folder", basename(dir)], { stdio: "inherit" });
finish();
