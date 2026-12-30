import { useMemo, type CSSProperties } from "react";
import { NewVideoButton } from "../components/NewVideo";
import { TaskList } from "../components/TaskList";
import { Badge, Button, Empty, PageHeader, channelStyle } from "../components/ui";
import { addDays, dayOf, formatDay, relativeDay, timeOf, weekdayOf } from "../lib/dates";
import { useChannelMap, useNow, useTimeZone, useToday } from "../lib/hooks";
import { GRID_DAYS, layoutBlocks, upcoming } from "../lib/schedule";
import { statusLabel } from "../lib/publish";
import { STAGES } from "../lib/stages";
import { compose, go, openVideo, useStore } from "../lib/store";
import type { Channel, Video } from "../lib/types";
import { plural, t } from "../lib/i18n";

export function Home() {
  const today = useToday();
  const count = useStore((s) => s.videos.length);
  const channels = useStore((s) => s.channels.length);
  const planning = useStore((s) => s.settings.planning);
  const date = formatDay(today, { weekday: "long", day: "numeric", month: "long" });
  return (
    <>
      <PageHeader title={t("Visão geral")} note={t("Hoje é {date}. Aqui você vê o que vai sair e o que falta fazer.", { date })}>
        <NewVideoButton />
      </PageHeader>
      <div className="home-columns">
        <Upcoming today={today} />
        <section className="panel" aria-labelledby="tarefas">
          <h2 id="tarefas">{t("Tarefas")}</h2>
          <TaskList />
        </section>
      </div>
      {planning && count > 0 && <Pipeline />}
      {/* Com um canal só, o calendário já mostra a mesma coisa. */}
      {channels !== 1 && <Grid today={today} />}
    </>
  );
}

