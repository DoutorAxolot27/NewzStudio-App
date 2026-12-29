/** Cópias, exportação, importação, busca e ordem dos canais, no aplicativo real. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, tempDir } from "./app.mjs";
import { DatabaseSync } from "node:sqlite";
import { drag, eventually, fileDialog, reader, seed, suite } from "./kit.mjs";

const dir = tempDir();
const query = reader(dir);
let app = await launch(dir);
let page = app.page;
const { step, finish } = suite(() => page);
const problems = [];
async function reopen(where = dir) {
  problems.push(...app.problems);
  await app.close();
  app = await launch(where);
  page = app.page;
}

const TABLES = ["google_profiles", "channels", "projects", "videos", "drafts", "tasks", "templates", "presets", "settings"];
/** Tudo o que está gravado, para comparar dois momentos ou dois aplicativos. */
const dump = (read) => Object.fromEntries(TABLES.map((table) => [table, read(`SELECT * FROM ${table} ORDER BY 1`)]));
const copies = (where = dir) => {
  const folder = join(where, "copias");
  return existsSync(folder) ? readdirSync(folder) : [];
};

const go = (name) => page.locator(".sidebar").getByRole("button", { name }).click();
const button = (name) => page.getByRole("button", { name, exact: true });
const noDialogs = () => page.waitForFunction(() => document.querySelector("dialog[open]") === null);
const toast = (text, timeout) => page.locator(".toast", { hasText: text }).waitFor({ timeout });
const fits = () =>
  page.evaluate(() =>
    [document.documentElement, document.querySelector(".stage")].every((e) => e.scrollWidth <= e.clientWidth) &&
    [...document.querySelectorAll(".btn, h1, h2, .drop")].every((e) => e.scrollWidth <= e.clientWidth + 1));

await seed(dir, page, false);
await step("faz a cópia do dia ao abrir, uma vez só", async () => {
  await eventually(() => assert.equal(copies().length, 1));
  await reopen();
  await page.waitForTimeout(400);
  assert.equal(copies().length, 1);
  assert.match(copies()[0], /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ-diaria\.db$/);
});

await step("avisa que o canal não está conectado em uma janela pequena", async () => {
  await page.getByText("“Jogos” ainda não está conectado ao YouTube.").waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
  await page.waitForTimeout(200);
  const ok = await fits();
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await cdp.detach();
  assert.ok(ok, "sobra na menor janela");
});

await step("anota ideias e escreve sem ver nada de roteiro", async () => {
  await go("Ideias");
  for (const title of ["Ação no mapa novo", "Segundo vídeo"]) {
    await page.getByLabel("Nova ideia", { exact: true }).fill(title);
    await page.keyboard.press("Enter");
    await page.locator(".ideas strong", { hasText: title }).waitFor();
  }
  await page.locator(".idea", { hasText: "Ação no mapa novo" }).click();
  await page.getByRole("textbox", { name: "Anotações" }).fill("A televisão liga.\n“aspas”, \\barra\\ e 🎮.");
  await page.getByText("Salvo", { exact: true }).waitFor();
  assert.equal(await page.locator(".editor").getByText(/roteiro/i).count(), 0);
  await page.keyboard.press("Escape");
  await noDialogs();
});

await step("busca com Ctrl+K, sem acento, e abre pelo teclado", async () => {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").waitFor();
  assert.equal(await page.getByRole("option").count(), 2);
  await page.keyboard.type("TELEVISAO");
  await eventually(async () => assert.equal(await page.getByRole("option").count(), 1));
  await page.locator(".search mark", { hasText: /^televisão$/ }).waitFor();
  await page.keyboard.press("Enter");
  await page.locator(".editor").waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Título" }).inputValue(), "Ação no mapa novo");
  await page.waitForFunction(() => document.querySelectorAll("dialog[open]").length === 1);
  await page.keyboard.press("Escape");
  await noDialogs();
});

