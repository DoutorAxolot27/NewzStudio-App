import { create } from "zustand";
import { api, messageOf } from "./api";
import { speak } from "./i18n";
import type { Format, Live, News, Preset, Snapshot, Stage, Video } from "./types";

export type View =
  | "publicar"
  | "inicio"
  | "calendario"
  | "ideias"
  | "producao"
  | "projetos"
  | "canais"
  | "configuracoes";

export interface VideoDefaults {
  channelId?: number;
  projectId?: number;
  stage?: Stage;
  format?: Format;
  day?: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "error";
  action?: { label: string; run: () => void };
}

/** Padrão aberto para mudar. */
export interface Presetting {
  channelId: number;
  format: Preset["format"];
}

interface State extends Snapshot {
  status: "loading" | "ready" | "failed";
  failure: string;
  view: View;
  /** Vídeo aberto no editor. */
  editing: number | null;
  /** Valores iniciais da janela "Novo vídeo"; `null` quando fechada. */
  composing: VideoDefaults | null;
  searching: boolean;
  /** Canal que recebe os próximos vídeos escolhidos ou soltos; vale o primeiro se não existir. */
  publishTo: number;
  /** Conexão com o YouTube em andamento. Sem canal, um novo é criado; `null` quando fechada. */
  connecting: { channelId: number | null } | null;
  presetting: Presetting | null;
  /** O que mudou em cada vídeo sem ter sido digitado, para um editor aberto mostrar. */
  refilled: ReadonlyMap<number, Partial<Video>>;
  live: Live | null;
  toasts: Toast[];
}

export const useStore = create<State>()(() => ({
  status: "loading",
  failure: "",
  view: "publicar",
  editing: null,
  composing: null,
  searching: false,
  publishTo: 0,
  connecting: null,
  presetting: null,
  refilled: new Map(),
  live: null,
  toasts: [],
  profiles: [],
  channels: [],
  projects: [],
  videos: [],
  tasks: [],
  templates: [],
  presets: [],
  playlists: [],
  connections: [],
  uploads: [],
  google: { ready: false, builtIn: false },
  settings: { theme: "system", weekStart: "sunday", planning: false, language: "system" },
  version: "",
}));

export const go = (view: View) => useStore.setState({ view });
// Antes de qualquer tela: elas se redesenham logo depois, já no idioma certo.
useStore.subscribe((s) => speak(s.settings.language));

export const openVideo = (id: number | null) => useStore.setState({ editing: id });
export const compose = (defaults: VideoDefaults | null) =>
  useStore.setState({ composing: defaults });
export const search = (searching: boolean) => useStore.setState({ searching });
export const connect = (channelId: number | null) => useStore.setState({ connecting: { channelId } });
export const editPreset = (presetting: Presetting | null) => useStore.setState({ presetting });

let toastId = 0;
export const dismiss = (id: number) => useStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
export function toast(text: string, kind: Toast["kind"] = "info", action?: Toast["action"]) {
  const id = ++toastId;
  useStore.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind, action }] }));
  setTimeout(() => dismiss(id), action ? 9000 : kind === "error" ? 7000 : 3200);
}

let latest: News | null = null;

/** O envio anda sozinho no backend, que avisa cada mudança. */
export function applyNews(news: News) {
  latest = news;
  const { video } = news;
  useStore.setState((s) => ({
    uploads: news.uploads,
    connections: news.connections,
    live: news.uploads.some((u) => u.id === s.live?.id && u.state === "enviando") ? s.live : null,
    // Só a etapa muda por causa do envio; o resto pode estar sendo editado agora.
    videos: video
      ? s.videos.map((v) => (v.id === video.id ? { ...v, stage: video.stage, position: video.position } : v))
      : s.videos,
  }));
}

export async function load() {
  latest = null;
  try {
    useStore.setState({ ...(await api.load()), status: "ready", failure: "" });
    // Um aviso que chegou durante a leitura é mais novo do que ela.
    if (latest) applyNews(latest);
  } catch (error) {
    useStore.setState({ status: "failed", failure: messageOf(error) });
  }
}

/**
 * As gravações vão uma por vez, na ordem em que foram pedidas: comandos do Tauri
 * rodam em paralelo e duas edições rápidas poderiam chegar trocadas ao banco.
 */
let tail: Promise<unknown> = Promise.resolve();
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job);
  tail = run.catch(() => undefined);
  return run;
}

/** Um por tela aberta com salvamento automático: grava o que falta e diz se conseguiu. */
export const openSaves = new Set<() => Promise<boolean>>();

/** Grava agora o que ainda está sendo digitado, em todas as telas. */
export const saveAll = async () => (await Promise.all([...openSaves].map((save) => save()))).every(Boolean);

/** Termina quando não há mais nenhuma gravação na fila. */
export async function settled() {
  let last;
  do {
    last = tail;
    await last;
  } while (last !== tail);
}
