/** Teste de ponta a ponta: interface, comandos e SQLite reais. Rode com `npm run test:e2e`. */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { launch, start, tempDir } from "./app.mjs";
import { drag as dragOn, eventually, reader, seed, suite } from "./kit.mjs";

const dir = tempDir();
let app = await launch(dir);
let page = app.page;

const { step, finish } = suite(() => page);
const query = reader(dir);
const one = (sql, ...params) => query(sql, ...params)[0];

const go = (name) => page.locator(".sidebar").getByRole("button", { name }).click();
const button = (name) => page.getByRole("button", { name, exact: true });
const radio = (name) => page.getByRole("radio", { name });
const field = (name) => page.getByLabel(name, { exact: true });
const noDialogs = () => page.waitForFunction(() => document.querySelector("dialog[open]") === null);
const closeDrawer = async () => {
  await page.locator("dialog[open]").last().getByRole("button", { name: "Fechar" }).click();
  await noDialogs();
};
const drag = (from, x, y) => dragOn(page, from, x, y);

console.log(`\nAbriu em ${app.startup} ms`);

await step("abre vazio, simples e sem dados de ninguém", async () => {
  await page.getByRole("heading", { name: "Publicar", level: 1 }).waitFor();
  for (const table of ["google_profiles", "channels", "projects", "videos", "templates", "connections", "uploads", "settings"]) {
    assert.equal(one(`SELECT count(*) n FROM ${table}`).n, 0, table);
  }
  const names = await page.locator(".sidebar .nav-item span").allInnerTexts();
  assert.deepEqual(names, ["Canais", "Publicar", "Calendário", "Visão geral", "Ideias", "Configurações"]);
  // Cada tela vazia explica o que fazer.
  for (const name of ["Visão geral", "Calendário", "Ideias", "Canais", "Configurações"]) {
    await go(name);
    assert.ok((await page.locator(".stage").innerText()).length > 40, name);
  }
});

await step("roteiro, etapas e projetos só continuam para quem já usava, que pode desligar", async () => {
  const planning = page.getByRole("checkbox", { name: /Mostrar roteiro/ });
  assert.equal(await planning.count(), 0);
  const change = (sql) => {
    const db = new DatabaseSync(join(dir, "newzstudio.db"));
    db.exec(sql);
    db.close();
  };
  change("INSERT INTO settings (key, value) VALUES ('planning', 'on')");
  await page.reload();
  await page.locator(".sidebar").getByRole("button", { name: "Produção" }).waitFor();
  await go("Configurações");
  await planning.click();
  await page.locator(".sidebar").getByRole("button", { name: "Produção" }).waitFor({ state: "detached" });
  await planning.waitFor({ state: "detached" });
  assert.equal(one("SELECT value FROM settings WHERE key = 'planning'").value, "off");
  change("DELETE FROM settings");
});

await seed(dir, page, true);
await step("mostra os canais por grupo", async () => {
  await go("Canais");
  assert.equal(await page.locator(".channel-list li").count(), 6);
  assert.deepEqual(await page.locator(".profile h2").allInnerTexts(), ["Diversão", "Estudo", "Outros"]);
});

await step("guarda ideias em sequência pelo teclado", async () => {
  await go("Ideias");
  for (const title of ["Primeira ideia", "Segunda ideia", "Ação & “aspas” <b>não vira HTML</b> 🎮"]) {
    await field("Nova ideia").fill(title);
    await page.keyboard.press("Enter");
    await page.locator(".ideas strong", { hasText: title }).waitFor();
  }
  assert.equal(one("SELECT count(*) n FROM videos WHERE stage = 'ideia'").n, 3);
  assert.equal(await page.locator(".ideas b").count(), 0);
});

await step("manda uma ideia para o roteiro", async () => {
  await page.locator(".ideas li", { hasText: "Primeira ideia" }).getByRole("button", { name: "Roteirizar" }).click();
  await eventually(() => assert.equal(one("SELECT stage FROM videos WHERE title = 'Primeira ideia'").stage, "roteiro"));
  assert.equal(await page.locator(".ideas li").count(), 2);
});

