/** O que falta para enviar, em que pé está cada envio e como dizer isso. */
import { addDays, dayOf, daysBetween, formatDay, relativeDay, timeOf, toInstant } from "./dates";
import { STAGES } from "./stages";
import { TITLE_MAX } from "./text";
import type { Connection, FileInfo, Format, Live, Preset, PresetInput, Stage, Upload, Video, Visibility } from "./types";

export const VISIBILITIES: { id: Visibility; label: string; hint: string }[] = [
  { id: "private", label: "Privado", hint: "Só você vê. Dá para publicar depois pelo YouTube Studio." },
  { id: "unlisted", label: "Não listado", hint: "Só quem tem o link vê. Não aparece no canal nem na busca." },
  { id: "public", label: "Público", hint: "Todo mundo vê assim que o YouTube terminar de processar." },
  { id: "scheduled", label: "Agendado", hint: "Fica privado e o YouTube publica sozinho no dia e horário abaixo." },
];
export const visibilityLabel = (id: Visibility) => VISIBILITIES.find((v) => v.id === id)?.label ?? id;

/** As mesmas de `CATEGORIES` em `validate.rs`. */
export const CATEGORIES: { id: string; label: string }[] = [
  { id: "2", label: "Automóveis" },
  { id: "15", label: "Animais" },
  { id: "28", label: "Ciência e tecnologia" },
  { id: "23", label: "Comédia" },
  { id: "27", label: "Educação" },
  { id: "24", label: "Entretenimento" },
  { id: "17", label: "Esportes" },
  { id: "1", label: "Filmes e animação" },
  { id: "29", label: "Causas sociais" },
  { id: "26", label: "Instruções e estilo" },
  { id: "20", label: "Jogos" },
  { id: "10", label: "Música" },
  { id: "25", label: "Notícias e política" },
  { id: "22", label: "Pessoas e blogs" },
  { id: "19", label: "Viagens e eventos" },
];

const names = new Intl.DisplayNames("pt-BR", { type: "language" });
export const LANGUAGES = ["pt-BR", "pt-PT", "en", "es", "fr", "de", "it", "ja", "ko", "zh-CN", "ru", "hi", "ar"].map(
  (id) => ({ id, label: names.of(id) ?? id }),
);

/** O mesmo prazo de `SCHEDULE_MARGIN` em `uploads.rs`. */
const MARGIN_MS = 15 * 60_000;

/** O que impede o envio, na ordem em que aparece na tela. O backend confere tudo de novo. */
export function missing(video: Video, connection: Connection | undefined, now: Date): string[] {
  const list: string[] = [];
  if (!video.file) list.push("escolher o arquivo do vídeo");
  if (/[<>]/.test(video.title + video.description)) list.push("tirar os sinais < e > do título e da descrição");
  if (video.madeForKids === null) list.push("responder se é para crianças");
  if (video.visibility === "scheduled") {
    if (!video.scheduledAt) list.push("escolher o dia e o horário");
    else if (Date.parse(video.scheduledAt) < now.getTime() + MARGIN_MS) {
      list.push("marcar um horário com pelo menos 15 minutos de folga");
    }
  }
  if (!connection) list.push("conectar o canal ao YouTube");
  else if (connection.status !== "ok") list.push("conectar o canal de novo");
  else if (video.playlists.length > 0 && !connection.playlists) list.push("permitir as playlists ou desmarcar todas");
  return list;
}

const list = new Intl.ListFormat("pt-BR", { type: "conjunction" });
/** “Falta isto, aquilo e aquilo outro”, ou vazio se não falta nada. */
export const tellMissing = (left: string[]) => (left.length ? `Falta ${list.format(left)}` : "");

const OPEN = new Set(["fila", "enviando", "pausado", "falhou"]);
export const isOpen = (upload: Upload) => OPEN.has(upload.state);
/** Chegou ao YouTube e continua lá. */
export const isThere = (upload: Upload) =>
  upload.state === "enviado" && upload.remoteState !== "recusado" && upload.remoteState !== "removido";

/** O envio que conta para este vídeo: o que está aberto, o que chegou ou, na falta deles, o último. */
export function uploadOf(uploads: Upload[], videoId: number): Upload | undefined {
  const own = uploads.filter((u) => u.videoId === videoId);
  return own.find(isOpen) ?? own.find(isThere) ?? own.at(-1);
}

