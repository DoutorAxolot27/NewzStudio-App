/** O que falta para enviar, em que pé está cada envio e como dizer isso. */
import { dayOf, relativeDay, timeOf } from "./dates";
import { STAGES } from "./stages";
import type { Connection, Live, Stage, Upload, Video, Visibility } from "./types";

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

/** O YouTube trata como Short o vídeo em pé ou quadrado de até 3 minutos. */
export const isShort = (width: number, height: number, seconds: number) =>
  width > 0 && height >= width && seconds <= 180;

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