/** Grade de programação: um canal por linha, quatro semanas de dias. */
function Grid({ today }: { today: string }) {
  const channels = useStore((s) => s.channels);
  const videos = useStore((s) => s.videos);
  const planning = useStore((s) => s.settings.planning);
  const timeZone = useTimeZone();
  const days = useMemo(() => Array.from({ length: GRID_DAYS }, (_, i) => addDays(today, i)), [today]);
  const rows = useMemo(
    () =>
      channels.map((channel) => ({
        channel,
        blocks: layoutBlocks(
          videos.filter((v) => v.channelId === channel.id),
          today,
          timeZone,
        ),
      })),
    [channels, videos, today, timeZone],
  );
  const planned = rows.reduce((sum, row) => sum + row.blocks.length, 0);

  if (channels.length === 0) {
    return (
      <Empty title={t("Nenhum canal ainda")}>
        <p>{t("Com um canal, esta grade mostra o que está marcado para as próximas quatro semanas.")}</p>
        <Button onClick={() => go("canais")}>{t("Ir para Canais")}</Button>
      </Empty>
    );
  }

  return (
    <section className="weeks" aria-labelledby="semanas">
      <h2 id="semanas">{t("Próximas quatro semanas")}</h2>
      <p className="muted">{t("Cada linha é um canal e cada coluna é um dia. Clique em um dia para marcar um vídeo.")}</p>
      <div className="grid">
        <div className="grid-row grid-head">
          <p>
            {planned === 0 ? t("Nada marcado") : plural(planned, "vídeo marcado", "vídeos marcados")}
          </p>
          <div className="grid-days" aria-hidden="true">
            {days.map((day, index) => (
              <span key={day} className={dayClass(day, index)}>
                <small>
                  {index === 0 || day.endsWith("-01")
                    ? formatDay(day, { month: "short" }).replace(".", "")
                    : formatDay(day, { weekday: "narrow" })}
                </small>
                {Number(day.slice(8))}
              </span>
            ))}
          </div>
        </div>
        {rows.map(({ channel, blocks }) => (
          <div className="grid-row" key={channel.id} style={channelStyle(channel)}>
            <p className="grid-channel">
              <Badge channel={channel} />
              <span>{channel.name}</span>
            </p>
            <div
              className="grid-days"
              style={{ "--lanes": Math.max(1, ...blocks.map((b) => b.lane + 1)) } as CSSProperties}
            >
              {days.map((day, index) => (
                // Atalho de mouse; pelo teclado, "Novo vídeo" faz o mesmo.
                <button
                  key={day}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  className={`grid-cell ${dayClass(day, index)}`}
                  style={{ gridColumn: index + 1 }}
                  title={t("Planejar em {day}", { day: formatDay(day, { day: "numeric", month: "long" }) })}
                  onClick={() => compose({ channelId: channel.id, day })}
                />
              ))}
              {blocks.map((block) => (
                <button
                  key={block.video.id}
                  type="button"
                  className="grid-block"
                  style={{
                    gridColumn: `${block.column + 1} / span ${block.span}`,
                    gridRow: block.lane + 1,
                    animationDelay: `${block.column * 12}ms`,
                  }}
                  title={block.video.title}
                  onClick={() => openVideo(block.video.id)}
                >
                  <strong>{block.video.title}</strong>
                  <span>
                    {statusLabel(block.video.stage, planning)}, {timeOf(block.video.scheduledAt!, timeZone)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const dayClass = (day: string, index: number) =>
  [index === 0 && "today", [0, 6].includes(weekdayOf(day)) && "weekend"].filter(Boolean).join(" ");

const DOTS = 14;

/** Cada quadrado é um vídeo, na cor do canal. */
function Pipeline() {
  const videos = useStore((s) => s.videos);
  const channels = useChannelMap();
  return (
    <section className="pipeline" aria-label={t("Vídeos por etapa")}>
      {STAGES.map((stage) => {
        const inStage = videos
          .filter((v) => v.stage === stage.id)
          .sort((a, b) => a.position - b.position);
        return (
          <div key={stage.id} className="pipeline-stage">
            <button type="button" className="pipeline-link" onClick={() => go("producao")}>
              {t(stage.label)} <span>{inStage.length}</span>
            </button>
            <div className="dots">
              {inStage.slice(0, DOTS).map((video) => (
                <Dot key={video.id} video={video} channel={channels.get(video.channelId)} />
              ))}
              {inStage.length > DOTS && <small className="muted">+{inStage.length - DOTS}</small>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Dot({ video, channel }: { video: Video; channel: Channel | undefined }) {
  return (
    <button
      type="button"
      className="dot"
      style={channelStyle(channel)}
      title={video.title}
      aria-label={t("Abrir {title}", { title: video.title })}
      onClick={() => openVideo(video.id)}
    />
  );
}

const LIST_SIZE = 7;

function Upcoming({ today }: { today: string }) {
  const videos = useStore((s) => s.videos);
  const now = useNow();
  const { late, next } = useMemo(() => upcoming(videos, now), [videos, now]);
  const shown = [...late, ...next].slice(0, LIST_SIZE);
  const lateIds = new Set(late.map((v) => v.id));

  return (
    <section className="panel" aria-labelledby="proximos">
      <h2 id="proximos">{t("Próximos vídeos")}</h2>
      {shown.length === 0 ? (
        <>
          <p className="muted">{t("Nada marcado ainda. Os vídeos com data aparecem aqui, do mais próximo ao mais distante.")}</p>
          <Button className="panel-more" onClick={() => go("calendario")}>{t("Abrir calendário")}</Button>
        </>
      ) : (
        <ul className="rows">
          {shown.map((video) => (
            <VideoRow key={video.id} video={video} today={today} late={lateIds.has(video.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function VideoRow({ video, today, late }: { video: Video; today: string; late: boolean }) {
  const channels = useChannelMap();
  const planning = useStore((s) => s.settings.planning);
  const timeZone = useTimeZone();
  const day = dayOf(video.scheduledAt!, timeZone);
  return (
    <li>
      <button type="button" className="row" onClick={() => openVideo(video.id)}>
        <Badge channel={channels.get(video.channelId)} size="sm" />
        <span className="row-title">{video.title}</span>
        <span className="muted">{statusLabel(video.stage, planning)}</span>
        <time dateTime={video.scheduledAt!} className={late ? "late" : ""}>
          {late && `${t("Atrasado")}, `}
          {relativeDay(day, today)}, {timeOf(video.scheduledAt!, timeZone)}
        </time>
      </button>
    </li>
  );
}
