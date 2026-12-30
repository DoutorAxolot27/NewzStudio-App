import { Plus, X } from "lucide-react";
import { useState } from "react";
import { createTask, deleteTask, updateTask } from "../lib/actions";
import { relativeDay } from "../lib/dates";
import { useChannelMap, useToday } from "../lib/hooks";
import { openVideo, useStore } from "../lib/store";
import type { Task } from "../lib/types";
import { Badge, IconButton } from "./ui";
import { t } from "../lib/i18n";

/** Com `videoId`, mostra as tarefas daquele vídeo. Sem ele, todas as abertas e as feitas agora. */
export function TaskList({ videoId }: { videoId?: number }) {
  const tasks = useStore((s) => s.tasks);
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [busy, setBusy] = useState(false);
  // Uma tarefa concluída aqui continua visível até sair da tela, para poder desfazer.
  const [justDone, setJustDone] = useState<ReadonlySet<number>>(new Set());

  const visible = tasks
    .filter((t) => (videoId === undefined ? !t.done || justDone.has(t.id) : t.videoId === videoId))
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.id - b.id);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const task = await createTask({ title, videoId: videoId ?? null, dueOn: dueOn || null });
    setBusy(false);
    if (!task) return;
    setTitle("");
    setDueOn("");
  };

  const toggle = (task: Task) => {
    setJustDone((ids) => new Set(ids).add(task.id));
    void updateTask(task.id, { done: !task.done });
  };

  return (
    <div className="tasks">
      <form className="task-add" onSubmit={add}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder={t("Nova tarefa")}
          aria-label={t("Nova tarefa")}
        />
        <input
          type="date"
          value={dueOn}
          min="2020-01-01"
          max="2100-12-31"
          onChange={(e) => setDueOn(e.target.value)}
          aria-label={t("Prazo da tarefa")}
        />
        <IconButton label={t("Adicionar tarefa")} type="submit" disabled={!title.trim() || busy}>
          <Plus size={17} />
        </IconButton>
      </form>
      {visible.length === 0 ? (
        <p className="muted tasks-empty">{t("Nenhuma tarefa aberta.")}</p>
      ) : (
        <ul>
          {visible.map((task) => (
            <TaskRow key={task.id} task={task} showVideo={videoId === undefined} onToggle={toggle} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskRow({ task, showVideo, onToggle }: {
  task: Task;
  showVideo: boolean;
  onToggle: (task: Task) => void;
}) {
  const today = useToday();
  const channels = useChannelMap();
  const video = useStore((s) => (showVideo ? s.videos.find((v) => v.id === task.videoId) : undefined));
  const late = !task.done && task.dueOn !== null && task.dueOn < today;

  return (
    <li className={`task ${task.done ? "done" : ""}`}>
      <label>
        <input type="checkbox" checked={task.done} onChange={() => onToggle(task)} />
        <span>{task.title}</span>
      </label>
      {task.dueOn && (
        <time dateTime={task.dueOn} className={late ? "late" : "muted"}>
          {relativeDay(task.dueOn, today)}
        </time>
      )}
      {video && (
        <button type="button" className="task-video" onClick={() => openVideo(video.id)} title={video.title}>
          <Badge channel={channels.get(video.channelId)} size="sm" />
          <span className="sr-only">{t("Abrir {title}", { title: video.title })}</span>
        </button>
      )}
      <IconButton label={t("Excluir tarefa {title}", { title: task.title })} className="reveal" onClick={() => void deleteTask(task.id)}>
        <X size={15} />
      </IconButton>
    </li>
  );
}