await step("cria projeto e vídeos em canais diferentes", async () => {
  await go("Projetos");
  await button("Novo projeto").click();
  await field("Nome").fill("Videogame em casa");
  await field("Descrição").fill("Um videogame feito em casa.");
  await button("Criar projeto").click();
  await page.getByRole("heading", { name: "Videogame em casa" }).waitFor();
  for (const [channel, title] of [["Jogos", "Criei meu próprio videogame!"], ["Aulas", "Como funciona a programação de NES"]]) {
    await button(`Novo vídeo para ${channel}`).click();
    await page.getByRole("textbox", { name: "Título" }).fill(title);
    await button("Criar vídeo").click();
    await page.locator(".editor").waitFor();
    await closeDrawer();
  }
  assert.equal(await page.locator(".lane-video").count(), 2);
  assert.equal(one("SELECT count(*) n FROM videos WHERE project_id IS NOT NULL").n, 2);
});

await step("salva sozinho roteiro, descrição e tags", async () => {
  await page.locator(".lane-video", { hasText: "Criei meu" }).click();
  await radio("Roteiro").click();
  await page.getByRole("textbox", { name: "Roteiro" }).fill("Cena 1: abre a caixa.\nCena 2: liga o console.");
  await page.getByText("Salvo", { exact: true }).waitFor();
  await radio("Publicar").click();
  await page.getByRole("textbox", { name: "Descrição" }).fill("Montei um console do zero.");
  await page.getByText("Mais opções").click();
  await page.getByRole("textbox", { name: "Tags" }).fill("nes, NES, jogo retrô");
  await eventually(() => {
    const row = one("SELECT v.script, d.* FROM videos v JOIN drafts d ON d.video_id = v.id WHERE v.title LIKE 'Criei meu%'");
    assert.equal(row.script, "Cena 1: abre a caixa.\nCena 2: liga o console.");
    assert.equal(row.description, "Montei um console do zero.");
    assert.equal(row.tags_json, '["nes","jogo retrô"]');
  });
});

await step("marca data e guarda em UTC, no fuso do computador", async () => {
  await closeDrawer();
  /** O mesmo dia e hora no relógio deste computador, como o banco guarda. */
  const utc = (local) => new Date(local).toISOString().replace(".000Z", "Z");
  await go("Projetos");
  await page.locator(".lane-video", { hasText: "Criei meu" }).click();
  await radio("Publicar").click();
  await field("Dia").fill("2030-05-10");
  await field("Horário").fill("20:15");
  await eventually(() =>
    assert.equal(one("SELECT scheduled_at_utc s FROM videos WHERE title LIKE 'Criei meu%'").s, utc("2030-05-10T20:15")));
  // Digitar e fechar com Esc, sem sair do campo, também precisa gravar.
  await field("Horário").fill("07:30");
  await page.keyboard.press("Escape");
  await noDialogs();
  await eventually(() =>
    assert.equal(one("SELECT scheduled_at_utc s FROM videos WHERE title LIKE 'Criei meu%'").s, utc("2030-05-10T07:30")));
  await page.locator(".lane-video", { hasText: "Criei meu" }).click();
  await radio("Publicar").click();
  await button("Tirar a data").click();
  await eventually(() => assert.equal(one("SELECT scheduled_at_utc s FROM videos WHERE title LIKE 'Criei meu%'").s, null));
});

await step("cria, conclui e exclui tarefas", async () => {
  await radio(/^Tarefas/).click();
  for (const title of ["Gravar narração", "Fazer thumbnail"]) {
    await field("Nova tarefa").fill(title);
    await page.keyboard.press("Enter");
    await page.getByRole("checkbox", { name: title }).waitFor();
  }
  await page.getByRole("checkbox", { name: "Gravar narração" }).click();
  await button("Excluir tarefa Fazer thumbnail").click();
  await eventually(() => assert.deepEqual(query("SELECT title, done FROM tasks"), [{ title: "Gravar narração", done: 1 }]));
  await closeDrawer();
});

await step("cria modelo no canal e aplica no vídeo", async () => {
  await go("Canais");
  await page.locator(".channel-list button", { hasText: "Jogos" }).click();
  await button("Novo modelo").click();
  const form = page.locator("dialog[open]").last();
  await form.getByLabel("Nome do modelo").fill("Padrão");
  await form.getByLabel("Links", { exact: true }).fill("https://example.com");
  await form.getByLabel("Tags").fill("console, nes");
  await button("Criar modelo").click();
  await page.locator(".templates .row", { hasText: "Padrão" }).waitFor();
  await closeDrawer();
  await go("Projetos");
  await page.locator(".lane-video", { hasText: "Criei meu" }).click();
  await radio("Publicar").click();
  await button("Padrão").click();
  await eventually(() => {
    const row = one("SELECT d.* FROM videos v JOIN drafts d ON d.video_id = v.id WHERE v.title LIKE 'Criei meu%'");
    assert.equal(row.description, "Montei um console do zero.\n\nhttps://example.com");
    assert.equal(row.tags_json, '["nes","jogo retrô","console"]');
  });
  await closeDrawer();
});

