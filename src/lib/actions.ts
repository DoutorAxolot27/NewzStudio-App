/** Ações que gravam no banco. Devolvem `null` ou `false` quando falham, já com aviso na tela. */
import { api, messageOf } from "./api";
import { enqueue, load, openVideo, toast, useStore } from "./store";
import { plural } from "./text";
import type {
  ChannelInput,
  Copy,
  FileKind,
  ProjectInput,
  Replaced,
  Seen,
  Settings,
  Stage,
  TaskInput,
  TaskPatch,
  TemplateInput,
  Video,
  VideoInput,
  VideoPatch,
} from "./types";

const set = useStore.setState;

const swap = <T extends { id: number }>(list: T[], item: T) =>
  list.map((other) => (other.id === item.id ? item : other));
const drop = <T extends { id: number }>(list: T[], id: number) =>
  list.filter((other) => other.id !== id);

async function attempt<T>(job: () => Promise<T>, apply: (result: T) => void): Promise<T | null> {
  try {
    const result = await enqueue(job);
    apply(result);
    return result;
  } catch (error) {
    toast(messageOf(error), "error");
    return null;
  }
}

/** Fora da fila de gravações: para o que pode demorar e não disputa com nenhuma edição. */
async function direct<T>(job: () => Promise<T>, apply: (result: T) => void = () => undefined): Promise<boolean> {
  try {
    apply(await job());
    return true;
  } catch (error) {
    toast(messageOf(error), "error");
    return false;
  }
}

async function attemptVoid(job: () => Promise<void>, apply: () => void): Promise<boolean> {
  return (await attempt(() => job().then(() => true), apply)) === true;
}

// Vídeos ---------------------------------------------------------------------

export const createVideo = (input: VideoInput) =>
  attempt(
    () => api.createVideo(input),
    (video) => set((s) => ({ videos: [...s.videos, video] })),
  );

/** Aparece na tela na hora; se o banco recusar, tudo volta ao que está gravado. */
export async function updateVideo(id: number, patch: VideoPatch): Promise<boolean> {
  set((s) => ({ videos: s.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) }));
  try {
    const saved = await enqueue(() => api.updateVideo(id, patch));
    // Só os campos deste pedido: outro mais novo pode já estar na fila.
    set((s) => ({
      videos: s.videos.map((v) => {
        if (v.id !== id) return v;
        const next: Video = { ...v, updatedAt: saved.updatedAt };
        for (const key of Object.keys(patch) as (keyof VideoPatch)[]) {
          if (v[key] === patch[key]) Object.assign(next, { [key]: saved[key] });
        }
        return next;
      }),
    }));
    return true;
  } catch (error) {
    toast(messageOf(error), "error");
    await load();
    return false;
  }
}

/** Reposiciona na lista local como o backend faz: antes de `before` ou no fim da etapa. */
export function reorder(videos: Video[], id: number, stage: Stage, before: number | null) {
  const moving = videos.find((v) => v.id === id);
  if (!moving) return videos;
  const order = videos
    .filter((v) => v.stage === stage && v.id !== id)
    .sort((a, b) => a.position - b.position);
  const found = order.findIndex((v) => v.id === before);
  order.splice(found < 0 ? order.length : found, 0, moving);
  const positions = new Map(order.map((v, index) => [v.id, index]));
  return videos.map((v) => {
    const position = positions.get(v.id);
    if (position === undefined) return v;
    return v.id === id ? { ...v, stage, position } : { ...v, position };
  });
}

export async function moveVideo(id: number, stage: Stage, before: number | null = null) {
  set((s) => ({ videos: reorder(s.videos, id, stage, before) }));
  try {
    await enqueue(() => api.moveVideo(id, stage, before));
  } catch (error) {
    toast(messageOf(error), "error");
    await load();
  }
}

export const deleteVideo = (id: number) =>
  attemptVoid(
    () => api.deleteVideo(id),
    () =>
      set((s) => ({
        videos: drop(s.videos, id),
        tasks: s.tasks.filter((t) => t.videoId !== id),
        uploads: s.uploads.filter((u) => u.videoId !== id),
        editing: s.editing === id ? null : s.editing,
      })),
  );

