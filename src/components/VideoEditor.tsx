import { Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteVideo, moveVideo, updateVideo } from "../lib/actions";
import { useAutosave, type SaveStatus } from "../lib/hooks";
import { isOpen, isThere, uploadOf } from "../lib/publish";
import { FORMATS, STAGES } from "../lib/stages";
import { openVideo, toast, useStore } from "../lib/store";
import { TITLE_MAX, countWords, parseTags, plural, speakingTime, tagsError } from "../lib/text";
import type { Video, VideoPatch } from "../lib/types";
import { PublishForm } from "./PublishForm";
import { TaskList } from "./TaskList";
import { Badge, Confirm, Field, IconButton, Modal, Segmented, channelStyle, useClose } from "./ui";

type Tab = "publicar" | "texto" | "tarefas";

export function VideoEditor({ id }: { id: number }) {
  const video = useStore((s) => s.videos.find((v) => v.id === id));
  const missing = video === undefined;

  useEffect(() => {
    if (missing) openVideo(null);
  }, [missing]);

  if (!video) return null;
  return (
    <Modal label={`Vídeo ${video.title}`} variant="drawer" lightDismiss onClose={() => openVideo(null)}>
      <Editor video={video} />
    </Modal>
  );
}

function Editor({ video }: { video: Video }) {
  const close = useClose();
  const planning = useStore((s) => s.settings.planning);
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const uploads = useStore((s) => s.uploads);
  const openTasks = useStore((s) => s.tasks.filter((t) => t.videoId === video.id && !t.done).length);
  const channel = channels.find((c) => c.id === video.channelId);
  const upload = uploadOf(uploads, video.id);
  // O que já foi confirmado não muda aqui, para a tela nunca discordar do YouTube.
  const locked = upload !== undefined && (isOpen(upload) || isThere(upload));

  // Uma ideia ainda não tem o que publicar.
  const [tab, setTab] = useState<Tab>(video.stage === "ideia" ? "texto" : "publicar");
  const [confirming, setConfirming] = useState(false);
  // O texto digitado manda na tela; o banco recebe cópias pelo salvamento automático.
  const [text, setText] = useState({
    title: video.title,
    idea: video.idea,
    script: video.script,
    description: video.description,
    tags: video.tags.join(", "),
  });
  const autosave = useAutosave<VideoPatch>((patch) => updateVideo(video.id, patch));

  const edit = (key: "idea" | "script" | "description", value: string) => {
    setText((t) => ({ ...t, [key]: value }));
    autosave.change({ [key]: value });
  };

  const editTitle = (value: string) => {
    const title = value.replace(/\s*\n\s*/g, " ");
    setText((t) => ({ ...t, title }));
    if (title.trim()) autosave.change({ title });
    else autosave.discard("title");
  };

  const editTags = (value: string) => {
    setText((t) => ({ ...t, tags: value }));
    const tags = parseTags(value);
    if (tagsError(tags)) autosave.discard("tags");
    else autosave.change({ tags });
  };

  const remove = async () => {
    await autosave.flush();
    if (await deleteVideo(video.id)) toast("Vídeo excluído.");
  };

  const words = countWords(text.script);
  const tasks = openTasks ? `Tarefas (${openTasks})` : "Tarefas";

  return (
    <div className="editor" style={channelStyle(channel)}>
      <header className="editor-header">
        <Badge channel={channel} size="lg" />
        <select
          className="quiet"
          aria-label="Canal"
          value={video.channelId}
          disabled={locked}
          onChange={(e) => void updateVideo(video.id, { channelId: Number(e.target.value) })}
        >
          {channels.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <SaveNote status={autosave.status} />
        <IconButton label="Excluir vídeo" onClick={() => setConfirming(true)}>
          <Trash2 size={17} />
        </IconButton>
        <IconButton label="Fechar" onClick={close}>
          <X size={18} />
        </IconButton>
      </header>

      <div className="editor-title">
        <textarea
          rows={1}
          value={text.title}
          maxLength={TITLE_MAX}
          aria-label="Título"
          readOnly={locked}
          onChange={(e) => editTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          onBlur={() => {
            if (!text.title.trim()) setText((t) => ({ ...t, title: video.title }));
          }}
        />
        {text.title.length > TITLE_MAX - 20 && (
          <small className="muted">{text.title.length} de {TITLE_MAX}</small>
        )}
      </div>

      {planning && (
        <>
          <ol className="stepper" aria-label="Etapa">
            {STAGES.map((stage, index) => {
              const current = STAGES.findIndex((s) => s.id === video.stage);
              return (
                <li key={stage.id} className={index < current ? "past" : ""}>
                  <button
                    type="button"
                    aria-current={index === current ? "step" : undefined}
                    onClick={() => {
                      if (index !== current) void moveVideo(video.id, stage.id);
                    }}
                  >
                    {stage.label}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="editor-facts">
            <Field label="Projeto">
              <select
                value={video.projectId ?? 0}
                onChange={(e) => void updateVideo(video.id, { projectId: Number(e.target.value) || null })}
              >
                <option value={0}>Sem projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
            <div className="field">
              <span className="field-label">Formato</span>
              <Segmented
                label="Formato"
                value={video.format}
                options={FORMATS}
                onChange={(format) => void updateVideo(video.id, { format })}
              />
            </div>
          </div>
        </>
      )}

      <div className="tabs">
        <Segmented<Tab>
          label="Seção"
          value={tab}
          onChange={setTab}
          options={[
            { id: "publicar", label: "Publicar" },
            { id: "texto", label: planning ? "Roteiro" : "Anotações" },
            { id: "tarefas", label: tasks },
          ]}
        />
      </div>

      {tab === "publicar" && (
        <PublishForm
          video={video}
          channel={channel}
          upload={upload}
          autosave={autosave}
          description={text.description}
          tags={text.tags}
          onDescription={(value) => edit("description", value)}
          onTags={editTags}
        />
      )}

      {tab === "texto" && (
        <div className="editor-pane">
          <Field label={planning ? "Ideia" : "Anotações"} hint={planning ? undefined : "Só para você: não vai para o YouTube."}>
            <textarea
              className="grow"
              rows={planning ? 2 : 8}
              maxLength={10_000}
              value={text.idea}
              placeholder={planning ? "O que faz alguém clicar e ficar até o fim?" : undefined}
              onChange={(e) => edit("idea", e.target.value)}
            />
          </Field>
          {(planning || video.script) && (
            <Field
              label="Roteiro"
              hint={words > 0 && `${plural(words, "palavra", "palavras")}, cerca de ${speakingTime(words)} de fala`}
            >
              <textarea
                className="grow script"
                rows={10}
                maxLength={200_000}
                value={text.script}
                onChange={(e) => edit("script", e.target.value)}
              />
            </Field>
          )}
        </div>
      )}

      {tab === "tarefas" && (
        <div className="editor-pane">
          <TaskList videoId={video.id} />
        </div>
      )}

      {confirming && (
        <Confirm
          title="Excluir este vídeo?"
          action="Excluir vídeo"
          onConfirm={() => void remove()}
          onClose={() => setConfirming(false)}
        >
          O texto e as tarefas de “{video.title}” serão apagados daqui, sem volta. O arquivo no computador e o que já está
          no YouTube não mudam.
        </Confirm>
      )}
    </div>
  );
}

function SaveNote({ status }: { status: SaveStatus }) {
  const label = { idle: "", pending: "Salvando…", saved: "Salvo", error: "Não salvo" }[status];
  return (
    <span className={`save-note ${status}`} role="status">
      {label}
    </span>
  );
}