await step("arrasta no kanban entre etapas e dentro da etapa", async () => {
  await go("Produção");
  const card = (title) => page.locator(".card-shell", { hasText: title });
  const order = (stage) => query("SELECT title FROM videos WHERE stage = ? ORDER BY position", stage).map((r) => r.title);
  const column = async (stage) => page.locator(`[data-stage="${stage}"]`).boundingBox();

  let box = await column("roteiro");
  await drag(card("Segunda ideia"), box.x + box.width / 2, box.y + box.height - 40);
  await eventually(() => assert.deepEqual(order("roteiro"), ["Primeira ideia", "Segunda ideia"]));

  box = await card("Primeira ideia").boundingBox();
  await drag(card("Segunda ideia"), box.x + box.width / 2, box.y + 6);
  await eventually(() => assert.deepEqual(order("roteiro"), ["Segunda ideia", "Primeira ideia"]));

  // Voltar etapas é permitido.
  box = await column("ideia");
  await drag(card("Primeira ideia"), box.x + box.width / 2, box.y + box.height - 40);
  await eventually(() => assert.equal(order("ideia").at(-1), "Primeira ideia"));
  assert.equal(await page.locator("dialog[open]").count(), 0, "arrastar não pode abrir o editor");
  assert.equal(await page.locator(".board").evaluate((b) => b.scrollLeft), 0, "o quadro não pode rolar longe da borda");
});

