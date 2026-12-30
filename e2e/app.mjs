/** Abre o NewzStudio real em uma pasta de dados temporária e o controla pela porta de depuração do WebView2. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

/** `NEWZSTUDIO_EXE` testa outro executável, como o que foi instalado. */
export const EXE = process.env.NEWZSTUDIO_EXE ?? resolve(import.meta.dirname, "../src-tauri/target/release/newzstudio.exe");
if (!existsSync(EXE)) {
  console.error("Compile antes: npm run app");
  process.exit(1);
}

/** Testar um executável antigo daria um resultado sobre outro código. */
const built = statSync(EXE).mtimeMs;
const root = resolve(import.meta.dirname, "..");
const newer = ["src", "src-tauri/src", "src-tauri/migrations"].flatMap((folder) =>
  readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.test\.tsx?$|^tests\.rs$|^fake\.rs$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => statSync(path).mtimeMs > built),
);
if (newer.length) {
  console.error(`O executável é mais antigo que o código. Compile de novo: npm run app\n${newer.join("\n")}`);
  process.exit(1);
}

const OPEN_LIMIT_MS = 30_000;
const SLOW_MS = 4000;

export function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "newzstudio-e2e-"));
  process.on("exit", () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // O WebView2 pode demorar a soltar os arquivos; o Windows limpa a pasta temporária depois.
    }
  });
  return dir;
}

/** Abaixo de 49152, onde o Windows não entrega portas a outros programas no meio do caminho. */
async function freePort() {
  for (;;) {
    const port = 20_000 + Math.floor(Math.random() * 20_000);
    const free = await new Promise((done) => {
      const server = createServer().once("error", () => done(false));
      server.listen(port, "127.0.0.1", () => server.close(() => done(true)));
    });
    if (free) return port;
  }
}

/** Só vale conectar depois que a página existe: antes disso, o Playwright às vezes espera segundos à toa. */
async function hasPage(address) {
  try {
    const targets = await (await fetch(`${address}/json`)).json();
    return targets.some((target) => target.type === "page");
  } catch {
    return false;
  }
}

/** `google` é a porta de um Google falso. Sem ele, o aplicativo falaria com o de verdade ao conectar. `lang` faz de conta que o computador está em outro idioma. */
export function start(dir, port, google = 9, lang = "pt-BR") {
  return spawn(EXE, [], {
    env: {
      ...process.env,
      NEWZSTUDIO_DATA_DIR: dir,
      NEWZSTUDIO_GOOGLE_PORT: String(google),
      WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--lang=${lang}${port ? ` --remote-debugging-port=${port}` : ""}`,
    },
    stdio: "ignore",
  });
}

export async function launch(dir, google, lang) {
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const began = performance.now();
  const child = start(dir, port, google, lang);
  const exited = new Promise((done) => child.once("exit", done));
  let page;
  while (!page) {
    if (child.exitCode !== null) throw new Error("O aplicativo fechou sozinho. Já existe um NewzStudio aberto?");
    if (performance.now() - began > OPEN_LIMIT_MS) {
      spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      throw new Error(`O aplicativo não abriu em ${OPEN_LIMIT_MS / 1000} segundos.`);
    }
    if (await hasPage(address)) {
      const browser = await chromium.connectOverCDP(address);
      page = browser.contexts()[0]?.pages()[0];
      if (!page) await browser.close();
    }
    if (!page) await new Promise((done) => setTimeout(done, 40));
  }
  // Folgado de propósito: o computador pode estar ocupado com outras coisas.
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await page.locator(".sidebar, .splash-card").first().waitFor();
  const startup = Math.round(performance.now() - began);
  if (startup > SLOW_MS) console.log(`  (demorou ${startup} ms para abrir)`);
  // O Chromium descarta teclas e cliques até pintar o primeiro quadro.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

  return {
    page,
    child,
    problems,
    startup,
    /** Encerra sem aviso, como uma queda de energia. */
    async kill() {
      spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      await exited;
    },
    /** Fecha pela janela, como o X, para exercitar a gravação final. */
    async close() {
      spawnSync("taskkill", ["/PID", String(child.pid)], { stdio: "ignore" });
      const code = await Promise.race([exited, new Promise((done) => setTimeout(() => done("travou"), 12_000))]);
      if (code === "travou") spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      return code;
    },
  };
}
