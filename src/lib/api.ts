import { invoke } from "@tauri-apps/api/core";
import type {
  Channel,
  ChannelInput,
  Connection,
  Copy,
  FileKind,
  GoogleState,
  Playlist,
  Preset,
  PresetInput,
  Profile,
  Project,
  ProjectInput,
  Replaced,
  Seen,
  Settings,
  Snapshot,
  Stage,
  Task,
  TaskInput,
  TaskPatch,
  Template,
  TemplateInput,
  Trashed,
  Video,
  VideoInput,
  VideoPatch,
} from "./types";
import { fromBackend } from "./backend";
import { t } from "./i18n";

export const api = {
  load: () => invoke<Snapshot>("load"),

  createProfile: (alias: string) => invoke<Profile>("profile_create", { alias }),
  renameProfile: (id: number, alias: string) => invoke<Profile>("profile_rename", { id, alias }),
  deleteProfile: (id: number) => invoke<void>("profile_delete", { id }),

  createChannel: (input: ChannelInput) => invoke<Channel>("channel_create", { input }),
  updateChannel: (id: number, input: ChannelInput) =>
    invoke<Channel>("channel_update", { id, input }),
  deleteChannel: (id: number) => invoke<void>("channel_delete", { id }),
  reorderChannels: (ids: number[]) => invoke<void>("channel_reorder", { ids }),

  createProject: (input: ProjectInput) => invoke<Project>("project_create", { input }),
  updateProject: (id: number, input: ProjectInput) =>
    invoke<Project>("project_update", { id, input }),
  deleteProject: (id: number) => invoke<void>("project_delete", { id }),

  createVideo: (input: VideoInput) => invoke<Video>("video_create", { input }),
  updateVideo: (id: number, patch: VideoPatch) => invoke<Video>("video_update", { id, patch }),
  moveVideo: (id: number, stage: Stage, before: number | null) =>
    invoke<{ video: Video; order: number[] }>("video_move", { id, stage, before }),
  /** Vai para a lixeira, de onde dá para trazer de volta. */
  deleteVideo: (id: number) => invoke<void>("video_delete", { id }),
  restoreVideo: (id: number) => invoke<{ video: Video; tasks: Task[] }>("video_restore", { id }),
  trash: () => invoke<Trashed[]>("trash_list"),
  /** Apaga de vez um vídeo da lixeira ou, com `null`, todos. */
  emptyTrash: (id: number | null) => invoke<void>("trash_empty", { id }),

  createTask: (input: TaskInput) => invoke<Task>("task_create", { input }),
  updateTask: (id: number, patch: TaskPatch) => invoke<Task>("task_update", { id, patch }),
  deleteTask: (id: number) => invoke<void>("task_delete", { id }),

  createTemplate: (channelId: number, input: TemplateInput) =>
    invoke<Template>("template_create", { channelId, input }),
  updateTemplate: (id: number, input: TemplateInput) =>
    invoke<Template>("template_update", { id, input }),
  deleteTemplate: (id: number) => invoke<void>("template_delete", { id }),

  /** Com `waiting`, os vídeos que ainda não foram enviados também mudam. */
  savePreset: (channelId: number, format: Preset["format"], input: PresetInput, waiting: boolean) =>
    invoke<{ preset: Preset; videos: Video[] }>("preset_save", { channelId, format, input, waiting }),

  /** Diz ao backend o idioma do que aparece fora da tela, e o dos vídeos novos. */
  speak: (language: "pt" | "en", videos: string) => invoke<void>("language_use", { language, videos }),
  updateSettings: (patch: Partial<Settings>) => invoke<Settings>("settings_update", { patch }),

  copies: () => invoke<Copy[]>("copy_list"),
  dailyCopy: () => invoke<boolean>("copy_daily"),
  deleteCopy: (name: string) => invoke<void>("copy_delete", { name }),
  restoreCopy: (name: string) => invoke<Replaced>("copy_restore", { name }),
  /** Estes dois abrem a janela de arquivos do Windows e devolvem `null` se ela for cancelada. */
  exportData: () => invoke<string | null>("data_export"),
  importData: () => invoke<Replaced | null>("data_import"),
  openFolder: () => invoke<void>("data_folder"),

  /** Com `drop`, usa o que foi solto na janela. Sem ele, abre a janela de arquivos. */
  createFromFiles: (channelId: number, drop: boolean) => invoke<Video[]>("file_videos", { channelId, drop }),
  attachFile: (videoId: number, kind: FileKind, drop: boolean) =>
    invoke<Video | null>("file_attach", { videoId, kind, drop }),
  detachFile: (videoId: number, kind: FileKind) => invoke<Video>("file_detach", { videoId, kind }),
  previewFile: (videoId: number, kind: FileKind) => invoke<string>("file_preview", { videoId, kind }),

  measureFile: (videoId: number, width: number, height: number, seconds: number) =>
    invoke<Video>("file_measure", { videoId, width, height, seconds }),

  chooseCredential: () => invoke<GoogleState | null>("google_credential"),
  removeCredential: () => invoke<GoogleState>("google_credential_remove"),
  /** Sem canal, cria um a partir do que a pessoa escolher no Google. `null` se ela desistir. */
  connect: (channelId: number | null) =>
    invoke<{ id: number; channels: Channel[]; connections: Connection[]; playlists: Playlist[] } | null>(
      "channel_connect",
      { channelId },
    ),
  /** Busca no YouTube as playlists do canal e devolve as de todos. */
  syncPlaylists: (id: number) => invoke<Playlist[]>("channel_playlists", { id }),
  stopConnecting: () => invoke<void>("channel_connect_stop"),
  disconnect: (id: number) => invoke<{ revoked: boolean }>("channel_disconnect", { id }),

  createUpload: (videoId: number, seen: Seen) => invoke<void>("upload_create", { videoId, seen }),
  pauseUpload: (id: number) => invoke<void>("upload_pause", { id }),
  resumeUpload: (id: number) => invoke<void>("upload_resume", { id }),
  cancelUpload: (id: number) => invoke<void>("upload_cancel", { id }),
  forgetUpload: (id: number) => invoke<void>("upload_forget", { id }),
  /** Tenta de novo a thumbnail e as playlists que não deram certo. */
  retryUpload: (id: number) => invoke<void>("upload_retry", { id }),
  openUpload: (id: number, page: "watch" | "studio") => invoke<void>("upload_open", { id, page }),
  openSite: (site: "terms" | "privacy" | "permissions" | "cloud" | "emgn") => invoke<void>("site_open", { site }),
};

/** O backend devolve `{ code, message }`; falhas do próprio Tauri chegam como texto. */
export function messageOf(error: unknown): string {
  if (typeof error === "string") return fromBackend(error);
  if (error && typeof error === "object" && "message" in error) return fromBackend(String(error.message));
  return t("Algo deu errado. Tente de novo.");
}