await step("rola o quadro ao levar um cartão até a borda", async () => {
  const card = page.locator(".card-shell", { hasText: "Segunda ideia" });
  const from = await card.boundingBox();
  const board = await page.locator(".board").boundingBox();
  await page.mouse.move(from.x + 60, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(board.x + board.width - 8, from.y + 40, { steps: 10 });
  await page.waitForFunction(() => {
    const b = document.querySelector(".board");
    return b.scrollLeft >= b.scrollWidth - b.clientWidth - 1;
  });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(120);
  assert.equal(one("SELECT stage FROM videos WHERE title = 'Segunda ideia'").stage, "roteiro", "Esc cancela o arraste");
  await page.locator(".board").evaluate((b) => (b.scrollLeft = 0));
});

await step("muda de etapa pelo teclado", async () => {
  await page.locator(".card-shell", { hasText: "Segunda ideia" }).focus();
  await page.keyboard.press("Alt+ArrowRight");
  await eventually(() => assert.equal(one("SELECT stage FROM videos WHERE title = 'Segunda ideia'").stage, "gravacao"));
});

await step("filtra canais na Produção", async () => {
  const before = await page.locator(".card-shell").count();
  await page.locator(".filters").getByLabel("Aulas").click();
  assert.equal(await page.locator(".card-shell").count(), before - 1);
  await page.locator(".filters").getByLabel("Aulas").click();
});

await step("arrasta para o calendário, troca de dia e devolve", async () => {
  await go("Calendário");
  await button("Próximo mês").click();
  const days = await page.locator(".day:not(.outside)").evaluateAll((all) => all.map((d) => d.dataset.day));
  const chip = page.locator(".chip-shell", { hasText: "Como funciona" });
  const saved = () => one("SELECT scheduled_at_utc s FROM videos WHERE title LIKE 'Como funciona%'").s;
  for (const day of [days[8], days[16]]) {
    const box = await page.locator(`[data-day="${day}"]`).boundingBox();
    await drag(chip, box.x + box.width / 2, box.y + box.height / 2);
    await eventually(() => assert.equal(saved(), `${day}T21:00:00Z`));
  }
  const tray = await page.locator(".tray").boundingBox();
  await drag(chip, tray.x + tray.width / 2, tray.y + tray.height - 40);
  await eventually(() => assert.equal(saved(), null));
});

await step("planeja clicando na grade da Visão geral", async () => {
  await go("Visão geral");
  await page.getByRole("heading", { name: "Próximas quatro semanas" }).waitFor();
  await page.locator(".grid-row", { hasText: "Desenhos" }).locator(".grid-cell").nth(4).click();
  assert.equal(await page.getByRole("radio", { name: "Desenhos" }).isChecked(), true);
  await page.getByRole("textbox", { name: "Título" }).fill("Uma aventura animada");
  await page.keyboard.press("Enter");
  await page.locator(".editor").waitFor();
  await closeDrawer();
  await page.locator(".grid-block", { hasText: "Uma aventura animada" }).waitFor();
});

await step("protege canal com vídeos e exclui canal vazio", async () => {
  await go("Canais");
  await page.locator(".channel-list button", { hasText: "Desenhos" }).click();
  await button("Excluir canal").click();
  await page.locator(".confirm").getByRole("button", { name: "Excluir canal" }).click();
  await page.getByText("Este canal tem 1 vídeo.").waitFor();
  await closeDrawer();
  await page.locator(".channel-list button", { hasText: "Música" }).click();
  await button("Excluir canal").click();
  await page.locator(".confirm").getByRole("button", { name: "Excluir canal" }).click();
  await eventually(() => assert.equal(one("SELECT count(*) n FROM channels").n, 5));
  await noDialogs();
});

await step("cria e edita canal e grupo", async () => {
  await button("Novo grupo").click();
  await field("Nome do grupo").fill("Quarto");
  await button("Criar grupo").click();
  await page.getByRole("heading", { name: "Quarto" }).waitFor();
  await button("Criar sem conectar").click();
  await field("Nome").fill("Canal de teste");
  await field("Sigla").fill("ct");
  await button("Criar canal").click();
  await page.locator(".channel-list button", { hasText: "Canal de teste" }).click();
  await field("Assunto").fill("Teste");
  await button("Salvar canal").click();
  await eventually(() => assert.deepEqual(one("SELECT code, role FROM channels WHERE name = 'Canal de teste'"), { code: "CT", role: "Teste" }));
});

await step("renomeia e exclui grupo, projeto e modelo", async () => {
  await button("Renomear grupo Quarto").click();
  await field("Nome do grupo").fill("Quinto");
  await button("Salvar").click();
  await page.getByRole("heading", { name: "Quinto" }).waitFor();
  await button("Excluir grupo Estudo").click();
  await page.locator(".confirm").getByRole("button", { name: "Excluir grupo" }).click();
  await page.getByRole("heading", { name: "Sem grupo" }).waitFor();
  assert.equal(one("SELECT profile_id p FROM channels WHERE name = 'Aulas'").p, null);
  await page.locator(".channel-list button", { hasText: "Jogos" }).click();
  await button("Excluir modelo Padrão").click();
  await eventually(() => assert.equal(one("SELECT count(*) n FROM templates").n, 0));
  await closeDrawer();
  await go("Projetos");
  await button("Novo projeto").click();
  await field("Nome").fill("Temporário");
  await button("Criar projeto").click();
  await page.getByRole("heading", { name: "Temporário" }).waitFor();
  await button("Editar projeto").click();
  await field("Nome").fill("Temporário 2");
  await button("Salvar").click();
  await page.getByRole("heading", { name: "Temporário 2" }).waitFor();
  await button("Excluir projeto").click();
  await page.locator(".confirm").getByRole("button", { name: "Excluir projeto" }).click();
  await eventually(() => assert.equal(one("SELECT count(*) n FROM projects").n, 1));
});

await step("troca canal, formato e projeto pelo editor", async () => {
  await page.locator(".lane-video", { hasText: "Criei meu" }).click();
  await radio("Short").click();
  await page.locator(".editor").getByLabel("Canal", { exact: true }).selectOption({ label: "Receitas" });
  await eventually(() =>
    assert.deepEqual(one("SELECT c.name, v.format FROM videos v JOIN channels c ON c.id = v.channel_id WHERE v.title LIKE 'Criei meu%'"), { name: "Receitas", format: "short" }));
  await field("Projeto").selectOption({ label: "Sem projeto" });
  await eventually(() => assert.equal(one("SELECT project_id p FROM videos WHERE title LIKE 'Criei meu%'").p, null));
  await closeDrawer();
});

await step("aponta tarefa atrasada na Visão geral", async () => {
  await go("Visão geral");
  await field("Nova tarefa").fill("Tarefa vencida");
  await field("Prazo da tarefa").fill("2024-01-10");
  await button("Adicionar tarefa").click();
  await page.locator(".task", { hasText: "Tarefa vencida" }).locator("time.late").waitFor();
});

await step("avisa quando outro programa trava o banco e se recupera", async () => {
  await go("Ideias");
  await page.locator(".idea").first().click();
  const lock = new DatabaseSync(join(dir, "newzstudio.db"));
  lock.exec("BEGIN IMMEDIATE");
  const idea = page.getByRole("textbox", { name: "Ideia", exact: true });
  try {
    await idea.fill("Escrito com o banco travado");
    await page.getByText("Não salvo").waitFor({ timeout: 9000 });
  } finally {
    lock.exec("ROLLBACK");
    lock.close();
  }
  assert.equal(await idea.inputValue(), "Escrito com o banco travado");
  await idea.press("End");
  await idea.pressSequentially("!");
  await page.getByText("Salvo", { exact: true }).waitFor();
  assert.equal(one("SELECT count(*) n FROM videos WHERE idea = 'Escrito com o banco travado!'").n, 1);
  await closeDrawer();
});

await step("exclui o vídeo para a lixeira e desfaz com um clique", async () => {
  await go("Ideias");
  await page.locator(".idea", { hasText: "Primeira ideia" }).click();
  const inUse = () => one("SELECT count(*) n FROM videos WHERE title = 'Primeira ideia' AND deleted_at IS NULL").n;
  await button("Excluir").click();
  await noDialogs();
  await eventually(() => assert.equal(inUse(), 0));
  await button("Desfazer").click();
  await page.locator(".idea", { hasText: "Primeira ideia" }).click();
  assert.equal(inUse(), 1);
  await button("Excluir").click();
  await eventually(() => assert.equal(inUse(), 0));
  await noDialogs();
});

await step("Esc fecha só a janela de cima e Ctrl+N abre outra", async () => {
  await page.locator(".idea").first().click();
  await button("Padrão do canal").click();
  await page.locator(".preset").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".preset").waitFor({ state: "detached" });
  assert.equal(await page.locator(".editor").count(), 1);
  await page.keyboard.press("Escape");
  await page.locator(".editor").waitFor({ state: "detached" });
  await page.keyboard.press("Control+n");
  await page.getByRole("heading", { name: "Novo vídeo" }).waitFor();
  await page.keyboard.press("Escape");
  await noDialogs();
});

