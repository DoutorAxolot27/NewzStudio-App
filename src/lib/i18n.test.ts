import { parseSync } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { english, fromBackend } from "./backend";
import { formatDay, relativeDay, weekTitle } from "./dates";
import { en } from "./en";
import { language, plural, speak, t } from "./i18n";
import { formatLeft, formatSize, languages, tellMissing, videoLanguage, when } from "./publish";

const screens = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.*", "!../test.setup.ts"], {
  query: "?raw", import: "default", eager: true,
});
const backend = import.meta.glob<string>(["../../src-tauri/src/**/*.rs", "!**/fake.rs", "!**/tests.rs"], {
  query: "?raw", import: "default", eager: true,
});
const own = ["./en.ts", "./backend.ts", "./i18n.ts"];

/** Os textos que passam pela tradução em um arquivo, e os que ficaram de fora. */
function read(name: string, code: string) {
  const used: string[] = [];
  const loose: string[] = [];
  const choices = (node: any): any[] =>
    node.type === "ConditionalExpression" ? [...choices(node.consequent), ...choices(node.alternate)] : [node];
  const looks = (text: string) => /[à-úÀ-Ú]/.test(text) || (text in en && /[A-Z ]/.test(text));
  const walk = (node: any, seen: Set<any>): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((item) => walk(item, seen));
    const take = (value: any) =>
      choices(value).forEach((node) => {
        if (node.type === "TSAsExpression") node = node.expression;
        if (node.type !== "Literal" || typeof node.value !== "string") return;
        seen.add(node);
        used.push(node.value);
      });
    if (node.type === "CallExpression") {
      const called = node.callee.name;
      if (called === "t" || called === "rich") take(node.arguments[0]);
      if (called === "plural") node.arguments.slice(1).forEach(take);
    }
    // Listas prontas, com o tipo `Label`: o TypeScript garante que a tradução existe.
    if (node.type === "Property" && ["label", "hint"].includes(node.key.name) && !node.computed) take(node.value);
    if (node.type === "JSXText" && /\p{L}/u.test(node.value)) loose.push(node.value.trim());
    if (node.type === "Literal" && typeof node.value === "string" && !seen.has(node) && looks(node.value)) loose.push(node.value);
    if (node.type === "TemplateElement" && looks(node.value.cooked)) loose.push(node.value.cooked);
    for (const key in node) if (key !== "parent") walk(node[key], seen);
  };
  walk(parseSync(name, code).program, new Set());
  return { used, loose };
}

afterEach(() => speak("system"));

