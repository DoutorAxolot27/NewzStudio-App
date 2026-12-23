/**
 * Compila o aplicativo final. Sem isto, o Rust grava dentro do executável os caminhos deste computador,
 * com o nome de quem compilou.
 */
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const home = homedir();
const cargo = process.env.CARGO_HOME ?? join(home, ".cargo");
const rustup = process.env.RUSTUP_HOME ?? join(home, ".rustup");
const release = join(root, "src-tauri", "target", "release");
const app = join(release, process.platform === "win32" ? "newzstudio.exe" : "newzstudio");

// O Windows não troca um programa aberto. Melhor saber agora do que depois de minutos compilando.
if (existsSync(app)) {
  try {
    closeSync(openSync(app, "r+"));
  } catch {
    console.error("Feche o NewzStudio antes de compilar.");
    process.exit(1);
  }
}

// Da mais geral para a mais específica: quando duas servem, o compilador usa a última.
const hidden = [[home, "~"], [rustup, "rustup"], [cargo, "cargo"], [root, "newzstudio"]];
const flags = hidden.flatMap(([from, to]) => ["--remap-path-prefix", `${from}=${to}`]);
if (process.platform === "win32") flags.push("-C", "link-arg=/PDBALTPATH:%_PDB%");

const run = spawnSync(process.execPath, [join(root, "node_modules/@tauri-apps/cli/tauri.js"), "build", ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    PATH: [join(cargo, "bin"), process.env.PATH].join(process.platform === "win32" ? ";" : ":"),
    CARGO_ENCODED_RUSTFLAGS: flags.join("\x1f"),
  },
});
if (run.status !== 0) process.exit(run.status ?? 1);

/** Procura o caminho nos dois jeitos em que o Windows guarda texto. */
const leaks = (file) => {
  const data = readFileSync(file).toString("latin1").toLowerCase();
  const found = [home, root].flatMap((path) => [path, path.replaceAll("\\", "/"), path.replaceAll("\\", "\\\\")]);
  return found.filter((path) => {
    const text = path.toLowerCase();
    return data.includes(Buffer.from(text).toString("latin1")) || data.includes(Buffer.from(text, "utf16le").toString("latin1"));
  });
};
const files = [app];
if (!process.argv.includes("--no-bundle") && process.platform === "win32") {
  const folder = join(release, "bundle", "nsis");
  files.push(...readdirSync(folder).filter((name) => name.endsWith(".exe")).map((name) => join(folder, name)));
}
const bad = files.filter((file) => leaks(file).length > 0);
if (bad.length) {
  console.error(`\nEstes arquivos têm caminhos deste computador e não devem ser distribuídos:\n${bad.join("\n")}`);
  process.exit(1);
}
console.log(`\nPronto, sem caminhos deste computador:\n${files.join("\n")}`);