await step("troca tema e início da semana", async () => {
  await go("Configurações");
  await radio("Escuro").click();
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(23, 23, 23)");
  await radio("Na segunda").click();
  await eventually(() => assert.deepEqual(query("SELECT key FROM settings ORDER BY key").map((s) => s.key), ["planning", "theme", "week_start"]));
});

let exitCode;
await step("grava o que foi digitado mesmo fechando na hora", async () => {
  await go("Ideias");
  await page.locator(".idea").first().click();
  await page.getByRole("textbox", { name: "Ideia", exact: true }).fill("Digitado no último instante");
  exitCode = await app.close();
  assert.equal(exitCode, 0);
  assert.equal(one("SELECT count(*) n FROM videos WHERE idea = 'Digitado no último instante'").n, 1);
});
const firstProblems = app.problems;
if (exitCode === undefined) await app.close();

const before = query("SELECT * FROM videos ORDER BY id");
app = await launch(dir);
page = app.page;
await step("reabre com tudo no lugar", async () => {
  assert.deepEqual(query("SELECT * FROM videos ORDER BY id"), before);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  await go("Projetos");
  await page.getByRole("heading", { name: "Videogame em casa" }).waitFor();
  await go("Calendário");
  assert.match(await page.locator(".weekday").first().innerText(), /seg/i);
});

await step("não abre uma segunda cópia do aplicativo", async () => {
  const second = start(dir);
  const code = await Promise.race([
    new Promise((done) => second.once("exit", done)),
    new Promise((done) => setTimeout(() => done("continuou aberta"), 5000)),
  ]);
  if (code === "continuou aberta") second.kill();
  assert.equal(code, 0);
});