describe("textos em inglês", () => {
  const files = Object.entries(screens).filter(([name]) => !own.includes(name)).map(([name, code]) => ({ name, ...read(name, code) }));

  it("nenhum texto da tela fica sem passar pela tradução", () => {
    // Nomes próprios, iguais nos dois idiomas. “Português” é o nome da opção de idioma.
    const names = ["NewzStudio", "Ctrl K", "Português", "Studio", "Shorts"];
    const loose = files.flatMap(({ name, loose }) => loose.filter((text) => !names.includes(text)).map((text) => `${name}: ${text}`));
    expect(loose).toEqual([]);
  });

  it("não sobra tradução sem uso", () => {
    const used = new Set(files.flatMap((file) => file.used));
    expect(Object.keys(en).filter((text) => !used.has(text))).toEqual([]);
  });

  it("mantém o que é preenchido, os destaques e os links", () => {
    const parts = (text: string) => [...(text.match(/\{\w+\}/g) ?? []).sort(), ...(text.match(/[*[\]]/g) ?? [])];
    for (const [text, translated] of Object.entries(en)) expect(parts(translated), text).toEqual(parts(text));
  });

  it("todo aviso do backend tem tradução", () => {
    const missing: string[] = [];
    for (const [name, code] of Object.entries(backend)) {
      const real = code.split(/#\[cfg\(test\)\]\s*(?:pub(?:\(\w+\))? )?mod /)[0]!
        .replace(/^\s*\/\/.*$/gm, "")
        // O que é dito nos dois idiomas ali mesmo.
        .replace(/\bsay\(\s*"[^"]*",\s*"[^"]*",?\s*\)/g, "");
      const texts = [...real.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
        .map((found) => found[1]!.replace(/\\\r?\n\s*/g, ""))
        .filter((text) => /[à-úÀ-Ú]/.test(text) || /\p{L}+ \p{L}+ \p{L}+/u.test(text))
        .filter((text) => !/\b(SELECT|INSERT|UPDATE|DELETE|CREATE|WHERE|PRAGMA|NOT IN|IS NOT NULL|IS NULL)\b|<html|<style/.test(text));
      const labels = [...real.matchAll(/(?:NotFound\(|validate::(?:name|text|one_of)\([^"[]*)"([^"]+)"/g)].map((found) => found[1]!);
      for (const text of [...texts, ...labels]) {
        // Só aparecem dentro de “3 vídeos”, que tem tradução.
        if (text === "vídeo" || text === "vídeos") continue;
        const filled = text.replace(/\{[^}]*\}/g, "9");
        const translated = english(filled);
        if ((translated === filled && !["links", "tag"].includes(text)) || /[ãõç]|[à-ú]/.test(translated)) missing.push(`${name}: ${text}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("idioma", () => {
  it("segue o computador até a pessoa escolher", () => {
    expect(language()).toBe("pt");
    const system = pretend("de-DE");
    expect(language()).toBe("en");
    speak("pt");
    expect(t("Publicar")).toBe("Publicar");
    system();
    speak("en");
    expect(t("Publicar")).toBe("Publish");
  });

  it("escreve datas, tamanhos e listas em inglês", () => {
    speak("en");
    expect(relativeDay("2026-12-30", "2026-12-29")).toBe("tomorrow");
    expect(formatDay("2027-01-05", { day: "numeric", month: "long" })).toBe("January 5");
    expect(weekTitle("2026-12-27", "2027-01-02").replace(/\s/g, " ")).toBe("December 27, 2026 – January 2, 2027");
    expect(when("2027-01-05T21:00:00Z", "2026-12-29", "America/Sao_Paulo")).toBe("in 7 days at 18:00");
    expect(formatSize(1.5 * 1024 ** 3)).toBe("1.5 GB");
    expect(formatLeft(3_700)).toBe("1 h 2 min left");
    expect(plural(1, "vídeo", "vídeos")).toBe("1 video");
    expect(tellMissing([t("escolher o arquivo do vídeo"), t("conectar o canal ao YouTube")]))
      .toBe("You still need to choose the video file and connect the channel to YouTube");
    expect(languages().find((l) => l.id === "es")!.label).toBe("Spanish");
  });

  it("dá aos vídeos novos o idioma do computador", () => {
    expect(["pt-BR", "pt-PT", "en-GB", "es-MX", "zh-CN", "sv-SE"].map((id) => videoLanguage(id)))
      .toEqual(["pt-BR", "pt-PT", "en", "es", "zh-CN", "en"]);
  });

  it("traduz avisos que carregam outros avisos e não mexe em nomes", () => {
    const told = "O vídeo foi enviado, mas não entrou em “Aulas”: A playlist está cheia. “Curtos”: A playlist não existe mais.";
    expect(fromBackend(told)).toBe(told);
    speak("en");
    expect(fromBackend(told)).toBe(
      "The video was uploaded, but wasn't added to “Aulas”: The playlist is full. “Curtos”: The playlist no longer exists.",
    );
    expect(fromBackend("Sem conexão com o YouTube. Tentando de novo…")).toBe("No connection to YouTube. Trying again…");
    expect(fromBackend("O projeto não existe mais.")).toBe("This project no longer exists.");
    expect(fromBackend("Preencha o campo nome do projeto.")).toBe("Fill in the project name.");
    expect(fromBackend("O campo título aceita até 100 caracteres.")).toBe("The title can have up to 100 characters.");
    expect(fromBackend("Este canal tem 3 vídeos. Mova ou exclua antes de remover o canal."))
      .toBe("This channel has 3 videos. Move or delete them before removing the channel.");
    expect(fromBackend("“vídeos.mp4” está vazio.")).toBe("“vídeos.mp4” is empty.");
    expect(fromBackend("Este arquivo não pode ser importado: ele é de outro programa. Nada foi alterado."))
      .toBe("This file can't be imported: it's from another program. Nothing was changed.");
    expect(fromBackend("Este arquivo não pode ser importado: Data inválida. Nada foi alterado."))
      .toBe("This file can't be imported: Invalid date. Nothing was changed.");
    expect(fromBackend("Algo que só o Windows diz.")).toBe("Algo que só o Windows diz.");
  });
});

/** Troca o idioma do computador e devolve como desfazer. */
function pretend(value: string) {
  const before = navigator.language;
  const set = (value: string) => Object.defineProperty(navigator, "language", { value, configurable: true });
  set(value);
  return () => set(before);
}
