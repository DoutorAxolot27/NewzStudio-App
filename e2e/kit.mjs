/** Peças comuns aos testes de ponta a ponta. */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Canais inventados. O aplicativo começa vazio, então cada teste cria os seus. */
const GROUPS = { Diversão: ["Jogos", "Receitas", "Viagens"], Estudo: ["Aulas", "Desenhos"], Outros: ["Música"] };
const COLORS = ["#31965e", "#c2410c", "#0369a1", "#7c3aed", "#b45309", "#be185d"];

/** Grava os canais direto no banco de um aplicativo aberto e recarrega a tela. */
export async function seed(dir, page, planning) {
  const db = new DatabaseSync(join(dir, "newzstudio.db"));
  try {
    const group = db.prepare("INSERT INTO google_profiles (alias, position) VALUES (?, ?)");
    const channel = db.prepare("INSERT INTO channels (name, code, color, profile_id, position) VALUES (?, ?, ?, ?, ?)");
    let position = 0;
    Object.entries(GROUPS).forEach(([alias, names], index) => {
      const { lastInsertRowid } = group.run(alias, index);
      for (const name of names) channel.run(name, name.slice(0, 2).toUpperCase(), COLORS[position], lastInsertRowid, position++);
    });
    if (planning) db.prepare("INSERT INTO settings (key, value) VALUES ('planning', 'on') ON CONFLICT (key) DO UPDATE SET value = 'on'").run();
  } finally {
    db.close();
  }
  await page.reload();
  await page.locator(".sidebar").waitFor();
}

/** `getPage` devolve a página da vez, porque os testes fecham e reabrem o aplicativo. */
export function suite(getPage) {
  const results = [];
  async function step(name, run) {
    try {
      await run();
      results.push(true);
      console.log(`  ok     ${name}`);
    } catch (error) {
      results.push(false);
      console.log(`  FALHOU ${name}\n         ${String(error.message).split("\n").slice(0, 6).join("\n         ")}`);
      // Fecha o que ficou aberto, para uma falha não derrubar as etapas seguintes.
      const page = getPage();
      for (let i = 0; i < 3 && (await page.locator("dialog[open]").count().catch(() => 0)); i++) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
      }
    }
  }
  function finish() {
    const failed = results.filter((ok) => !ok).length;
    console.log(`\n${results.length - failed} de ${results.length} passaram\n`);
    process.exit(failed ? 1 : 0);
  }
  return { step, finish };
}

/** Consulta o banco de uma pasta de dados, sem gravar nada. */
export function reader(dir) {
  return (sql, ...params) => {
    const db = new DatabaseSync(join(dir, "newzstudio.db"), { readOnly: true });
    try {
      return db.prepare(sql).all(...params).map((row) => ({ ...row }));
    } finally {
      db.close();
    }
  };
}

export async function eventually(check, message) {
  let last;
  for (let i = 0; i < 100; i++) {
    try {
      return await check();
    } catch (error) {
      last = error;
      await new Promise((done) => setTimeout(done, 75));
    }
  }
  throw new Error(`${message ?? "não aconteceu"}: ${last.message}`);
}

/** Arrasta com o mouse de verdade, em passos, até um ponto da tela. */
export async function drag(page, from, x, y) {
  const box = await from.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 4, { steps: 3 });
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.move(x + 1, y);
  await page.waitForTimeout(60);
  await page.mouse.up();
  // O dnd-kit ignora cliques por 50 ms depois de soltar.
  await page.waitForTimeout(120);
}

/**
 * Responde à janela de arquivos do Windows aberta pelo processo `pid` e devolve o nome que ela sugeria.
 * Sem `path`, cancela.
 */
export function fileDialog(pid, title, path = "") {
  const script = join(import.meta.dirname, "janela-de-arquivo.ps1");
  const run = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-AppId", String(pid), "-Title", title, "-Path", path],
    { encoding: "utf8", timeout: 20_000 },
  );
  if (run.status !== 0) throw new Error(`janela "${title}": ${run.stderr || run.stdout || run.error}`);
  return run.stdout.trim();
}
