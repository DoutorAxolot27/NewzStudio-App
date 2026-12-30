import { Check, FileVideo, Plus, SlidersHorizontal, Trash2, Tv, Upload as UploadIcon } from "lucide-react";
import { useState } from "react";
import { Trash } from "../components/Trash";
import { UploadCard } from "../components/UploadCard";
import { Badge, Button, ChannelPicker, IconButton, PageHeader, Segmented, channelStyle } from "../components/ui";
import { createFromFiles, deleteVideo } from "../lib/actions";
import { useChannelMap, useNow, useTimeZone, useToday } from "../lib/hooks";
import { formatDuration, isOpen, missing, presetOf, tellMissing, tellPreset, toPublish, visibilityLabel, when } from "../lib/publish";
import { connect, editPreset, openVideo, useStore } from "../lib/store";
import type { Video } from "../lib/types";
import { t } from "../lib/i18n";

type Kind = "todos" | "videos" | "shorts";

export function Publish() {
  const videos = useStore((s) => s.videos);
  const uploads = useStore((s) => s.uploads);
  const channels = useChannelMap();
  const byId = new Map(videos.map((v) => [v.id, v]));
  const [kind, setKind] = useState<Kind>("todos");
  const [trash, setTrash] = useState(false);
  const short = (video: Video | undefined) => video?.format === "short";
  const queue = toPublish(videos, uploads);
  const listed = [...new Set([...queue, ...uploads.flatMap((u) => byId.get(u.videoId) ?? [])])];
  const shorts = listed.filter(short).length;
  const shows = (video: Video | undefined) => kind === "todos" || short(video) === (kind === "shorts");
  const waiting = queue.filter(shows);
  const sent = uploads.filter((u) => shows(byId.get(u.videoId)));
  const open = sent.filter(isOpen);
  const past = sent.filter((u) => !isOpen(u)).reverse();

  const cards = (list: typeof uploads) => (
    <ul className="uploads">
      {list.map((upload) => {
        const video = byId.get(upload.videoId);
        return (
          <li key={upload.id}>
            <UploadCard upload={upload} channel={channels.get(video?.channelId ?? 0)} title={video?.title ?? upload.title} />
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="narrow wide">
      <PageHeader title={t("Publicar")}>
        <Button kind="ghost" onClick={() => setTrash(true)}>
          <Trash2 size={15} /> {t("Lixeira")}
        </Button>
      </PageHeader>
      <Intake empty={listed.length === 0} />
      {listed.length > 0 && (
        <div className="kinds">
          <Segmented<Kind>
            label={t("Mostrar")}
            value={kind}
            onChange={setKind}
            options={[
              { id: "todos", label: t("Todos ({count})", { count: listed.length }) },
              { id: "videos", label: t("Vídeos longos ({count})", { count: listed.length - shorts }) },
              { id: "shorts", label: t("Shorts ({count})", { count: shorts }) },
            ]}
          />
        </div>
      )}
      {listed.length > 0 && waiting.length + sent.length === 0 && (
        <p className="muted none">{kind === "shorts" ? t("Nenhum Short por aqui.") : t("Nenhum vídeo longo por aqui.")}</p>
      )}
      {open.length > 0 && (
        <section className="queue" aria-labelledby="enviando">
          <h2 id="enviando">{t("Enviando")}</h2>
          {cards(open)}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="queue" aria-labelledby="para-publicar">
          <h2 id="para-publicar">{t("Para publicar")}</h2>
          <ul className="waiting-list">
            {waiting.map((video) => (
              <Waiting key={video.id} video={video} />
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="queue" aria-labelledby="enviados">
          <h2 id="enviados">{t("Enviados")}</h2>
          {cards(past)}
        </section>
      )}
      {trash && <Trash onClose={() => setTrash(false)} />}
    </div>
  );
}

/** Onde o vídeo entra: primeiro o canal, depois o arquivo. Com a lista vazia, ocupa mais espaço. */
function Intake({ empty }: { empty: boolean }) {
  const channels = useStore((s) => s.channels);
  const publishTo = useStore((s) => s.publishTo);
  const presets = useStore((s) => s.presets);
  const connections = useStore((s) => s.connections);
  const channel = channels.find((c) => c.id === publishTo) ?? channels[0];
  if (!channel) {
    return (
      <section className="start" aria-label={t("Começar")}>
        <Tv size={30} strokeWidth={1.6} />
        <h2>{t("Primeiro, conecte seu canal do YouTube")}</h2>
        <p className="muted">{t("Você entra na página do Google e escolhe o canal. Só precisa fazer isso uma vez.")}</p>
        <Button kind="primary" onClick={() => connect(null)}>
          <Plus size={16} /> {t("Conectar canal")}
        </Button>
      </section>
    );
  }
  const ready = tellPreset(presetOf(presets, channel.id, "video"));
  const link = connections.find((c) => c.channelId === channel.id);
  return (
    <section className="intake" style={channelStyle(channel)} aria-label={t("Adicionar vídeo")}>
      <div className="intake-channel">
        <h2>{t("Canal")}</h2>
        <ChannelPicker
          channels={channels}
          value={channel.id}
          onChange={(id) => useStore.setState({ publishTo: id })}
        />
        <Button kind="ghost" onClick={() => connect(null)}>
          <Plus size={15} /> {t("Conectar outro canal")}
        </Button>
      </div>
      {link?.status !== "ok" && (
        <div className="notice ask">
          <p>
            {link
              ? t("A autorização de “{channel}” venceu. Conecte de novo para enviar.", { channel: channel.name })
              : t("“{channel}” ainda não está conectado ao YouTube. Dá para preparar o vídeo e conectar depois.", { channel: channel.name })}
          </p>
          <Button onClick={() => connect(channel.id)}>{link ? t("Conectar de novo") : t("Conectar")}</Button>
        </div>
      )}
      <div className={`drop ${empty ? "tall" : ""}`}>
        <UploadIcon className="drop-icon" size={empty ? 30 : 24} strokeWidth={1.7} />
        <div>
          <h2>{t("Solte o vídeo aqui")}</h2>
          <p className="muted">{t("Pode ser mais de um. Nada vai para o YouTube antes de você conferir.")}</p>
        </div>
        <Button kind="primary" onClick={() => void createFromFiles(channel.id)}>
          <FileVideo size={16} /> {t("Escolher vídeo")}
        </Button>
      </div>
      <div className="intake-preset">
        <p className="muted">
          {ready ? t("Já vêm prontos: {list}.", { list: ready }) : t("Título, descrição e horários que se repetem podem vir prontos.")}
        </p>
        <Button kind="ghost" onClick={() => editPreset({ channelId: channel.id, format: "video" })}>
          <SlidersHorizontal size={15} /> {t("Padrão do canal")}
        </Button>
      </div>
    </section>
  );
}

function Waiting({ video }: { video: Video }) {
  const channel = useChannelMap().get(video.channelId);
  const connection = useStore((s) => s.connections.find((c) => c.channelId === video.channelId));
  const now = useNow();
  const today = useToday();
  const timeZone = useTimeZone();
  const left = missing(video, connection, now);
  const plan =
    video.visibility === "scheduled" && video.scheduledAt
      ? t("Agendado para {when}", { when: when(video.scheduledAt, today, timeZone) })
      : visibilityLabel(video.visibility);
  const seconds = video.file?.shape?.seconds;
  return (
    <li className="waiting-item">
      <button type="button" className="waiting-row" onClick={() => openVideo(video.id)}>
        <Badge channel={channel} />
        <span className="waiting-text">
          <strong>{video.title}</strong>
          <span className="muted small">{tellMissing(left) || plan}</span>
        </span>
        <span className="waiting-kind">
          {video.format === "short" && <span className="tag">{t("Short")}</span>}
          {seconds !== undefined && formatDuration(seconds)}
        </span>
        <span className={`waiting-state ${left.length ? "" : "ready"}`}>
          {left.length ? t("Preencher") : <><Check size={14} strokeWidth={2.6} /> {t("Conferir e enviar")}</>}
        </span>
      </button>
      <IconButton label={t("Excluir {title}", { title: video.title })} onClick={() => void deleteVideo(video.id)}>
        <Trash2 size={16} />
      </IconButton>
    </li>
  );
}
