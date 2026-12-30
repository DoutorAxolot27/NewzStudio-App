import { SlidersHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { deleteVideo, moveVideo, switchVideo, updateVideo } from "../lib/actions";
import { useAutosave, type SaveStatus } from "../lib/hooks";
import { formatClash, formatDuration, isOpen, isThere, presetFormat, uploadOf } from "../lib/publish";
import { FORMATS, STAGES } from "../lib/stages";
import { editPreset, openVideo, useStore } from "../lib/store";
import { TITLE_MAX, countWords, parseTags, speakingTime, tagsError } from "../lib/text";
import type { Video, VideoPatch } from "../lib/types";
import { PublishForm } from "./PublishForm";
import { TaskList } from "./TaskList";
import { Badge, Button, Field, IconButton, Modal, Segmented, channelStyle, useClose } from "./ui";
import { labeled, plural, t } from "../lib/i18n";

type Tab = "publicar" | "texto" | "tarefas";

export function VideoEditor({ id }: { id: number }) {
  const video = useStore((s) => s.videos.find((v) => v.id === id));
  const missing = video === undefined;

  useEffect(() => {
    if (missing) openVideo(null);
  }, [missing]);

  if (!video) return null;
  return (
    <Modal label={t("Vídeo {title}", { title: video.title })} variant="drawer" lightDismiss onClose={() => openVideo(null)}>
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
  // O texto digitado manda na tela; o banco recebe cópias pelo salvamento automático.
  const [text, setText] = useState({
    title: video.title,
    idea: video.idea,
    script: video.script,
    description: video.description,
    tags: video.tags.join(", "),
  });
  const autosave = useAutosave<VideoPatch>((patch) => updateVideo(video.id, patch));

  // O padrão do canal pode mudar textos por aqui. O que está sendo digitado tem preferência.
  const refilled = useStore((s) => s.refilled);
  const applied = useRef(refilled);
  useEffect(() => {
    if (applied.current === refilled) return;
    applied.current = refilled;
    const changed = refilled.get(video.id);
    if (!changed) return;
    const next: Partial<typeof text> = {};
    for (const key of ["title", "idea", "script", "description"] as const) {
      if (changed[key] !== undefined && !autosave.holds(key)) next[key] = changed[key];
    }
    if (changed.tags && !autosave.holds("tags")) next.tags = changed.tags.join(", ");
    setText((t) => ({ ...t, ...next }));
  }, [refilled, video.id, autosave.holds]);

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

  const words = countWords(text.script);
  const clash = locked ? null : formatClash(video.format, video.file);
  const seconds = video.file?.shape?.seconds;
  const tasks = openTasks ? t("Tarefas ({count})", { count: openTasks }) : t("Tarefas");

  return (
    <div className="editor" style={channelStyle(channel)}>
      <header className="editor-header">
        <Badge channel={channel} size="lg" />
        <select
          className="quiet"
          aria-label={t("Canal")}
          value={video.channelId}
          disabled={locked}
          onChange={(e) => void switchVideo(video.id, { channelId: Number(e.target.value) })}
        >
          {channels.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <SaveNote status={autosave.status} />
        <Button
          className="danger-text"
          title={t("Vai para a lixeira. O arquivo e o que está no YouTube não mudam.")}
          onClick={() => void deleteVideo(video.id)}
        >
          <Trash2 size={15} /> {t("Excluir")}
        </Button>
        <IconButton label={t("Fechar")} onClick={close}>
          <X size={18} />
        </IconButton>
      </header>

      <div className="editor-title">
        <Field
          label={t("Título")}
          hint={locked ? t("Depois do envio, mude pelo YouTube Studio.") : t("{count} de {total}", { count: text.title.length, total: TITLE_MAX })}
        >
          <textarea
            rows={1}
            value={text.title}
            maxLength={TITLE_MAX}
            readOnly={locked}
            onChange={(e) => editTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            onBlur={() => {
              if (!text.title.trim()) setText((t) => ({ ...t, title: video.title }));
            }}
          />
        </Field>
        <div className="editor-kind">
          <Segmented
            label={t("Tipo de vídeo")}
            value={video.format}
            disabled={locked}
            // Lives só interessam a quem planeja: o envio é sempre de um arquivo.
            options={labeled(planning || video.format === "live" ? FORMATS : FORMATS.filter((f) => f.id !== "live"))}
            onChange={(format) => void switchVideo(video.id, { format })}
          />
          {seconds !== undefined && <span className="muted">{formatDuration(seconds)}</span>}
          {!locked && (
            <Button onClick={() => editPreset({ channelId: video.channelId, format: presetFormat(video.format) })}>
              <SlidersHorizontal size={15} /> {t("Padrão do canal")}
            </Button>
          )}
        </div>
        {clash && <p className="clash small">{clash}</p>}
      </div>

      {planning && (
        <>
          <ol className="stepper" aria-label={t("Etapa")}>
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
                    {t(stage.label)}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="editor-facts">
            <Field label={t("Projeto")}>
              <select
                value={video.projectId ?? 0}
                onChange={(e) => void updateVideo(video.id, { projectId: Number(e.target.value) || null })}
              >
                <option value={0}>{t("Sem projeto")}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
          </div>
        </>
      )}

      <div className="tabs">
        <Segmented<Tab>
          label={t("Seção")}
          value={tab}
          onChange={setTab}
          options={[
            { id: "publicar", label: t("Publicar") },
            { id: "texto", label: planning ? t("Roteiro") : t("Anotações") },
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
          <Field label={planning ? t("Ideia") : t("Anotações")} hint={planning ? undefined : t("Só para você: não vai para o YouTube.")}>
            <textarea
              className="grow"
              rows={planning ? 2 : 8}
              maxLength={10_000}
              value={text.idea}
              placeholder={planning ? t("O que faz alguém clicar e ficar até o fim?") : undefined}
              onChange={(e) => edit("idea", e.target.value)}
            />
          </Field>
          {(planning || video.script) && (
            <Field
              label={t("Roteiro")}
              hint={words > 0 && t("{words}, cerca de {time} de fala", { words: plural(words, "palavra", "palavras"), time: speakingTime(words) })}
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
    </div>
  );
}

function SaveNote({ status }: { status: SaveStatus }) {
  const label = { idle: "", pending: t("Salvando…"), saved: t("Salvo"), error: t("Não salvo") }[status];
  return (
    <span className={`save-note ${status}`} role="status">
      {label}
    </span>
  );
}