// Tarefas --------------------------------------------------------------------

export const createTask = (input: TaskInput) =>
  attempt(
    () => api.createTask(input),
    (task) => set((s) => ({ tasks: [...s.tasks, task] })),
  );

export const updateTask = (id: number, patch: TaskPatch) =>
  attempt(
    () => api.updateTask(id, patch),
    (task) => set((s) => ({ tasks: swap(s.tasks, task) })),
  );

export const deleteTask = (id: number) =>
  attemptVoid(
    () => api.deleteTask(id),
    () => set((s) => ({ tasks: drop(s.tasks, id) })),
  );

// Projetos -------------------------------------------------------------------

export const createProject = (input: ProjectInput) =>
  attempt(
    () => api.createProject(input),
    (project) => set((s) => ({ projects: [project, ...s.projects] })),
  );

export const updateProject = (id: number, input: ProjectInput) =>
  attempt(
    () => api.updateProject(id, input),
    (project) => set((s) => ({ projects: swap(s.projects, project) })),
  );

export const deleteProject = (id: number) =>
  attemptVoid(
    () => api.deleteProject(id),
    () =>
      set((s) => ({
        projects: drop(s.projects, id),
        videos: s.videos.map((v) => (v.projectId === id ? { ...v, projectId: null } : v)),
      })),
  );

// Canais e perfis ------------------------------------------------------------

export const createChannel = (input: ChannelInput) =>
  attempt(
    () => api.createChannel(input),
    (channel) => set((s) => ({ channels: [...s.channels, channel] })),
  );

export const updateChannel = (id: number, input: ChannelInput) =>
  attempt(
    () => api.updateChannel(id, input),
    (channel) => set((s) => ({ channels: swap(s.channels, channel) })),
  );

export const deleteChannel = (id: number) =>
  attemptVoid(
    () => api.deleteChannel(id),
    () =>
      set((s) => ({
        channels: drop(s.channels, id),
        templates: s.templates.filter((t) => t.channelId !== id),
        connections: s.connections.filter((c) => c.channelId !== id),
      })),
  );

/** Recebe todos os canais, na ordem nova. */
export async function reorderChannels(ids: number[]) {
  const place = new Map(ids.map((id, index) => [id, index]));
  set((s) => ({ channels: [...s.channels].sort((a, b) => place.get(a.id)! - place.get(b.id)!) }));
  try {
    await enqueue(() => api.reorderChannels(ids));
  } catch (error) {
    toast(messageOf(error), "error");
    await load();
  }
}

export const createProfile = (alias: string) =>
  attempt(
    () => api.createProfile(alias),
    (profile) => set((s) => ({ profiles: [...s.profiles, profile] })),
  );

export const renameProfile = (id: number, alias: string) =>
  attempt(
    () => api.renameProfile(id, alias),
    (profile) => set((s) => ({ profiles: swap(s.profiles, profile) })),
  );

export const deleteProfile = (id: number) =>
  attemptVoid(
    () => api.deleteProfile(id),
    () =>
      set((s) => ({
        profiles: drop(s.profiles, id),
        channels: s.channels.map((c) => (c.profileId === id ? { ...c, profileId: null } : c)),
      })),
  );

// Modelos e configurações ----------------------------------------------------

export const createTemplate = (channelId: number, input: TemplateInput) =>
  attempt(
    () => api.createTemplate(channelId, input),
    (template) => set((s) => ({ templates: [...s.templates, template] })),
  );

export const updateTemplate = (id: number, input: TemplateInput) =>
  attempt(
    () => api.updateTemplate(id, input),
    (template) => set((s) => ({ templates: swap(s.templates, template) })),
  );

export const deleteTemplate = (id: number) =>
  attemptVoid(
    () => api.deleteTemplate(id),
    () => set((s) => ({ templates: drop(s.templates, id) })),
  );

export const updateSettings = (patch: Partial<Settings>) =>
  attempt(
    () => api.updateSettings(patch),
    (settings) => set({ settings }),
  );

