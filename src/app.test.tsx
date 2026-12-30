import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { en } from "./lib/en";
import { useStore } from "./lib/store";
import type { Connection, Copy, Preset, Settings, Snapshot, Trashed, Upload, Video } from "./lib/types";

const initial = useStore.getState();
const calls: { cmd: string; args: Record<string, unknown> }[] = [];
let fail: Record<string, unknown> = {};
let copies: Copy[] = [];
let trash: Trashed[] = [];
/** O que o banco devolve além do pedido, como o padrão do canal. */
let filled: Partial<Video> = {};
const handlers = new Map<string, number>();
/** Um aviso do backend, como o Tauri entrega. */
const emit = (event: string, payload: unknown) =>
  act(() => {
    const internals = (window as any).__TAURI_INTERNALS__;
    internals.runCallback(handlers.get(event), { event, id: 1, payload });
  });

const channel = (id: number, name: string, code: string) => ({
  id, name, code, color: "#31965e", role: "", description: "", profileId: 1,
});
const video = (over: Partial<Video>): Video => ({
  id: 1, title: "Criei um videogame", channelId: 1, projectId: null, stage: "ideia", format: "video",
  scheduledAt: null, idea: "", script: "", position: 0, description: "", tags: [], language: "pt-BR",
  category: "22", visibility: "private", madeForKids: null, synthetic: false, playlists: [], file: null, thumb: null,
  createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", ...over,
});
const wide = { width: 1920, height: 1080, seconds: 272, short: false };
const ready = (over: Partial<Video> = {}): Video =>
  video({ stage: "pronto", madeForKids: false, file: { name: "aula.mp4", size: 3_000_000, shape: wide }, ...over });
const upload = (over: Partial<Upload> = {}): Upload => ({
  id: 7, videoId: 1, title: "Criei um videogame", visibility: "private", publishAt: null, state: "enviando", sent: 0,
  total: 3_000_000, remoteId: null, remoteState: "", remotePrivacy: "", thumb: "", playlists: "", playlistsError: "", error: "",
  createdAt: "2026-12-01T00:00:00Z", finishedAt: null, ...over,
});
const connection: Connection = {
  channelId: 1, youtubeId: "UC1", title: "Canal Um no YouTube", avatar: "", status: "ok", playlists: false,
};
let connecting: Promise<unknown> | undefined;
let extra: Partial<Snapshot> = {};
let preferences: Partial<Settings> = {};
const snapshot = (videos: Video[] = []): Snapshot => ({
  profiles: [{ id: 1, alias: "Principal" }],
  channels: [channel(1, "Canal Um", "UM"), channel(2, "Canal Dois", "DO")],
  projects: [], videos, tasks: [], templates: [], presets: [], playlists: [],
  connections: [connection],
  uploads: [], google: { ready: true, builtIn: false },
  settings: { theme: "dark", weekStart: "sunday", planning: false, language: "pt", ...preferences },
  version: "0.2.5", ...extra,
});

