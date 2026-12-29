/**
 * Abre a versão que acabou de ser compilada, sem passar pelo instalador: fecha a que estiver aberta, troca o
 * programa instalado e abre. Os dados ficam onde estão. Sem o NewzStudio instalado, abre a da compilação.
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const built = resolve(import.meta.dirname, "../src-tauri/target/release/newzstudio.exe");
const installed = join(process.env.LOCALAPPDATA ?? "", "NewzStudio", "newzstudio.exe");
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

/** Uma compilação de teste usa outro nome interno e abriria sem os dados da pessoa. */
const ready = existsSync(built) && readFileSync(built).includes("app.newzstudio.desktop");
const target = existsSync(installed) ? installed : built;
if (target === built && !ready) stop("Falta compilar: npm run app");

/** Só as cópias que este comando abre; outras, como as dos testes, ficam em paz. */
const running = () =>
  spawnSync("powershell", ["-NoProfile", "-Command", "Get-Process newzstudio -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Id)|$($_.Path)\" }"], { encoding: "utf8" })
    .stdout.split(/\r?\n/)
    .map((line) => line.split("|"))
    .filter(([, path]) => path && [built, installed].some((ours) => ours.toLowerCase() === path.toLowerCase()))
    .map(([id]) => id);

if (target === installed && ready && !readFileSync(built).equals(readFileSync(installed))) {
  const open = running();
  if (open.length > 0) {
    // Sem forçar: o aplicativo grava tudo antes de sair e avisa se houver um envio no meio.
    for (const id of open) spawnSync("taskkill", ["/PID", id], { stdio: "ignore" });
    const limit = Date.now() + 15_000;
    while (running().length > 0) {
      if (Date.now() > limit) stop("O NewzStudio continua aberto. Se houver um envio, espere terminar, feche e rode de novo.");
      await pause(300);
    }
  }
  copyFileSync(built, installed);
  console.log("Versão nova no lugar.");
}
spawn(target, [], { detached: true, stdio: "ignore" }).unref();
console.log("NewzStudio aberto.");