// Cópias, exportação e importação --------------------------------------------

export async function dailyCopy() {
  try {
    await enqueue(api.dailyCopy);
  } catch (error) {
    toast(`A cópia de segurança de hoje não foi feita. ${messageOf(error)}`, "error");
  }
}

export const listCopies = async (): Promise<Copy[]> => (await attempt(api.copies, () => undefined)) ?? [];

/** Depois de trocar todos os dados, nada do que estava aberto continua valendo. */
async function replaceData(job: () => Promise<Replaced | null>, done: string) {
  const result = await attempt(job, () => undefined);
  if (!result) return;
  set({ editing: null, composing: null, searching: false, connecting: null, live: null });
  await load();
  toast(`${done}: ${plural(result.videos, "vídeo", "vídeos")} e ${plural(result.projects, "projeto", "projetos")}.`);
}

export const restoreCopy = (name: string) => replaceData(() => api.restoreCopy(name), "Cópia restaurada");
export const importData = () => replaceData(api.importData, "Dados importados");
export const exportData = () =>
  attempt(api.exportData, (name) => {
    if (name) toast(`Exportado em “${name}”.`);
  });
export const openFolder = () => attemptVoid(api.openFolder, () => undefined);

// Arquivos -------------------------------------------------------------------

/** Um vídeo novo para cada arquivo. Com um só, já abre para preencher. */
export const createFromFiles = (channelId: number, drop = false) =>
  attempt(
    () => api.createFromFiles(channelId, drop),
    (created) => {
      set((s) => ({ videos: [...s.videos, ...created] }));
      if (created.length === 1) openVideo(created[0]!.id);
      else if (created.length) toast(`${created.length} vídeos na lista. Abra cada um para preencher.`);
    },
  );

/** Só o arquivo muda: um texto pode estar sendo digitado agora. */
const takeFiles = (saved: Video | null) => {
  if (!saved) return;
  set((s) => ({ videos: s.videos.map((v) => (v.id === saved.id ? { ...v, file: saved.file, thumb: saved.thumb } : v)) }));
};
export const attachFile = (id: number, kind: FileKind, drop = false) =>
  attempt(() => api.attachFile(id, kind, drop), takeFiles);
export const detachFile = (id: number, kind: FileKind) => attempt(() => api.detachFile(id, kind), takeFiles);

// YouTube --------------------------------------------------------------------

export const chooseCredential = () =>
  attempt(api.chooseCredential, (google) => {
    if (google) set({ google });
  });
export const removeCredential = () => attempt(api.removeCredential, (google) => set({ google }));

export const disconnect = (id: number) =>
  direct(
    () => api.disconnect(id),
    ({ revoked }) => {
      set((s) => ({ connections: s.connections.filter((c) => c.channelId !== id) }));
      toast(
        revoked
          ? "Canal desconectado."
          : "Desconectado daqui, mas o Google não respondeu. Tire o acesso também na página de permissões da sua conta.",
        revoked ? "info" : "error",
      );
    },
  );

// Quem conta o que mudou em um envio é o aviso do backend (`applyNews`), nunca a resposta destes
// pedidos: ela pode chegar depois de um aviso mais novo.
/** Entra na fila de gravações para sair depois da última edição do vídeo. */
export const createUpload = (videoId: number, seen: Seen) =>
  attemptVoid(() => api.createUpload(videoId, seen), () => undefined);
export const pauseUpload = (id: number) => direct(() => api.pauseUpload(id));
export const cancelUpload = (id: number) => direct(() => api.cancelUpload(id));
export const retryThumb = (id: number) => direct(() => api.retryThumb(id));
export const resumeUpload = (id: number) => direct(() => api.resumeUpload(id));
export const forgetUpload = (id: number) => direct(() => api.forgetUpload(id));
export const openUpload = (id: number, page: "watch" | "studio") => direct(() => api.openUpload(id, page));
export const openSite = (site: Parameters<typeof api.openSite>[0]) => direct(() => api.openSite(site));