function backend(videos: Video[] = []) {
  mockWindows("main");
  (window as any).__TAURI_INTERNALS__.convertFileSrc = (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`;
  mockIPC((cmd, args) => {
    if (cmd === "plugin:event|listen") {
      const { event, handler } = args as { event: string; handler: number };
      handlers.set(event, handler);
      return 1;
    }
    if (cmd.startsWith("plugin:")) return 1;
    const payload = (args ?? {}) as Record<string, any>;
    calls.push({ cmd, args: payload });
    if (fail[cmd]) throw fail[cmd];
    if (cmd === "load") return snapshot(videos);
    if (cmd === "settings_update") return { ...useStore.getState().settings, ...payload.patch };
    if (cmd === "copy_list") return copies;
    if (cmd === "copy_restore" || cmd === "data_import") return { videos: 1, projects: 0 };
    if (cmd === "video_create") return video({ ...payload.input, id: 50 });
    if (cmd === "video_update" || cmd === "file_measure") {
      return { ...useStore.getState().videos.find((v) => v.id === (payload.id ?? payload.videoId))!, ...payload.patch, ...filled };
    }
    if (cmd === "preset_save") {
      const { channelId, format, input, waiting } = payload;
      const mine = useStore.getState().videos.filter((v) => waiting && v.channelId === channelId);
      return { preset: { channelId, format, ...input }, videos: mine.map((v) => ({ ...v, ...filled })) };
    }
    if (cmd === "video_restore") return { video: ready({ id: payload.id }), tasks: [] };
    if (cmd === "trash_list") return trash;
    if (cmd === "channel_playlists") return [{ channelId: 1, id: "PL1", title: "Aulas" }];
    if (cmd === "channel_connect") return connecting;
    if (cmd === "google_credential") return { ready: true, builtIn: false };
    if (cmd === "file_videos") return [ready({ id: 60, title: "aula", madeForKids: null })];
    if (cmd === "file_attach") return ready();
    if (cmd === "file_preview") return "C:\\pasta\\aula.mp4";
    if (cmd === "video_move") return { video: video({ stage: payload.stage }), order: [payload.id] };
    return undefined;
  });
}
const sent = (cmd: string) => calls.filter((c) => c.cmd === cmd).map((c) => c.args);

beforeEach(() => {
  // O jsdom não implementa a abertura de <dialog>.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  Element.prototype.scrollIntoView = () => undefined;
  // Nem abre vídeos.
  HTMLMediaElement.prototype.load = () => undefined;
  useStore.setState(initial, true);
  calls.length = 0;
  fail = {};
  copies = [];
  trash = [];
  filled = {};
  extra = {};
  preferences = {};
  handlers.clear();
});
afterEach(() => {
  cleanup();
  clearMocks();
});

describe("aplicativo", () => {
  it("mostra o motivo quando os dados não abrem e permite tentar de novo", async () => {
    backend();
    fail.load = { code: "unavailable", message: "Arquivo ocupado." };
    render(<App />);
    expect(await screen.findByText("Arquivo ocupado.")).toBeTruthy();
    fail = {};
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("navigation", { name: "Principal" })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("abre todas as telas sem erro", async () => {
    backend([video({ scheduledAt: new Date().toISOString() }), video({ id: 2, stage: "pronto" })]);
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    const simple = ["Canais", "Publicar", "Calendário", "Visão geral", "Ideias", "Configurações"];
    expect(nav.getAllByRole("button").map((b) => b.textContent).filter((t) => !t!.startsWith("Buscar"))).toEqual(simple);
    for (const name of simple) {
      await userEvent.click(nav.getByRole("button", { name }));
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    }
    act(() => useStore.setState((s) => ({ settings: { ...s.settings, planning: true } })));
    for (const name of ["Produção", "Projetos", "Visão geral"]) {
      await userEvent.click(nav.getByRole("button", { name }));
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    }
    act(() => useStore.setState({ view: "producao" }));
  });

  it("troca de idioma em Configurações, sem precisar abrir de novo", async () => {
    backend([video({ title: "My game", scheduledAt: new Date().toISOString() }), ready({ id: 2, title: "My lesson" })]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Configurações" }));
    expect(document.documentElement.lang).toBe("pt-BR");
    expect(sent("language_use").at(-1)).toEqual({ language: "pt", videos: "pt-BR" });
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(sent("settings_update")).toEqual([{ patch: { language: "en" } }]);
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("en-US");
    expect(sent("language_use").at(-1)).toEqual({ language: "en", videos: "pt-BR" });

    // Nenhuma tela mostra um texto que tem tradução, nem uma palavra com acento.
    const leftovers = () => {
      const texts: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) texts.push(walker.currentNode.textContent!);
      for (const element of document.querySelectorAll("*")) {
        for (const name of ["aria-label", "title", "placeholder", "alt", "aria-roledescription"]) texts.push(element.getAttribute(name) ?? "");
      }
      const same = (text: string) => (en as Record<string, string>)[text] === text;
      return texts.map((text) => text.trim()).filter((text) => text && text !== "Português" && !same(text))
        .filter((text) => text in en || /[à-úÀ-Ú]/.test(text));
    };
    act(() => useStore.setState((s) => ({
      settings: { ...s.settings, planning: true },
      channels: s.channels.map((c) => ({ ...c, name: `Channel ${c.id}` })),
      profiles: [{ id: 1, alias: "Main" }],
    })));
    for (const view of ["canais", "publicar", "calendario", "inicio", "ideias", "producao", "projetos", "configuracoes"] as const) {
      act(() => useStore.setState({ view }));
      expect(leftovers(), view).toEqual([]);
    }
    for (const editing of [1, 2]) {
      act(() => useStore.setState({ editing }));
      await screen.findByRole("textbox", { name: "Title" });
      expect(leftovers(), `video ${editing}`).toEqual([]);
    }
  });

  it("mostra em inglês o aviso que o backend escreveu em português", async () => {
    preferences = { language: "en" };
    fail.load = { code: "unavailable", message: "Não foi possível abrir os dados do NewzStudio. Outro programa está usando o arquivo." };
    backend();
    Object.defineProperty(navigator, "language", { value: "en-US", configurable: true });
    render(<App />);
    expect(await screen.findByText("NewzStudio's data couldn't be opened. Another program is using the file.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    Object.defineProperty(navigator, "language", { value: "pt-BR", configurable: true });
  });

  it("cria um vídeo com Ctrl+N e abre o editor", async () => {
    backend();
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    await userEvent.keyboard("{Control>}n{/Control}");
    await userEvent.type(screen.getByRole("textbox", { name: /Título/ }), "Como funciona o NES");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Canal Dois" }));
    await userEvent.click(screen.getByRole("button", { name: "Criar vídeo" }));
    await waitFor(() => expect(useStore.getState().editing).toBe(50));
    expect(sent("video_create")).toEqual([
      { input: { title: "Como funciona o NES", channelId: 2, projectId: null, stage: "pronto", format: "video", scheduledAt: null } },
    ]);
  });
});

describe("editor", () => {
  async function open(over: Partial<Video> = {}) {
    preferences = { planning: true };
    backend([video(over)]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    return screen.findByRole("textbox", { name: "Título" });
  }

  it("agrupa a digitação em uma gravação só", async () => {
    await open();
    await userEvent.type(screen.getByRole("textbox", { name: /Roteiro/ }), "Cena um");
    expect(sent("video_update")).toEqual([]);
    await screen.findByText("Salvo", {}, { timeout: 2000 });
    expect(sent("video_update")).toEqual([{ id: 1, patch: { script: "Cena um" } }]);
  });

  it("grava o que falta ao fechar", async () => {
    await open();
    await userEvent.type(screen.getByRole("textbox", { name: /Ideia/ }), "Gancho");
    await userEvent.click(screen.getAllByRole("button", { name: "Fechar" }).at(-1)!);
    await waitFor(() => expect(sent("video_update")).toEqual([{ id: 1, patch: { idea: "Gancho" } }]));
    await waitFor(() => expect(useStore.getState().editing).toBeNull());
  });

  it("nunca grava título vazio e devolve o anterior", async () => {
    const title = await open();
    await userEvent.clear(title);
    await userEvent.tab();
    expect((title as HTMLTextAreaElement).value).toBe("Criei um videogame");
    await new Promise((done) => setTimeout(done, 700));
    expect(sent("video_update")).toEqual([]);
  });

  it("avisa quando não consegue salvar e tenta de novo com o texto inteiro", async () => {
    await open();
    fail.video_update = { code: "database", message: "Disco cheio." };
    const script = screen.getByRole("textbox", { name: /Roteiro/ });
    await userEvent.type(script, "abc");
    await screen.findByText("Não salvo", {}, { timeout: 2000 });
    expect(screen.getByText("Disco cheio.")).toBeTruthy();
    fail = {};
    await userEvent.type(screen.getByRole("textbox", { name: /Ideia/ }), "x");
    await screen.findByText("Salvo", {}, { timeout: 2000 });
    expect(sent("video_update").at(-1)).toEqual({ id: 1, patch: { script: "abc", idea: "x" } });
    expect((script as HTMLTextAreaElement).value).toBe("abc");
  });

  it("não perde o horário digitado logo depois da data", async () => {
    await open({ stage: "pronto" });
    const day = screen.getByLabelText("Dia");
    fireEvent.change(day, { target: { value: "2030-05-10" } });
    fireEvent.blur(day);
    const time = screen.getByLabelText("Horário");
    fireEvent.change(time, { target: { value: "20:15" } });
    fireEvent.blur(time);
    await waitFor(() =>
      expect(sent("video_update").at(-1)).toEqual({ id: 1, patch: { scheduledAt: "2030-05-10T23:15:00Z" } }));
    await waitFor(() => expect(useStore.getState().videos[0]!.scheduledAt).toBe("2030-05-10T23:15:00Z"));
    expect((time as HTMLInputElement).value).toBe("20:15");
  });

  it("grava o horário mesmo fechando sem sair do campo", async () => {
    await open({ stage: "pronto" });
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "2030-05-10" } });
    fireEvent.change(screen.getByLabelText("Horário"), { target: { value: "07:30" } });
    act(() => useStore.setState({ editing: null }));
    await waitFor(() =>
      expect(sent("video_update")).toEqual([{ id: 1, patch: { scheduledAt: "2030-05-10T10:30:00Z" } }]));
  });

  it("não grava uma data que foi apagada antes da hora", async () => {
    await open({ stage: "pronto" });
    const day = screen.getByLabelText("Dia");
    fireEvent.change(day, { target: { value: "2030-05-10" } });
    fireEvent.change(day, { target: { value: "" } });
    fireEvent.blur(day);
    await new Promise((done) => setTimeout(done, 700));
    expect(sent("video_update")).toEqual([]);
  });

  it("ignora data incompleta ou fora do limite", async () => {
    await open({ stage: "pronto" });
    const day = screen.getByLabelText("Dia") as HTMLInputElement;
    fireEvent.change(day, { target: { value: "0002-05-10" } });
    fireEvent.blur(day);
    await waitFor(() => expect(day.value).toBe(""));
    expect(sent("video_update")).toEqual([]);
  });

  it("muda de etapa", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Gravação" }));
    expect(sent("video_move")).toEqual([{ id: 1, stage: "gravacao", before: null }]);
    expect(useStore.getState().videos[0]!.stage).toBe("gravacao");
  });
});

describe("busca", () => {
  const openSearch = async () => {
    backend([
      video({ title: "Ação no Minecraft" }),
      video({ id: 2, title: "Bastidores", script: "Começa com a ação do mapa." }),
    ]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    await userEvent.keyboard("{Control>}k{/Control}");
    return screen.findByRole("combobox", { name: "Buscar vídeos" });
  };

  it("abre com Ctrl+K e leva ao vídeo escolhido pelo teclado", async () => {
    const input = await openSearch();
    await userEvent.type(input, "ACAO");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    expect(screen.getAllByRole("option")[1]!.textContent).toContain("Roteiro: Começa com a ação do mapa.");
    await userEvent.type(input, "{ArrowDown}{Enter}");
    expect(useStore.getState().editing).toBe(2);
    await waitFor(() => expect(useStore.getState().searching).toBe(false));
  });

  it("diz quando não encontra e não abre nada", async () => {
    const input = await openSearch();
    await userEvent.type(input, "zzz{Enter}");
    expect(await screen.findByText(/Nada encontrado/)).toBeTruthy();
    expect(useStore.getState().editing).toBeNull();
  });

  it("não abre por cima de outra janela", async () => {
    backend([video({})]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    await screen.findByRole("textbox", { name: "Título" });
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(useStore.getState().searching).toBe(false);
  });
});

describe("cópias de segurança", () => {
  const copy = (over: Partial<Copy> = {}): Copy => ({
    name: "2026-12-01T12-00-00Z-diaria.db", kind: "diaria", createdAt: "2026-12-01T12:00:00Z", videos: 3, ...over,
  });

  it("faz a cópia do dia ao abrir e avisa se falhar", async () => {
    backend();
    fail.copy_daily = { code: "file", message: "Disco cheio." };
    render(<App />);
    expect(await screen.findByText("A cópia de segurança de hoje não foi feita. Disco cheio.")).toBeTruthy();
    expect(sent("copy_daily")).toHaveLength(1);
  });

  it("restaura só depois de confirmar e recarrega tudo", async () => {
    backend();
    copies = [copy(), copy({ name: "ruim", videos: null })];
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ view: "configuracoes" }));
    const restore = await screen.findByRole("button", { name: /Restaurar a cópia de/ });
    expect(screen.getByText("Estragada")).toBeTruthy();
    await userEvent.click(restore);
    expect(sent("copy_restore")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    expect(await screen.findByText("Cópia restaurada: 1 vídeo e 0 projetos.")).toBeTruthy();
    expect(sent("copy_restore")).toEqual([{ name: "2026-12-01T12-00-00Z-diaria.db" }]);
    expect(sent("load")).toHaveLength(2);
  });

  it("apaga uma cópia só depois de confirmar", async () => {
    backend();
    copies = [copy(), copy({ name: "ruim", videos: null })];
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ view: "configuracoes" }));
    await userEvent.click((await screen.findAllByRole("button", { name: /Apagar a cópia de/ }))[1]!);
    expect(sent("copy_delete")).toEqual([]);
    copies = copies.slice(0, 1);
    await userEvent.click(screen.getByRole("button", { name: "Apagar cópia" }));
    expect(sent("copy_delete")).toEqual([{ name: "ruim" }]);
    await waitFor(() => expect(screen.queryByText("Estragada")).toBeNull());
  });

  it("oferece as cópias quando os dados não abrem", async () => {
    backend();
    copies = [copy()];
    fail.load = { code: "unavailable", message: "Arquivo estragado." };
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Restaurar a cópia de/ }));
    fail = {};
    await userEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    expect(await screen.findByRole("navigation", { name: "Principal" })).toBeTruthy();
  });

  it("mostra o motivo quando recusa um arquivo importado", async () => {
    backend([video({})]);
    fail.data_import = { code: "invalid", message: "Este arquivo não pode ser importado." };
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ view: "configuracoes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Importar" }));
    await userEvent.click(screen.getByRole("button", { name: "Escolher arquivo" }));
    expect(await screen.findByText("Este arquivo não pode ser importado.")).toBeTruthy();
    expect(useStore.getState().videos).toHaveLength(1);
    expect(sent("load")).toHaveLength(1);
  });
});

it("reordena canais pelo teclado e desfaz se o banco recusar", async () => {
  backend();
  render(<App />);
  await screen.findByRole("navigation", { name: "Principal" });
  act(() => useStore.setState({ view: "canais" }));
  const names = () => useStore.getState().channels.map((c) => c.name);
  const grip = await screen.findByRole("button", { name: "Mudar a ordem de Canal Um" });
  fireEvent.keyDown(grip, { key: "ArrowUp" });
  expect(names()).toEqual(["Canal Um", "Canal Dois"]);
  fireEvent.keyDown(grip, { key: "ArrowDown" });
  expect(names()).toEqual(["Canal Dois", "Canal Um"]);
  await waitFor(() => expect(sent("channel_reorder")).toEqual([{ ids: [2, 1] }]));
  expect(screen.getByText("Canal Um foi para a posição 2 de 2.")).toBeTruthy();
  fail.channel_reorder = { code: "conflict", message: "A lista de canais mudou." };
  fireEvent.keyDown(screen.getByRole("button", { name: "Mudar a ordem de Canal Dois" }), { key: "ArrowDown" });
  expect(await screen.findByText("A lista de canais mudou.")).toBeTruthy();
  await waitFor(() => expect(names()).toEqual(["Canal Um", "Canal Dois"]));
});

describe("publicar", () => {
  async function editing(over: Partial<Video> = {}) {
    backend([ready(over)]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    return screen.findByRole("button", { name: "Enviar" }) as Promise<HTMLButtonElement>;
  }

  it("pede para conectar primeiro e avisa quando o canal escolhido não está conectado", async () => {
    extra = { channels: [], connections: [] };
    backend();
    render(<App />);
    const start = within(await screen.findByRole("region", { name: "Começar" }));
    expect(start.getByRole("button", { name: "Conectar canal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Escolher vídeo" })).toBeNull();
    act(() => useStore.setState({ channels: [channel(1, "Canal Um", "UM"), channel(2, "Canal Dois", "DO")], connections: [connection] }));
    expect(screen.getByRole("button", { name: "Escolher vídeo" })).toBeTruthy();
    expect(screen.queryByText(/ainda não está conectado/)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Canal Dois" }));
    expect(screen.getByText(/“Canal Dois” ainda não está conectado/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(useStore.getState().connecting).toEqual({ channelId: 2 });
  });

  it("mostra a foto do canal conectado e a sigla dos outros", async () => {
    const avatar = "data:image/png;base64,AAAA";
    extra = { connections: [{ ...connection, avatar }] };
    backend();
    const { container } = render(<App />);
    await screen.findByRole("radio", { name: "Canal Dois" });
    const badges = [...container.querySelectorAll(".intake .badge")];
    expect(badges).toHaveLength(2);
    expect(badges[0]?.querySelector("img")?.getAttribute("src")).toBe(avatar);
    expect(badges[0]?.textContent).toBe("");
    expect(badges[1]?.querySelector("img")).toBeNull();
    expect(badges[1]?.textContent).not.toBe("");
  });

  it("cria o vídeo no canal escolhido e abre para preencher", async () => {
    backend();
    render(<App />);
    await userEvent.click(await screen.findByRole("radio", { name: "Canal Dois" }));
    await userEvent.click(screen.getByRole("button", { name: "Escolher vídeo" }));
    await waitFor(() => expect(useStore.getState().editing).toBe(60));
    expect(sent("file_videos")).toEqual([{ channelId: 2, drop: false }]);
  });

  it("só libera o envio com tudo respondido e diz o que falta", async () => {
    const send = await editing({ madeForKids: null });
    expect(send.disabled).toBe(true);
    expect(screen.getByText("Falta responder se é para crianças.")).toBeTruthy();
    const kids = within(screen.getByRole("group", { name: "Este vídeo é feito para crianças?" }));
    expect(kids.getAllByRole("radio").some((r) => (r as HTMLInputElement).checked)).toBe(false);
    await userEvent.click(kids.getByRole("radio", { name: "Não" }));
    expect(sent("video_update")).toEqual([{ id: 1, patch: { madeForKids: false } }]);
    expect(send.disabled).toBe(false);
    await userEvent.click(screen.getByRole("radio", { name: "Agendado" }));
    expect(send.disabled).toBe(true);
    expect(screen.getByText("Falta escolher o dia e o horário.")).toBeTruthy();
  });

  it("confirma antes de enviar e manda o que estava na tela", async () => {
    const send = await editing();
    await userEvent.type(screen.getByRole("textbox", { name: "Título" }), " 2");
    await userEvent.click(send);
    const dialog = within(await screen.findByRole("dialog", { name: "Enviar ao YouTube" }));
    // O título recém-digitado foi gravado antes de abrir a conferência.
    expect(sent("video_update")).toEqual([{ id: 1, patch: { title: "Criei um videogame 2" } }]);
    expect(dialog.getByText("Canal Um no YouTube")).toBeTruthy();
    expect(dialog.getByText("Criei um videogame 2")).toBeTruthy();
    expect(sent("upload_create")).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Enviar como privado" }));
    expect(sent("upload_create")).toEqual([{
      videoId: 1,
      seen: {
        title: "Criei um videogame 2", channelId: 1, visibility: "private", scheduledAt: null, madeForKids: false,
        playlists: [], file: "aula.mp4",
      },
    }]);
    // Depois de confirmado, nada mais muda por aqui.
    emit("envio-mudou", { uploads: [upload({ state: "fila" })], connections: [connection], video: null });
    expect(await screen.findAllByText("Esperando a vez")).toHaveLength(2);
    expect((screen.getByRole("textbox", { name: "Título" }) as HTMLTextAreaElement).readOnly).toBe(true);
    expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
  });

  it("avisa com todas as letras quando o vídeo vai ficar público", async () => {
    await userEvent.click(await editing({ visibility: "public" }));
    expect(await screen.findByText(/Qualquer pessoa vai poder ver/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar e publicar" })).toBeTruthy();
    fail.upload_create = { code: "conflict", message: "O vídeo mudou depois da confirmação." };
    await userEvent.click(screen.getByRole("button", { name: "Enviar e publicar" }));
    expect(await screen.findByText("O vídeo mudou depois da confirmação.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Enviar ao YouTube" })).toBeTruthy();
  });

  it("acompanha o envio em qualquer tela", async () => {
    extra = { uploads: [upload()] };
    backend([ready()]);
    render(<App />);
    const nav = await screen.findByRole("navigation", { name: "Principal" });
    emit("envio-andamento", { id: 7, sent: 1_500_000, total: 3_000_000, rate: 10_000, note: "" });
    expect(within(nav).getByText("50%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("1,4 MB de 2,9 MB, faltam 3 min")).toBeTruthy();
    emit("envio-andamento", { id: 7, sent: 1_500_000, total: 3_000_000, rate: 0, note: "Sem conexão com o YouTube. Tentando de novo…" });
    expect(screen.getByText(/Sem conexão/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Pausar envio" }));
    expect(sent("upload_pause")).toEqual([{ id: 7 }]);
    const news = (over: Partial<Upload>, stage: Video["stage"]) =>
      emit("envio-mudou", { uploads: [upload(over)], connections: [connection], video: ready({ stage, title: "Não vale" }) });
    news({ state: "pausado", sent: 1_500_000 }, "pronto");
    expect(within(nav).queryByText("50%")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(sent("upload_resume")).toEqual([{ id: 7 }]);
    news({ state: "enviando", sent: 1_500_000 }, "pronto");
    expect((screen.getByRole("button", { name: "Pausar envio" }) as HTMLButtonElement).disabled).toBe(false);

    news({ state: "enviado", remoteId: "abc", remoteState: "pronto", remotePrivacy: "private" }, "enviado");
    expect(screen.getByText("No YouTube, privado")).toBeTruthy();
    expect(useStore.getState().videos[0]).toMatchObject({ stage: "enviado", title: "Criei um videogame" });
    await userEvent.click(screen.getByRole("button", { name: "Ver" }));
    expect(sent("upload_open")).toEqual([{ id: 7, page: "watch" }]);
  });

  it("só cancela depois de perguntar", async () => {
    extra = { uploads: [upload()] };
    backend([ready()]);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar envio" }));
    expect(sent("upload_cancel")).toEqual([]);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar envio" }));
    expect(sent("upload_cancel")).toEqual([{ id: 7 }]);
  });

  it("um aviso que chega durante a leitura não é perdido", async () => {
    extra = { uploads: [upload({ state: "enviando" })] };
    backend([ready()]);
    render(<App />);
    await waitFor(() => expect(handlers.has("envio-mudou")).toBe(true));
    emit("envio-mudou", { uploads: [upload({ state: "pausado", error: "O aplicativo foi fechado antes do fim." })], connections: [], video: null });
    expect(await screen.findByText("O aplicativo foi fechado antes do fim.")).toBeTruthy();
  });
});

describe("excluir e recuperar", () => {
  it("vai para a lixeira com um clique e volta com outro", async () => {
    backend([ready()]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Título" }), "!");
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    // O que estava sendo digitado é gravado antes: ao recuperar, volta tudo.
    await waitFor(() => expect(sent("video_delete")).toEqual([{ id: 1 }]));
    expect(sent("video_update")).toEqual([{ id: 1, patch: { title: "Criei um videogame!" } }]);
    expect(await screen.findByText("“Criei um videogame!” foi para a lixeira.")).toBeTruthy();
    await waitFor(() => expect(useStore.getState()).toMatchObject({ editing: null, videos: [] }));
    // O jsdom não abre popovers, então o aviso conta como escondido.
    await userEvent.click(screen.getByRole("button", { name: "Desfazer", hidden: true }));
    expect(sent("video_restore")).toEqual([{ id: 1 }]);
    await waitFor(() => expect(useStore.getState().videos).toHaveLength(1));
    expect(screen.queryByText(/foi para a lixeira/)).toBeNull();
  });

  it("a lista também exclui, e a recusa do banco não some com o vídeo", async () => {
    backend([ready()]);
    fail.video_delete = { code: "conflict", message: "Este vídeo está na fila de envio." };
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Criei um videogame" }));
    expect(await screen.findByText("Este vídeo está na fila de envio.")).toBeTruthy();
    expect(useStore.getState().videos).toHaveLength(1);
  });

  it("a lixeira recupera na hora e só apaga de vez depois de perguntar", async () => {
    trash = [
      { id: 8, channelId: 1, title: "Receita", deletedAt: new Date().toISOString(), uploadId: null },
      { id: 9, channelId: 2, title: "Viagem", deletedAt: new Date().toISOString(), uploadId: null },
    ];
    backend();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Lixeira" }));
    await screen.findAllByText("Excluído hoje");
    trash = trash.slice(1);
    await userEvent.click(screen.getByRole("button", { name: "Recuperar Receita" }));
    expect(sent("video_restore")).toEqual([{ id: 8 }]);
    await waitFor(() => expect(screen.queryByText("Receita")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Apagar Viagem de vez" }));
    expect(sent("trash_empty")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(screen.getByRole("button", { name: "Esvaziar lixeira" }));
    trash = [];
    await userEvent.click(screen.getAllByRole("button", { name: "Apagar de vez" }).at(-1)!);
    expect(sent("trash_empty")).toEqual([{ id: null }]);
    expect(await screen.findByText("A lixeira está vazia")).toBeTruthy();
  });
});

it("diz que o vídeo excluído continua no YouTube e leva até lá", async () => {
  extra = { uploads: [upload({ state: "enviado", remoteId: "x", remoteState: "pronto" })] };
  trash = [
    { id: 1, channelId: 1, title: "Receita", deletedAt: new Date().toISOString(), uploadId: 7 },
    { id: 2, channelId: 1, title: "Viagem", deletedAt: new Date().toISOString(), uploadId: null },
  ];
  backend([ready({ stage: "enviado" })]);
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Excluir Criei um videogame daqui" }));
  expect(await screen.findByText("“Criei um videogame” foi para a lixeira. No YouTube, ele continua.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Lixeira" }));
  expect(await screen.findByText("Excluído hoje, mas continua no YouTube")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Abrir Viagem no YouTube Studio" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Abrir Receita no YouTube Studio" }));
  expect(sent("upload_open")).toEqual([{ id: 7, page: "studio" }]);
});

describe("telas simples", () => {
  it("de um canal conectado, um clique leva a publicar nele", async () => {
    extra = { connections: [connection, { ...connection, channelId: 2, youtubeId: "UC2" }] };
    backend();
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    await userEvent.click(nav.getByRole("button", { name: "Canais" }));
    await userEvent.click(screen.getByRole("button", { name: "Publicar em Canal Dois" }));
    expect(((await screen.findByRole("radio", { name: "Canal Dois" })) as HTMLInputElement).checked).toBe(true);
  });

  it("as configurações não falam de credencial, fuso nem planejamento", async () => {
    backend();
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    await userEvent.click(nav.getByRole("button", { name: "Configurações" }));
    expect(screen.queryByText(/credencial/i)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /Mostrar roteiro/ })).toBeNull();
    // Quem já usava o planejamento continua com ele e pode desligar.
    act(() => useStore.setState((s) => ({ settings: { ...s.settings, planning: true } })));
    expect(screen.getByRole("checkbox", { name: /Mostrar roteiro/ })).toBeTruthy();
  });

  it("a grade das semanas só aparece quando há canais para comparar", async () => {
    backend();
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    await userEvent.click(nav.getByRole("button", { name: "Visão geral" }));
    expect(screen.getByRole("region", { name: "Próximas quatro semanas" })).toBeTruthy();
    act(() => useStore.setState((s) => ({ channels: s.channels.slice(0, 1) })));
    expect(screen.queryByRole("region", { name: "Próximas quatro semanas" })).toBeNull();
  });

  it("uma ideia gravada vai para Publicar", async () => {
    backend([video({})]);
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    await userEvent.click(nav.getByRole("button", { name: "Ideias" }));
    await userEvent.click(screen.getByRole("button", { name: /Já gravei/ }));
    expect(sent("video_move")).toMatchObject([{ id: 1, stage: "pronto" }]);
    expect(useStore.getState().editing).toBe(1);
  });
});

describe("padrão do canal", () => {
  const preset: Preset = {
    channelId: 1, format: "video", titleStart: "AULA |", titleEnd: "", description: "Inscreva-se!", tags: [], category: "27",
    language: "pt-BR", visibility: "private", madeForKids: false, playlists: [], times: ["09:30"],
  };
  async function open(over: Partial<Video> = {}) {
    backend([ready(over)]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    return (await screen.findByRole("textbox", { name: "Título" })) as HTMLTextAreaElement;
  }

  it("salva os dois tipos e atualiza o vídeo aberto sem mexer no que está sendo escrito", async () => {
    const title = await open();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Padrão do canal" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Padrão do canal" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Começo do título" }), "AULA |");
    expect(dialog.getByText("AULA | Nome do vídeo")).toBeTruthy();
    await userEvent.click(dialog.getByRole("button", { name: "Horário" }));
    await userEvent.click(dialog.getByRole("radio", { name: "Short" }));
    expect((dialog.getByRole("textbox", { name: "Começo do título" }) as HTMLInputElement).value).toBe("");
    await userEvent.type(dialog.getByRole("textbox", { name: "Fim do título" }), "#shorts");
    filled = { title: "AULA | Criei um videogame", description: "Inscreva-se!" };
    await userEvent.click(dialog.getByRole("button", { name: "Salvar padrão" }));
    await waitFor(() => expect(sent("preset_save")).toHaveLength(2));
    expect(sent("preset_save")[0]).toMatchObject({
      channelId: 1, format: "video", waiting: true, input: { titleStart: "AULA |", times: ["12:00"], madeForKids: null },
    });
    expect(sent("preset_save")[1]).toMatchObject({ format: "short", input: { titleStart: "", titleEnd: "#shorts" } });
    await waitFor(() => expect(title.value).toBe("AULA | Criei um videogame"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Padrão do canal" })).toBeNull());
    expect(useStore.getState().presetting).toBeNull();
    expect((screen.getByRole("textbox", { name: "Descrição" }) as HTMLTextAreaElement).value).toBe("Inscreva-se!");
  });

  it("não salva um começo e fim que não cabem", async () => {
    await open();
    act(() => useStore.setState({ presetting: { channelId: 1, format: "video" } }));
    const dialog = within(await screen.findByRole("dialog", { name: "Padrão do canal" }));
    fireEvent.change(dialog.getByRole("textbox", { name: "Começo do título" }), { target: { value: "x".repeat(40) } });
    fireEvent.change(dialog.getByRole("textbox", { name: "Fim do título" }), { target: { value: "y".repeat(21) } });
    expect(dialog.getByText(/somam até 60/)).toBeTruthy();
    expect((dialog.getByRole("button", { name: "Salvar padrão" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("trocar para Short traz o padrão dele, mas o texto digitado fica", async () => {
    const title = await open();
    const description = screen.getByRole("textbox", { name: "Descrição" }) as HTMLTextAreaElement;
    let answer = () => undefined as void;
    filled = { title: "Criei um videogame #shorts", description: "Padrão" };
    const invoke = (window as any).__TAURI_INTERNALS__.invoke;
    (window as any).__TAURI_INTERNALS__.invoke = async (cmd: string, args: any, options: unknown) => {
      if (args?.patch?.format) await new Promise<void>((done) => { answer = done; });
      return invoke(cmd, args, options);
    };
    await userEvent.click(screen.getByRole("radio", { name: "Short" }));
    await userEvent.type(description, "Minha");
    act(() => answer());
    await waitFor(() => expect(title.value).toBe("Criei um videogame #shorts"));
    expect(description.value).toBe("Minha");
    expect(screen.getByText(/Este arquivo está deitado/)).toBeTruthy();
    filled = {};
    await screen.findByText("Salvo", {}, { timeout: 2000 });
    expect(sent("video_update").at(-1)).toEqual({ id: 1, patch: { description: "Minha" } });
    await waitFor(() => expect(useStore.getState().videos[0]!.description).toBe("Minha"));
  });

  it("um clique agenda no próximo horário livre", async () => {
    extra = { presets: [preset] };
    await open();
    const slots = within(screen.getByRole("group", { name: "Agendar para" })).getAllByRole("button").slice(1);
    expect(slots).toHaveLength(4);
    expect(slots.every((slot) => slot.textContent!.endsWith("09:30"))).toBe(true);
    await userEvent.click(slots[1]!);
    const { patch } = sent("video_update").at(-1) as { patch: { visibility: string; scheduledAt: string } };
    expect(patch.visibility).toBe("scheduled");
    expect(patch.scheduledAt).toMatch(/T12:30:00Z$/);
    expect(slots[1]!.getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByLabelText("Horário") as HTMLInputElement).value).toBe("09:30");
    expect(screen.getByText("Tudo pronto para enviar.")).toBeTruthy();
  });

  it("mostra no novo vídeo como o título vai ficar", async () => {
    extra = { presets: [preset] };
    backend();
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    await userEvent.keyboard("{Control>}n{/Control}");
    await userEvent.type(screen.getByRole("textbox", { name: /Título/ }), "Frações");
    expect(screen.getByText("Vai ficar “AULA | Frações”")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Short" }));
    expect(screen.queryByText(/Vai ficar/)).toBeNull();
  });
});

describe("Shorts, playlists e tela final", () => {
  it("separa Shorts de vídeos longos", async () => {
    const tall = { width: 1080, height: 1920, seconds: 45, short: true };
    backend([ready(), ready({ id: 2, title: "Curtinho", format: "short", file: { name: "c.mp4", size: 5, shape: tall } })]);
    render(<App />);
    await userEvent.click(await screen.findByRole("radio", { name: "Shorts (1)" }));
    expect(screen.queryByText("Criei um videogame")).toBeNull();
    expect(screen.getByText("Curtinho")).toBeTruthy();
    expect(screen.getByText("0:45")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Vídeos longos (1)" }));
    expect(screen.getByText("Criei um videogame")).toBeTruthy();
    expect(screen.queryByText("Curtinho")).toBeNull();
  });

  async function editing() {
    backend([ready()]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    act(() => useStore.setState({ editing: 1 }));
    return within(await screen.findByRole("group", { name: "Playlists" }));
  }

  it("a permissão que faltou pode ser dada depois, pelo próprio campo", async () => {
    const field = await editing();
    await userEvent.click(field.getByRole("button", { name: "Permitir playlists" }));
    const allowed = { ...connection, playlists: true };
    connecting = Promise.resolve({
      id: 1, channels: snapshot().channels, connections: [allowed], playlists: [{ channelId: 1, id: "PL1", title: "Aulas" }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Abrir a página do Google" }));
    expect(sent("channel_connect")).toEqual([{ channelId: 1 }]);
    await userEvent.click(await field.findByRole("checkbox", { name: "Aulas" }));
    expect(sent("video_update").at(-1)).toEqual({ id: 1, patch: { playlists: ["PL1"] } });
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Enviar ao YouTube" }));
    expect(dialog.getByText("Aulas")).toBeTruthy();
    expect(dialog.getByText("Não é feito para crianças")).toBeTruthy();
  });

  it("uma playlist apagada no YouTube ainda pode ser desmarcada", async () => {
    extra = { connections: [{ ...connection, playlists: true }] };
    const field = await editing();
    act(() => useStore.setState((s) => ({ videos: s.videos.map((v) => ({ ...v, playlists: ["PLx"] })) })));
    await userEvent.click(field.getByRole("checkbox", { name: "Playlist que saiu do canal" }));
    expect(sent("video_update").at(-1)).toEqual({ id: 1, patch: { playlists: [] } });
    await userEvent.click(field.getByRole("button", { name: "Atualizar" }));
    expect(await field.findByRole("checkbox", { name: "Aulas" })).toBeTruthy();
  });

  it("depois do envio, leva à tela final e repete o que falhou", async () => {
    extra = {
      uploads: [upload({ state: "enviado", remoteId: "x", remoteState: "pronto", playlists: "falhou", playlistsError: "Não entrou em “Aulas”." })],
    };
    backend([ready({ stage: "enviado" })]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    expect(screen.getByText("Não entrou em “Aulas”.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Repetir playlists" }));
    expect(sent("upload_retry")).toEqual([{ id: 7 }]);
    act(() => useStore.setState({ editing: 1 }));
    await userEvent.click(await screen.findByRole("button", { name: "Como colocar" }));
    await userEvent.click(screen.getByRole("button", { name: "Abrir no YouTube Studio" }));
    expect(sent("upload_open")).toEqual([{ id: 7, page: "studio" }]);
  });
});

describe("arquivos soltos na janela", () => {
  it("vão para o canal escolhido, para o vídeo aberto ou são recusados com motivo", async () => {
    backend([ready()]);
    render(<App />);
    await screen.findByRole("navigation", { name: "Principal" });
    emit("arquivo-sobre", { count: 2, kind: "video" });
    expect(screen.getByText("Solte para preparar 2 vídeos")).toBeTruthy();
    emit("arquivo-solto", { count: 2, kind: "video" });
    await waitFor(() => expect(sent("file_videos")).toEqual([{ channelId: 1, drop: true }]));
    await waitFor(() => expect(useStore.getState().editing).toBe(60));
    act(() => useStore.setState({ editing: null }));
    emit("arquivo-solto", { count: 1, kind: "thumb" });
    expect(screen.getByText("Abra um vídeo antes de soltar a thumbnail.")).toBeTruthy();

    act(() => useStore.setState({ editing: 1 }));
    await screen.findByRole("textbox", { name: "Título" });
    emit("arquivo-solto", { count: 1, kind: "thumb" });
    await waitFor(() => expect(sent("file_attach")).toEqual([{ videoId: 1, kind: "thumb", drop: true }]));
    act(() => useStore.setState({ uploads: [upload()] }));
    emit("arquivo-solto", { count: 1, kind: "video" });
    expect(screen.getByText("Este vídeo já foi para o envio.")).toBeTruthy();
    expect(sent("file_attach")).toHaveLength(1);
  });
});

describe("conexão com o YouTube", () => {
  it("conecta, mostra o erro sem fechar e desiste ao fechar", async () => {
    extra = { channels: [], connections: [] };
    backend();
    render(<App />);
    fail.channel_connect = { code: "google", message: "O acesso não foi autorizado. Nada foi conectado." };
    await userEvent.click(await screen.findByRole("button", { name: /Conectar canal/ }));
    await userEvent.click(screen.getByRole("button", { name: "Abrir a página do Google" }));
    expect(await screen.findByText(/Nada foi conectado/)).toBeTruthy();
    expect(sent("channel_connect")).toEqual([{ channelId: null }]);
    expect(sent("channel_connect_stop")).toEqual([]);

    fail = {};
    let answer: (value: unknown) => void = () => undefined;
    fail.channel_connect = undefined;
    connecting = new Promise((done) => { answer = done; });
    await userEvent.click(screen.getByRole("button", { name: "Abrir a página do Google" }));
    expect(await screen.findByText("Esperando o Google")).toBeTruthy();
    // Na espera, os passos continuam à vista: é quando a pessoa está na página do Google.
    expect(screen.getByText(/O Google não verificou este app/)).toBeTruthy();
    expect(screen.getByText("todas as permissões")).toBeTruthy();
    answer({ id: 1, channels: snapshot().channels, connections: [{ ...connection, playlists: true }], playlists: [] });
    expect(await screen.findByText("“Canal Um no YouTube” está conectado.")).toBeTruthy();
    await waitFor(() => expect(useStore.getState().connecting).toBeNull());

    connecting = new Promise(() => undefined);
    act(() => useStore.setState({ connecting: { channelId: 1 } }));
    await userEvent.click(screen.getByRole("button", { name: "Abrir a página do Google" }));
    await screen.findByText("Esperando o Google");
    act(() => useStore.setState({ connecting: null }));
    await waitFor(() => expect(sent("channel_connect_stop")).toHaveLength(1));
  });

  it("diz quando faltou uma permissão e como resolver", async () => {
    backend();
    render(<App />);
    const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
    await userEvent.click(nav.getByRole("button", { name: "Canais" }));
    expect(screen.getByText("falta uma permissão")).toBeTruthy();
    connecting = Promise.resolve({ id: 1, channels: snapshot().channels, connections: [connection], playlists: [] });
    act(() => useStore.setState({ connecting: { channelId: 1 } }));
    await userEvent.click(screen.getByRole("button", { name: "Abrir a página do Google" }));
    expect(await screen.findByText(/está conectado, mas faltou uma permissão/)).toBeTruthy();
    await waitFor(() => expect(useStore.getState().connecting).toBeNull());
    act(() => useStore.setState({ connections: [{ ...connection, playlists: true }] }));
    expect(screen.queryByText("falta uma permissão")).toBeNull();
  });

  it("sem credencial, ensina a criar uma", async () => {
    extra = { channels: [], connections: [], google: { ready: false, builtIn: false } };
    backend();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Conectar canal/ }));
    expect(screen.getByText(/YouTube Data API v3/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Escolher o arquivo" }));
    expect(sent("google_credential")).toHaveLength(1);
    expect(await screen.findByRole("button", { name: "Abrir a página do Google" })).toBeTruthy();
  });
});

it("volta ao estado gravado quando o banco recusa um movimento", async () => {
  backend([video({})]);
  render(<App />);
  await screen.findByRole("navigation", { name: "Principal" });
  fail.video_move = { code: "not_found", message: "O vídeo não existe mais." };
  const { moveVideo } = await import("./lib/actions");
  await act(() => moveVideo(1, "pronto"));
  expect(useStore.getState().videos[0]!.stage).toBe("ideia");
  expect(screen.getByText("O vídeo não existe mais.")).toBeTruthy();
  vi.useRealTimers();
});