/** Vídeos que esperam por alguém nesta tela: prontos ou já com arquivo. */
export function toPublish(videos: Video[], uploads: Upload[]): Video[] {
  const busy = new Set(uploads.filter((u) => isOpen(u) || u.state === "enviado").map((u) => u.videoId));
  return videos
    .filter((v) => !busy.has(v.id) && v.stage !== "enviado" && v.stage !== "publicado")
    .filter((v) => v.stage === "pronto" || v.file)
    .sort((a, b) => (a.scheduledAt ?? "9").localeCompare(b.scheduledAt ?? "9") || b.id - a.id);
}

/** Nome da situação. Sem o planejamento, as etapas de produção viram uma só. */
export function statusLabel(stage: Stage, planning: boolean): string {
  if (planning || stage === "ideia" || stage === "enviado" || stage === "publicado") {
    return STAGES.find((s) => s.id === stage)?.label ?? stage;
  }
  return "A publicar";
}

/** “hoje 18:00”, “amanhã 12:00”, “sáb, 26 18:00”: curto, para caber em um botão. */
export function slotLabel(instant: string, today: string, timeZone: string): string {
  const day = dayOf(instant, timeZone);
  const near = daysBetween(today, day) < 2;
  const name = near ? relativeDay(day, today) : formatDay(day, { weekday: "short", day: "numeric" }).replace(".", "");
  return `${name} ${timeOf(instant, timeZone)}`;
}

export const when = (instant: string, today: string, timeZone: string) =>
  `${relativeDay(dayOf(instant, timeZone), today)} às ${timeOf(instant, timeZone)}`;

export interface Told {
  text: string;
  tone: "calm" | "good" | "warn";
}

/** Uma frase curta sobre o envio. */
export function tell(upload: Upload, live: Live | null, today: string, timeZone: string): Told {
  switch (upload.state) {
    case "fila":
      return { text: "Esperando a vez", tone: "calm" };
    case "enviando":
      if (live?.note) return { text: live.note, tone: "warn" };
      if (!live) return { text: "Começando…", tone: "calm" };
      return { text: progressText(live), tone: "calm" };
    case "pausado":
      return { text: upload.error || "Pausado", tone: "warn" };
    case "falhou":
      return { text: upload.error, tone: "warn" };
    case "cancelado":
      return { text: upload.error || "Cancelado", tone: "calm" };
    case "enviado":
      break;
  }
  if (upload.error) return { text: upload.error, tone: "warn" };
  if (upload.playlists === "falhou") return { text: upload.playlistsError, tone: "warn" };
  if (upload.remoteState === "removido") return { text: "Não está mais no YouTube", tone: "warn" };
  if (upload.remotePrivacy === "public") return { text: "Público no YouTube", tone: "good" };
  if (upload.visibility === "scheduled" && upload.publishAt) {
    return { text: `Publica ${when(upload.publishAt, today, timeZone)}`, tone: "good" };
  }
  if (upload.remoteState === "processando") return { text: "Chegou. O YouTube está processando", tone: "calm" };
  return { text: upload.remotePrivacy === "unlisted" ? "No YouTube, não listado" : "No YouTube, privado", tone: "good" };
}

function progressText({ sent, total, rate }: Live): string {
  if (sent >= total) return "Esperando o YouTube confirmar";
  const size = `${formatSize(sent)} de ${formatSize(total)}`;
  return rate ? `${size}, ${formatLeft((total - sent) / rate)}` : size;
}

