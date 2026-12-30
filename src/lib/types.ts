export type Stage =
  | "ideia"
  | "roteiro"
  | "gravacao"
  | "edicao"
  | "revisao"
  | "pronto"
  | "enviado"
  | "publicado";
export type Format = "video" | "short" | "live";
export type Theme = "system" | "light" | "dark";
export type WeekStart = "sunday" | "monday";
export type Visibility = "private" | "unlisted" | "public" | "scheduled";

export interface Profile {
  id: number;
  alias: string;
}

export interface ChannelInput {
  name: string;
  code: string;
  color: string;
  role: string;
  description: string;
  profileId: number | null;
}
export interface Channel extends ChannelInput {
  id: number;
}

export interface ProjectInput {
  title: string;
  description: string;
}
export interface Project extends ProjectInput {
  id: number;
  createdAt: string;
  updatedAt: string;
}

export interface VideoInput {
  title: string;
  channelId: number;
  projectId: number | null;
  stage: Stage;
  format: Format;
  scheduledAt: string | null;
}
export interface Shape {
  width: number;
  height: number;
  seconds: number;
  /** O YouTube trata como Short. */
  short: boolean;
}
/** Um arquivo deste computador. O caminho não vem: só o nome. */
export interface FileInfo {
  name: string;
  size: number;
  /** `null` até o vídeo ser medido, e sempre nas thumbnails. */
  shape: Shape | null;
}
export type FileKind = "video" | "thumb";
export interface Video extends VideoInput {
  id: number;
  idea: string;
  script: string;
  position: number;
  description: string;
  tags: string[];
  language: string;
  category: string;
  visibility: Visibility;
  /** `null` enquanto ninguém respondeu. */
  madeForKids: boolean | null;
  synthetic: boolean;
  /** Identificadores do YouTube. */
  playlists: string[];
  file: FileInfo | null;
  thumb: FileInfo | null;
  createdAt: string;
  updatedAt: string;
}
/** A etapa muda por `video_move`, que também cuida da ordem. */
export type VideoPatch = Partial<
  Omit<Video, "id" | "stage" | "position" | "file" | "thumb" | "createdAt" | "updatedAt">
>;

/** Um vídeo na lixeira. */
export interface Trashed {
  id: number;
  channelId: number;
  title: string;
  deletedAt: string;
  /** O envio que chegou ao YouTube e continua lá: excluir aqui não apaga de lá. */
  uploadId: number | null;
}

/** O que os vídeos novos de um canal já trazem preenchido. */
export interface PresetInput {
  titleStart: string;
  titleEnd: string;
  description: string;
  tags: string[];
  category: string;
  language: string;
  visibility: Visibility;
  /** `null` pergunta em cada vídeo. */
  madeForKids: boolean | null;
  playlists: string[];
  /** Horários em que a pessoa costuma publicar, como “18:00”. */
  times: string[];
}
export interface Preset extends PresetInput {
  channelId: number;
  format: "video" | "short";
}

export interface Playlist {
  channelId: number;
  id: string;
  title: string;
}

export interface TaskInput {
  title: string;
  videoId: number | null;
  dueOn: string | null;
}
export interface Task extends TaskInput {
  id: number;
  done: boolean;
}
export type TaskPatch = Partial<Pick<Task, "title" | "done" | "dueOn">>;

export interface TemplateInput {
  name: string;
  description: string;
  links: string;
  credits: string;
  tags: string[];
}
export interface Template extends TemplateInput {
  id: number;
  channelId: number;
}

export interface Settings {
  theme: Theme;
  weekStart: WeekStart;
  /** `system`: a pessoa ainda não escolheu, e vale o do computador. */
  language: "system" | "pt" | "en";
  /** Mostra roteiro, etapas de produção e projetos. */
  planning: boolean;
}

/** Canal do YouTube ligado a um canal daqui. */
export interface Connection {
  channelId: number;
  youtubeId: string;
  title: string;
  /** Imagem embutida, ou vazio. */
  avatar: string;
  status: "ok" | "expirada";
  /** A pessoa também deixou gerenciar o canal, o que as playlists exigem. */
  playlists: boolean;
}
export interface GoogleState {
  /** Já dá para conectar canais. */
  ready: boolean;
  /** A credencial veio com o aplicativo. */
  builtIn: boolean;
}

export type UploadState = "fila" | "enviando" | "pausado" | "falhou" | "cancelado" | "enviado";
export interface Upload {
  id: number;
  videoId: number;
  title: string;
  visibility: Visibility;
  publishAt: string | null;
  state: UploadState;
  sent: number;
  total: number;
  remoteId: string | null;
  remoteState: "" | "processando" | "pronto" | "recusado" | "removido";
  remotePrivacy: string;
  thumb: "" | "pendente" | "ok" | "falhou";
  playlists: "" | "pendente" | "ok" | "falhou";
  playlistsError: string;
  error: string;
  createdAt: string;
  finishedAt: string | null;
}
/** Andamento do envio atual. */
export interface Live {
  id: number;
  sent: number;
  total: number;
  /** Bytes por segundo; 0 enquanto não dá para saber. */
  rate: number;
  note: string;
}
/** O que estava na tela quando a pessoa confirmou o envio. */
export interface Seen {
  title: string;
  channelId: number;
  visibility: Visibility;
  scheduledAt: string | null;
  madeForKids: boolean | null;
  playlists: string[];
  file: string;
}
export interface News {
  uploads: Upload[];
  connections: Connection[];
  video: Video | null;
}

export interface Copy {
  name: string;
  kind: "diaria" | "antes";
  createdAt: string;
  /** `null` quando o arquivo está estragado. */
  videos: number | null;
}
/** O que passou a valer depois de restaurar ou importar. */
export interface Replaced {
  videos: number;
  projects: number;
}

export interface Snapshot {
  profiles: Profile[];
  channels: Channel[];
  projects: Project[];
  videos: Video[];
  tasks: Task[];
  templates: Template[];
  presets: Preset[];
  playlists: Playlist[];
  connections: Connection[];
  uploads: Upload[];
  google: GoogleState;
  settings: Settings;
  version: string;
}