await step("busca pelo botão, com setas, clique e nada encontrado", async () => {
  await page.locator(".search-button").click();
  await page.keyboard.type("qwerty");
  await page.getByText("Nada encontrado").waitFor();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".editor").count(), 0);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await eventually(async () => assert.equal(await page.getByRole("option").count(), 2));
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.getByRole("option").nth(1).getAttribute("aria-selected"), "true");
  await page.getByRole("option", { name: /Segundo vídeo/ }).click();
  await page.locator(".editor").waitFor();
  await page.keyboard.press("Escape");
  await noDialogs();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").waitFor();
  await page.keyboard.press("Escape");
  await noDialogs();
});

const order = () => query("SELECT name FROM channels ORDER BY position, id").map((c) => c.name);
const gridOrder = () => page.locator(".grid-channel span:last-child").allInnerTexts();
await step("reordena canais arrastando e a ordem vale no aplicativo todo", async () => {
  await go("Canais");
  const section = page.locator(".profile").first();
  const names = await section.locator(".channel-text strong").allInnerTexts();
  assert.ok(names.length >= 3, "o primeiro grupo precisa de três canais");
  const before = order();
  const grips = section.locator(".grip");
  const last = await section.locator("li").nth(names.length - 1).boundingBox();

  // Esc no meio do arraste desiste.
  const first = await grips.first().boundingBox();
  await grips.first().focus();
  await page.mouse.move(first.x + 8, first.y + 8);
  await page.mouse.down();
  await page.mouse.move(first.x + 8, last.y + last.height, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(150);
  assert.deepEqual(order(), before);

  await drag(page, grips.first(), first.x, last.y + last.height + 60);
  const wanted = [...names.slice(1), names[0]];
  assert.deepEqual(await section.locator(".channel-text strong").allInnerTexts(), wanted);
  await eventually(() => assert.deepEqual(order().filter((n) => names.includes(n)), wanted));
  assert.deepEqual(order().filter((n) => !names.includes(n)), before.filter((n) => !names.includes(n)));
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await go("Visão geral");
  assert.deepEqual(await gridOrder(), order());
});

await step("reordena canais pelo teclado sem perder o foco", async () => {
  await go("Canais");
  const before = order();
  const section = page.locator(".profile").first();
  const name = (await section.locator(".channel-text strong").allInnerTexts())[0];
  await button(`Mudar a ordem de ${name}`).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await eventually(async () =>
    assert.equal((await section.locator(".channel-text strong").allInnerTexts()).indexOf(name), 2));
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await eventually(() => assert.deepEqual(order(), before));
});

let full;
await step("restaurar a cópia traz de volta um vídeo apagado", async () => {
  // Uma cópia nova, agora com os vídeos.
  problems.push(...app.problems);
  await app.close();
  rmSync(join(dir, "copias"), { recursive: true });
  const db = new DatabaseSync(join(dir, "newzstudio.db"));
  db.exec(`INSERT INTO presets SELECT id, 'short', 'AULA |', '', 'Inscreva-se!', '["a"]', '27', 'pt-BR', 'private', 0, '[]', '["09:30"]' FROM channels LIMIT 1`);
  db.close();
  app = await launch(dir);
  page = app.page;
  await eventually(() => assert.equal(copies().length, 1));
  full = dump(query);
  assert.equal(full.presets.length, 1);

  await page.keyboard.press("Control+k");
  await page.keyboard.type("mapa novo");
  await eventually(async () => assert.equal(await page.getByRole("option").count(), 1));
  await page.keyboard.press("Enter");
  await button("Excluir").click();
  await eventually(() => assert.equal(query("SELECT * FROM videos WHERE deleted_at IS NULL").length, 1));
  await noDialogs();

  await go("Configurações");
  await page.getByRole("button", { name: /Restaurar a cópia de hoje/ }).click();
  await button("Restaurar").click();
  await toast("Cópia restaurada: 2 vídeos e 0 projetos.");
  assert.deepEqual(dump(query), full);
  await go("Ideias");
  await page.locator(".ideas strong", { hasText: "Ação no mapa novo" }).waitFor();
});

await step("dá para desfazer a restauração", async () => {
  await go("Configurações");
  await page.getByText("feita antes de uma troca").waitFor();
  await page.locator(".copies li", { hasText: "feita antes" }).first().getByRole("button", { name: /^Restaurar/ }).click();
  await button("Restaurar").click();
  await toast("Cópia restaurada: 1 vídeo e 0 projetos.");
  assert.equal(query("SELECT * FROM videos WHERE deleted_at IS NULL").length, 1);
  await page.locator(".copies li", { hasText: "2 vídeos" }).first().getByRole("button", { name: /^Restaurar/ }).click();
  await button("Restaurar").click();
  await eventually(() => assert.deepEqual(dump(query), full));
  assert.equal(query("PRAGMA integrity_check")[0].integrity_check, "ok");
});

await step("apaga uma cópia só depois de perguntar", async () => {
  const before = copies();
  const first = page.locator(".copies li").first().getByRole("button", { name: /^Apagar a cópia/ });
  await first.click();
  await page.locator(".confirm").getByRole("button", { name: "Cancelar" }).click();
  await page.locator(".confirm").waitFor({ state: "detached" });
  assert.deepEqual(copies(), before);
  await first.click();
  await button("Apagar cópia").click();
  await eventually(() => assert.equal(copies().length, before.length - 1));
  await eventually(async () => assert.equal(await page.locator(".copies li").count(), before.length - 1));
  // Só a escolhida some; os dados em uso não mudam.
  assert.ok(copies().every((name) => before.includes(name)));
  assert.deepEqual(dump(query), full);
});

const exported = join(dir, "exportação do João.json");
await step("exporta para um arquivo e respeita o cancelar", async () => {
  await button("Exportar").click();
  assert.match(fileDialog(app.child.pid, "Exportar dados"), /^newzstudio-\d{4}-\d\d-\d\d(\.json)?$/);
  await button("Exportar").click();
  fileDialog(app.child.pid, "Exportar dados", exported);
  await toast("Exportado em “exportação do João.json”.");
  const file = JSON.parse(readFileSync(exported, "utf8"));
  assert.deepEqual([file.app, file.schema], ["NewzStudio", 3]);
  assert.deepEqual(file.tables, full);
});

await step("recusa arquivos estragados sem mexer em nada", async () => {
  const text = readFileSync(exported, "utf8");
  const wrong = JSON.parse(text);
  wrong.tables.videos[0].stage = "voando";
  const cases = { "metade.json": text.slice(0, text.length / 2), "outro.json": '{"a":1}', "etapa.json": JSON.stringify(wrong) };
  const count = copies().length;
  for (const [name, content] of Object.entries(cases)) {
    writeFileSync(join(dir, name), content);
    await button("Importar").click();
    await button("Escolher arquivo").click();
    fileDialog(app.child.pid, "Importar dados", join(dir, name));
    await page.locator(".toast.error", { hasText: "Nada foi alterado" }).last().waitFor();
    await noDialogs();
    assert.deepEqual(dump(query), full, name);
  }
  assert.equal(copies().length, count);
});

await step("abre a pasta dos dados no Explorador", async () => {
  await button("Abrir pasta").click();
  // Procura a janela desta pasta temporária e fecha só ela.
  const script = `$n=0; for($i=0; $i -lt 50 -and !$n; $i++){ Start-Sleep -Milliseconds 100; foreach($w in (New-Object -ComObject Shell.Application).Windows()){ try { if($w.Document.Folder.Self.Path -eq $env:NZ_DIR){ $n++; $w.Quit() } } catch {} } }; $n`;
  const run = spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", timeout: 20_000, env: { ...process.env, NZ_DIR: dir } });
  assert.equal(run.stdout.trim(), "1");
});

const other = tempDir();
await step("importar em um aplicativo vazio dá o mesmo resultado", async () => {
  await reopen(other);
  const empty = dump(reader(other));
  assert.equal(empty.videos.length, 0);
  await go("Configurações");
  await button("Importar").click();
  await button("Escolher arquivo").click();
  fileDialog(app.child.pid, "Importar dados", exported);
  await toast("Dados importados: 2 vídeos e 0 projetos.");
  assert.deepEqual(dump(reader(other)), full);
  await go("Visão geral");
  assert.deepEqual(await gridOrder(), order());
  await go("Ideias");
  assert.equal(await page.locator(".ideas li").count(), 2);
  // Continua dando para criar coisas novas, inclusive depois de reabrir.
  await page.getByLabel("Nova ideia", { exact: true }).fill("Depois de importar");
  await page.keyboard.press("Enter");
  await reopen(other);
  await go("Ideias");
  assert.equal(await page.locator(".ideas li").count(), 3);
});

await step("banco estragado: a tela de erro oferece as cópias e recupera tudo", async () => {
  problems.push(...app.problems);
  await app.close();
  for (const end of ["-wal", "-shm"]) rmSync(join(dir, `newzstudio.db${end}`), { force: true });
  const garbage = "arquivo estragado ".repeat(200);
  writeFileSync(join(dir, "newzstudio.db"), garbage);
  app = await launch(dir);
  page = app.page;
  await page.getByRole("heading", { name: "O NewzStudio não abriu seus dados" }).waitFor();
  await page.locator(".copies li", { hasText: "2 vídeos" }).first().getByRole("button", { name: /^Restaurar/ }).click();
  await button("Restaurar").click();
  await page.locator(".sidebar").waitFor();
  await toast("Cópia restaurada: 2 vídeos");
  assert.deepEqual(dump(query), full);
  assert.equal(readFileSync(join(dir, "newzstudio-com-defeito-1.db"), "utf8"), garbage);
  await reopen();
  assert.deepEqual(dump(query), full);
});

/** Outro programa usando o banco: ninguém mais consegue gravar até soltar. */
function lock() {
  const db = new DatabaseSync(join(dir, "newzstudio.db"));
  db.exec("BEGIN IMMEDIATE");
  return () => {
    db.exec("ROLLBACK");
    db.close();
  };
}
const askToClose = () => spawnSync("taskkill", ["/PID", String(app.child.pid)], { stdio: "ignore" });
const typeIdea = async (text) => {
  await go("Ideias");
  await page.locator(".idea").first().click();
  await page.getByRole("textbox", { name: "Anotações", exact: true }).fill(text);
};
const ideas = () => query("SELECT idea FROM videos").map((v) => v.idea);

await step("ao fechar, espera o banco ficar livre para não perder o texto", async () => {
  await typeIdea("Digitado com o banco ocupado");
  const unlock = lock();
  askToClose();
  await page.waitForTimeout(3000);
  assert.equal(app.child.exitCode, null, "fechou sem salvar");
  unlock();
  await eventually(() => assert.equal(app.child.exitCode, 0));
  assert.ok(ideas().includes("Digitado com o banco ocupado"));
});

await step("se não der para salvar, avisa em vez de fechar", async () => {
  app = await launch(dir);
  page = app.page;
  await typeIdea("Não pode sumir");
  const unlock = lock();
  askToClose();
  // O aplicativo tenta por até 8 segundos antes de avisar.
  await toast("Não deu para salvar tudo", 15_000);
  assert.equal(app.child.exitCode, null, "fechou sem salvar");
  assert.equal(await page.getByRole("textbox", { name: "Anotações", exact: true }).inputValue(), "Não pode sumir");
  unlock();
  assert.equal(await app.close(), 0);
  assert.ok(ideas().includes("Não pode sumir"));
  app = await launch(dir);
  page = app.page;
});

await step("nenhum erro no console", async () => {
  assert.deepEqual([...problems, ...app.problems], []);
});
await app.close();
finish();