const UNITS = ["bytes", "KB", "MB", "GB"];
export function formatSize(bytes: number): string {
  const power = Math.min(UNITS.length - 1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)));
  const value = bytes / 1024 ** power;
  const digits = power > 1 && value < 100 ? 1 : 0;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: digits })} ${UNITS[power]}`;
}

export function formatLeft(seconds: number): string {
  if (seconds < 60) return "menos de 1 min";
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `faltam ${minutes} min`;
  const rest = minutes % 60;
  return `faltam ${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

/** Quem decide se é um Short é o YouTube, pelo arquivo. Se a escolha não bate com ele, melhor avisar antes. */
export function formatClash(format: Format, file: FileInfo | null): string | null {
  if (!file?.shape || format === "live" || file.shape.short === (format === "short")) return null;
  const { width, height } = file.shape;
  if (file.shape.short) return "Este arquivo está em pé e tem até 3 minutos: o YouTube vai mostrar como Short.";
  return height < width
    ? "Este arquivo está deitado: o YouTube vai mostrar como vídeo comum, não como Short."
    : "Este arquivo tem mais de 3 minutos: o YouTube vai mostrar como vídeo comum, não como Short.";
}

/** Igual a `PresetInput::default` em `presets.rs`: como um vídeo nasce sem nenhum padrão. */
export const BLANK_PRESET: PresetInput = {
  titleStart: "",
  titleEnd: "",
  description: "",
  tags: [],
  category: "22",
  language: "pt-BR",
  visibility: "private",
  madeForKids: null,
  playlists: [],
  times: [],
};

/** O mesmo que `retitle` faz no backend com um título novo. */
export function dressTitle(title: string, preset: Pick<PresetInput, "titleStart" | "titleEnd">): string {
  const [start, end] = [preset.titleStart.trim(), preset.titleEnd.trim()];
  const dressed = [title.startsWith(start) ? "" : start, title, title.endsWith(end) ? "" : end].filter(Boolean).join(" ");
  return [...dressed].length > TITLE_MAX ? title : dressed;
}

/** Uma live usa o padrão dos vídeos longos. */
export const presetFormat = (format: Format) => (format === "short" ? "short" : "video");
export const presetOf = (presets: Preset[], channelId: number, format: Format) =>
  presets.find((p) => p.channelId === channelId && p.format === presetFormat(format));

/** O que o padrão já deixa pronto, em poucas palavras. */
export function tellPreset(preset: PresetInput | undefined): string {
  if (!preset) return "";
  const parts = [
    (preset.titleStart || preset.titleEnd) && "título",
    preset.description && "descrição",
    preset.tags.length > 0 && "tags",
    preset.playlists.length > 0 && "playlists",
    preset.madeForKids !== null && "a resposta sobre crianças",
    preset.visibility !== "private" && visibilityLabel(preset.visibility).toLowerCase(),
  ].filter((part) => typeof part === "string" && part !== "");
  return list.format(parts as string[]);
}

/** Horários de quem ainda não escolheu os seus. */
export const COMMON_TIMES = ["12:00", "18:00", "20:00"];

/** Os próximos horários livres do canal: já passou, está em cima da hora ou tem outro vídeo, não serve. */
export function nextSlots(times: string[], taken: string[], now: Date, timeZone: string, count = 4): string[] {
  const busy = new Set(taken.map((instant) => Date.parse(instant)));
  const first = now.getTime() + MARGIN_MS + 60_000;
  const slots: string[] = [];
  let day = dayOf(now, timeZone);
  for (let i = 0; i < 60 && slots.length < count; i++, day = addDays(day, 1)) {
    for (const time of times.length ? times : COMMON_TIMES) {
      const instant = toInstant(day, time, timeZone);
      const at = Date.parse(instant);
      if (at >= first && !busy.has(at) && slots.length < count) slots.push(instant);
    }
  }
  return slots;
}

export interface Step {
  title: string;
  text: string;
  done: boolean;
}

/** O caminho até o primeiro vídeo no ar. Some depois dele. */
export function firstSteps(videos: Video[], uploads: Upload[], connections: Connection[]): Step[] {
  const sent = uploads.some((u) => u.state === "enviado");
  const queued = sent || uploads.some(isOpen);
  return [
    {
      title: "Conecte o canal",
      text: "Você entra na página do Google e escolhe o canal. Só precisa fazer isso uma vez.",
      done: queued || connections.some((c) => c.status === "ok"),
    },
    {
      title: "Escolha o vídeo",
      text: "Solte o arquivo na janela ou procure no computador.",
      done: queued || videos.some((v) => v.file),
    },
    {
      title: "Confira e envie",
      text: "Título, descrição e quem pode ver. Nada sai sem você confirmar.",
      done: sent,
    },
  ];
}
