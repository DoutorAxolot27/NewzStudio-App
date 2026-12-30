import { DndContext, DragOverlay, PointerSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { CalendarDays, ListChecks } from "lucide-react";
import { memo, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NewVideoButton } from "../components/NewVideo";
import { Badge, PageHeader, channelStyle } from "../components/ui";
import { moveVideo } from "../lib/actions";
import { dayOf, relativeDay } from "../lib/dates";
import { dragAccessibility, useEdgeScroll, usePointer } from "../lib/drag";
import { useChannelMap, useTimeZone, useToday } from "../lib/hooks";
import { STAGES, isDelivered, neighborStage } from "../lib/stages";
import { openVideo, useStore } from "../lib/store";
import type { Channel, Project, Stage, Video } from "../lib/types";
import { t } from "../lib/i18n";

interface Target {
  stage: Stage;
  before: number | null;
}

export function Production() {
  const videos = useStore((s) => s.videos);
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const pointer = usePointer();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const byChannel = useChannelMap();
  const byProject = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const columns = useMemo(() => {
    const out = new Map<Stage, Video[]>(STAGES.map((s) => [s.id, []]));
    for (const video of videos) if (!hidden.has(video.channelId)) out.get(video.stage)?.push(video);
    for (const list of out.values()) list.sort((a, b) => a.position - b.position);
    return out;
  }, [videos, hidden]);

  const toggle = (id: number) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Lê as posições reais na tela, então rolagem e filtros não atrapalham a conta. */
  const targetFor = (active: number): Target | null => {
    const { x, y } = pointer.current;
    for (const column of board.current?.querySelectorAll<HTMLElement>("[data-stage]") ?? []) {
      const area = column.getBoundingClientRect();
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) continue;
      const stage = column.dataset.stage as Stage;
      for (const card of column.querySelectorAll<HTMLElement>("[data-card]")) {
        const id = Number(card.dataset.card);
        const box = card.getBoundingClientRect();
        if (id !== active && y < box.top + box.height / 2) return { stage, before: id };
      }
      return { stage, before: null };
    }
    return null;
  };

  useEdgeScroll(dragging !== null, pointer, board, () => {
    const next = dragging === null ? null : targetFor(dragging);
    setTarget((t) => (t?.stage === next?.stage && t?.before === next?.before ? t : next));
  });

  const finish = () => {
    setDragging(null);
    setTarget(null);
  };

  const active = videos.find((v) => v.id === dragging);

  return (
    <div className="fill">
      <PageHeader title={t("Produção")}>
        <fieldset className="filters">
          <legend className="sr-only">{t("Mostrar canais")}</legend>
          {channels.map((channel) => (
            <label key={channel.id} title={channel.name}>
              <input
                type="checkbox"
                aria-label={channel.name}
                checked={!hidden.has(channel.id)}
                onChange={() => toggle(channel.id)}
              />
              <Badge channel={channel} />
            </label>
          ))}
        </fieldset>
        <NewVideoButton />
      </PageHeader>
      <DndContext
        sensors={sensors}
        autoScroll={false}
        accessibility={dragAccessibility()}
        onDragStart={({ active }) => setDragging(active.data.current?.id ?? null)}
        onDragCancel={finish}
        onDragEnd={({ active }) => {
          const id = active.data.current?.id as number;
          const drop = targetFor(id);
          if (drop) {
            void moveVideo(id, drop.stage, drop.before);
            setLanded(id);
          }
          finish();
        }}
      >
        <div className="board" ref={board}>
          {STAGES.map((stage) => (
            <Column
              key={stage.id}
              stage={stage.id}
              label={t(stage.label)}
              videos={columns.get(stage.id) ?? []}
              channels={byChannel}
              projects={byProject}
              target={target?.stage === stage.id ? target : null}
              dragging={dragging}
              landed={landed}
            />
          ))}
        </div>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {active && (
              <CardFace
                video={active}
                channel={byChannel.get(active.channelId)}
                project={byProject.get(active.projectId ?? 0)}
                lifted
              />
            )}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
    </div>
  );
}

function Column({ stage, label, videos, channels, projects, target, dragging, landed }: {
  stage: Stage;
  label: string;
  videos: Video[];
  channels: Map<number, Channel>;
  projects: Map<number, Project>;
  target: Target | null;
  dragging: number | null;
  landed: number | null;
}) {
  return (
    <section
      className={`column ${target ? "over" : ""}`}
      data-stage={stage}
      aria-label={`${label}, ${videos.length}`}
    >
      <h2>
        {label} <span>{videos.length}</span>
      </h2>
      <div className="column-cards" data-scroll>
        {videos.map((video) => (
          <div key={video.id} className="slot">
            {target?.before === video.id && <div className="drop-line" />}
            <Card
              video={video}
              channel={channels.get(video.channelId)}
              project={projects.get(video.projectId ?? 0)}
              ghost={dragging === video.id}
              landed={landed === video.id}
            />
          </div>
        ))}
        {target?.before === null && <div className="drop-line" />}
      </div>
    </section>
  );
}

const Card = memo(function Card({ video, channel, project, ghost, landed }: {
  video: Video;
  channel: Channel | undefined;
  project: Project | undefined;
  ghost: boolean;
  landed: boolean;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `video-${video.id}`,
    data: { id: video.id },
    attributes: { roleDescription: t("cartão") },
  });
  return (
    <div
      ref={setNodeRef}
      data-card={video.id}
      className={`card-shell ${ghost ? "ghost" : ""} ${landed ? "landed" : ""}`}
      {...attributes}
      {...listeners}
      onClick={() => openVideo(video.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          openVideo(video.id);
        }
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        const next = event.altKey && step ? neighborStage(video.stage, step) : null;
        if (next) {
          event.preventDefault();
          void moveVideo(video.id, next);
        }
      }}
    >
      <CardFace video={video} channel={channel} project={project} />
    </div>
  );
});

function CardFace({ video, channel, project, lifted = false }: {
  video: Video;
  channel: Channel | undefined;
  project: Project | undefined;
  lifted?: boolean;
}) {
  const today = useToday();
  const timeZone = useTimeZone();
  const total = useStore((s) => s.tasks.reduce((n, t) => n + (t.videoId === video.id ? 1 : 0), 0));
  const done = useStore((s) => s.tasks.reduce((n, t) => n + (t.videoId === video.id && t.done ? 1 : 0), 0));
  const day = video.scheduledAt ? dayOf(video.scheduledAt, timeZone) : null;
  const late = day !== null && day < today && !isDelivered(video.stage);

  return (
    <article className={`card ${lifted ? "lifted" : ""}`} style={channelStyle(channel)}>
      <div className="card-top">
        <Badge channel={channel} size="sm" />
        {project && <span className="muted clip">{project.title}</span>}
        {video.format !== "video" && <span className="tag">{video.format === "short" ? t("Short") : t("Live")}</span>}
      </div>
      <p className="card-title">{video.title}</p>
      {(day || total > 0) && (
        <p className="card-meta">
          {day && (
            <span className={late ? "late" : ""}>
              <CalendarDays size={13} /> {relativeDay(day, today)}
            </span>
          )}
          {total > 0 && (
            <span>
              <ListChecks size={13} /> {done}/{total}
            </span>
          )}
        </p>
      )}
    </article>
  );
}
