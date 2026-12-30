import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Badge, Button, IconButton, PageHeader, Segmented, channelStyle } from "../components/ui";
import { updateVideo } from "../lib/actions";
import {
  DEFAULT_TIME,
  addDays,
  addMonths,
  dayOf,
  formatDay,
  monthGrid,
  timeOf,
  toInstant,
  weekOf,
  weekTitle,
} from "../lib/dates";
import { dragAccessibility } from "../lib/drag";
import { useChannelMap, useTimeZone, useToday } from "../lib/hooks";
import { compose, openVideo, useStore } from "../lib/store";
import type { Channel, Video } from "../lib/types";
import { t } from "../lib/i18n";

const TRAY = "sem-data";
type Mode = "mes" | "semana";

const WEEKDAY_ROW = 33;
const DAY_HEADER = 34;
const CHIP = 43;

/** Quantos vídeos cabem em um dia do mês sem cortar nenhum ao meio. */
function useDayLimit(month: RefObject<HTMLElement | null>, weeks: number): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = month.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => entry && setHeight(entry.contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, [month]);
  return Math.max(1, Math.floor(((height - WEEKDAY_ROW) / weeks - DAY_HEADER) / CHIP));
}

export function Calendar() {
  const videos = useStore((s) => s.videos);
  const weekStart = useStore((s) => s.settings.weekStart);
  const channels = useChannelMap();
  const timeZone = useTimeZone();
  const today = useToday();
  const [mode, setMode] = useState<Mode>("mes");
  const [cursor, setCursor] = useState(today);
  const [dragging, setDragging] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const days = mode === "mes" ? monthGrid(cursor, weekStart) : weekOf(cursor, weekStart);
  const month = useRef<HTMLDivElement>(null);
  const limit = useDayLimit(month, days.length / 7);
  const { byDay, loose } = useMemo(() => {
    const byDay = new Map<string, Video[]>();
    const loose: Video[] = [];
    for (const video of videos) {
      if (!video.scheduledAt) {
        if (video.stage !== "publicado") loose.push(video);
        continue;
      }
      const day = dayOf(video.scheduledAt, timeZone);
      const list = byDay.get(day);
      if (list) list.push(video);
      else byDay.set(day, [video]);
    }
    for (const list of byDay.values()) list.sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
    loose.sort((a, b) => b.id - a.id);
    return { byDay, loose };
  }, [videos, timeZone]);

  const step = (direction: 1 | -1) =>
    setCursor((day) => (mode === "mes" ? addMonths(day, direction) : addDays(day, 7 * direction)));

  const reschedule = (id: number, destination: string) => {
    const video = videos.find((v) => v.id === id);
    if (!video) return;
    if (destination === TRAY) {
      if (video.scheduledAt) void updateVideo(id, { scheduledAt: null });
      return;
    }
    // Trocar de dia mantém o horário que já estava marcado.
    const time = video.scheduledAt ? timeOf(video.scheduledAt, timeZone) : DEFAULT_TIME;
    const scheduledAt = toInstant(destination, time, timeZone);
    if (scheduledAt !== video.scheduledAt) void updateVideo(id, { scheduledAt });
  };

  const title =
    mode === "mes"
      ? formatDay(cursor, { month: "long", year: "numeric" })
      : weekTitle(days[0]!, days[6]!);
  const active = videos.find((v) => v.id === dragging);

  return (
    <div className="fill">
      <PageHeader title={title.charAt(0).toUpperCase() + title.slice(1)}>
        <div className="pager">
          <IconButton label={mode === "mes" ? t("Mês anterior") : t("Semana anterior")} onClick={() => step(-1)}>
            <ChevronLeft size={18} />
          </IconButton>
          <Button onClick={() => setCursor(today)}>{t("Hoje")}</Button>
          <IconButton label={mode === "mes" ? t("Próximo mês") : t("Próxima semana")} onClick={() => step(1)}>
            <ChevronRight size={18} />
          </IconButton>
        </div>
        <Segmented<Mode>
          label={t("Período")}
          value={mode}
          onChange={setMode}
          options={[
            { id: "mes", label: t("Mês") },
            { id: "semana", label: t("Semana") },
          ]}
        />
      </PageHeader>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        autoScroll={false}
        accessibility={dragAccessibility()}
        onDragStart={({ active }) => setDragging(active.data.current?.id ?? null)}
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ active, over }) => {
          setDragging(null);
          if (over) reschedule(active.data.current?.id, String(over.id));
        }}
      >
        <div className="calendar">
          <div ref={month} className={`month ${mode}`}>
            {days.slice(0, 7).map((day) => (
              <p key={day} className="weekday">
                {formatDay(day, { weekday: "short" }).replace(".", "")}
              </p>
            ))}
            {days.map((day) => (
              <Day
                key={day}
                day={day}
                today={today}
                outside={mode === "mes" && day.slice(0, 7) !== cursor.slice(0, 7)}
                videos={byDay.get(day) ?? []}
                channels={channels}
                timeZone={timeZone}
                dragging={dragging}
                limit={mode === "mes" ? limit : Number.POSITIVE_INFINITY}
                onMore={() => {
                  setCursor(day);
                  setMode("semana");
                }}
              />
            ))}
          </div>
          <Tray videos={loose} channels={channels} dragging={dragging} />
        </div>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {active && <ChipFace video={active} channel={channels.get(active.channelId)} lifted />}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
    </div>
  );
}