await step("cabe na menor janela permitida", async () => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
  try {
    for (const name of ["Publicar", "Visão geral", "Ideias", "Produção", "Projetos", "Calendário", "Canais", "Configurações"]) {
      await go(name);
      await page.waitForTimeout(250);
      const problems = await page.evaluate(() => {
        const found = [];
        const wide = [document.documentElement, document.querySelector(".stage")];
        if (wide.some((e) => e.scrollWidth > e.clientWidth)) found.push("sobra para o lado");
        const left = (selector) => [...document.querySelectorAll(selector)].map((e) => Math.round(e.getBoundingClientRect().left));
        const head = left(".grid-head .grid-days span");
        const cells = left(".grid-row:nth-child(2) .grid-cell");
        if (head.some((x, i) => Math.abs(x - cells[i]) > 1)) found.push("dias fora do lugar na grade");
        for (const text of document.querySelectorAll(".pipeline-link, .btn, h1, h2")) {
          if (text.scrollWidth > text.clientWidth + 1 && text.clientWidth > 0) found.push(`cortado: ${text.textContent}`);
        }
        return found;
      });
      assert.deepEqual(problems, [], name);
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await cdp.detach();
  }
});

await step("nenhum erro no console", async () => {
  assert.deepEqual([...firstProblems, ...app.problems], []);
});

await step("não perde nada nem estraga o banco se for morto à força", async () => {
  await go("Ideias");
  await field("Nova ideia").fill("Antes da queda de energia");
  await page.keyboard.press("Enter");
  await page.locator(".ideas strong", { hasText: "Antes da queda" }).waitFor();
  await app.kill();
  app = await launch(dir);
  page = app.page;
  await go("Ideias");
  await page.locator(".ideas strong", { hasText: "Antes da queda" }).waitFor();
  assert.equal(one("PRAGMA integrity_check").integrity_check, "ok");
  assert.equal(query("PRAGMA foreign_key_check").length, 0);
});
await app.close();

await step("resume um dia lotado no mês e mostra tudo na semana", async () => {
  const db = new DatabaseSync(join(dir, "newzstudio.db"));
  const noon = `${new Date().toISOString().slice(0, 8)}15T15:00:00Z`;
  const channel = db.prepare("SELECT min(id) id FROM channels").get().id;
  const insert = db.prepare("INSERT INTO videos (channel_id, title, stage, format, scheduled_at_utc, position) VALUES (?, ?, 'pronto', 'video', ?, ?)");
  // O aplicativo sempre cria o vídeo junto com o rascunho dele.
  const draft = db.prepare("INSERT INTO drafts (video_id) VALUES (?)");
  for (let i = 0; i < 9; i++) draft.run(insert.run(channel, `Dia lotado número ${i + 1}`, noon, 100 + i).lastInsertRowid);
  db.close();
  app = await launch(dir);
  page = app.page;
  await go("Calendário");
  await radio("Mês").click();
  const more = page.locator(".more").first();
  await more.waitFor();
  const { shown, cut } = await page.locator(".day", { has: page.locator(".more") }).evaluate((day) => {
    const chips = [...day.querySelectorAll("[data-chip]")];
    const bottom = day.getBoundingClientRect().bottom;
    return { shown: chips.length, cut: chips.filter((c) => c.getBoundingClientRect().bottom > bottom).length };
  });
  assert.equal(cut, 0, "nenhum vídeo pode aparecer pela metade");
  assert.equal(shown + Number((await more.textContent()).slice(1)), 9);
  await more.click();
  await page.locator(".month.semana").waitFor();
  assert.equal(await page.locator(".month.semana [data-chip]", { hasText: "Dia lotado" }).count(), 9);
  assert.deepEqual(app.problems, []);
});
await app.close();

const foreign = tempDir();
app = await launch(foreign, undefined, "en-US");
page = app.page;
await step("começa em inglês em um computador em inglês e guarda a troca", async () => {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en-US");
  assert.equal(await radio("English").isChecked(), true);
  await radio("Português").click();
  await page.getByRole("heading", { level: 1, name: "Configurações" }).waitFor();
  await app.close();
  app = await launch(foreign, undefined, "en-US");
  await app.page.getByRole("button", { name: "Configurações", exact: true }).waitFor();
  assert.deepEqual(app.problems, []);
});
await app.close();

const broken = tempDir();
writeFileSync(join(broken, "newzstudio.db"), "arquivo estragado ".repeat(200));
app = await launch(broken);
await step("explica o problema quando o banco está estragado", async () => {
  await app.page.getByRole("heading", { name: "O NewzStudio não abriu seus dados" }).waitFor();
});
await app.close();

finish();