function Day({ day, today, outside, videos, channels, timeZone, dragging, limit, onMore }: {
  day: string;
  today: string;
  outside: boolean;
  videos: Video[];
  channels: Map<number, Channel>;
  timeZone: string;
  dragging: number | null;
  limit: number;
  onMore: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const label = formatDay(day, { day: "numeric", month: "long" });
  const rest = videos.length - limit;
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      data-day={day}
      className={[
        "day",
        day === today && "today",
        day < today && "past",
        outside && "outside",
        isOver && "over",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <header>
        <span>{Number(day.slice(8))}</span>
        {rest > 0 && (
          <button type="button" className="more" onClick={onMore} aria-label={t("Ver mais {count} em {day}", { count: rest, day: label })}>
            +{rest}
          </button>
        )}
        <IconButton label={t("Novo vídeo em {day}", { day: label })} className="reveal" onClick={() => compose({ day })}>
          <Plus size={14} />
        </IconButton>
      </header>
      {videos.slice(0, limit).map((video) => (
        <Chip
          key={video.id}
          video={video}
          channel={channels.get(video.channelId)}
          time={timeOf(video.scheduledAt!, timeZone)}
          ghost={dragging === video.id}
        />
      ))}
    </section>
  );
}

function Tray({ videos, channels, dragging }: {
  videos: Video[];
  channels: Map<number, Channel>;
  dragging: number | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <aside ref={setNodeRef} className={`tray ${isOver ? "over" : ""}`} aria-label={t("Vídeos sem data")}>
      <h2>{t("Sem data")}</h2>
      {videos.length === 0 ? (
        <p className="muted small">{t("Vídeos sem data ficam aqui. Arraste um até o dia, ou de volta para tirar a data.")}</p>
      ) : (
        <div className="tray-list">
          {videos.map((video) => (
            <Chip
              key={video.id}
              video={video}
              channel={channels.get(video.channelId)}
              ghost={dragging === video.id}
            />
          ))}
        </div>
      )}
    </aside>
  );
}

function Chip({ video, channel, time, ghost }: {
  video: Video;
  channel: Channel | undefined;
  time?: string;
  ghost: boolean;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `video-${video.id}`,
    data: { id: video.id },
    attributes: { roleDescription: t("vídeo") },
  });
  return (
    <div
      ref={setNodeRef}
      className={ghost ? "chip-shell ghost" : "chip-shell"}
      title={[time, channel?.name, video.title].filter(Boolean).join(", ")}
      data-chip={video.id}
      {...attributes}
      {...listeners}
      onClick={() => openVideo(video.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter") openVideo(video.id);
      }}
    >
      <ChipFace video={video} channel={channel} time={time} />
    </div>
  );
}

function ChipFace({ video, channel, time, lifted = false }: {
  video: Video;
  channel: Channel | undefined;
  time?: string;
  lifted?: boolean;
}) {
  return (
    <div className={`chip ${lifted ? "lifted" : ""}`} style={channelStyle(channel)}>
      <Badge channel={channel} size="sm" />
      <span className="chip-title">{video.title}</span>
      {time && <time>{time}</time>}
    </div>
  );
}
