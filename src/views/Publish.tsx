import { ArrowRight, Check, FileVideo, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { Trash } from "../components/Trash";
import { UploadCard } from "../components/UploadCard";
import { Badge, Button, ChannelPicker, IconButton, PageHeader, Segmented, channelStyle } from "../components/ui";
import { createFromFiles, deleteVideo } from "../lib/actions";
import { useChannelMap, useNow, useTimeZone, useToday } from "../lib/hooks";
import { firstSteps, formatDuration, isOpen, missing, presetOf, tellMissing, tellPreset, toPublish, visibilityLabel, when } from "../lib/publish";
import { connect, editPreset, openVideo, useStore } from "../lib/store";
import type { Video } from "../lib/types";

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
      <PageHeader title="Publicar">
        <Button onClick={() => setTrash(true)}>
          <Trash2 size={15} /> Lixeira
        </Button>
      </PageHeader>
      <FirstSteps />
      <Intake />
      {listed.length > 0 && (
        <div className="kinds">
          <Segmented<Kind>
            label="Mostrar"
            value={kind}
            onChange={setKind}
            options={[
              { id: "todos", label: `Todos (${listed.length})` },
              { id: "videos", label: `Vídeos longos (${listed.length - shorts})` },
              { id: "shorts", label: `Shorts (${shorts})` },
            ]}
          />
        </div>
      )}
      {listed.length > 0 && waiting.length + sent.length === 0 && (
        <p className="muted none">{kind === "shorts" ? "Nenhum Short por aqui." : "Nenhum vídeo longo por aqui."}</p>
      )}
      {open.length > 0 && (
        <section className="queue" aria-labelledby="enviando">
          <h2 id="enviando">Enviando</h2>
          {cards(open)}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="queue" aria-labelledby="para-publicar">
          <h2 id="para-publicar">Para publicar</h2>
          <ul className="waiting-list">
            {waiting.map((video) => (
              <Waiting key={video.id} video={video} />
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="queue" aria-labelledby="enviados">
          <h2 id="enviados">Enviados</h2>
          {cards(past)}
        </section>
      )}
      {trash && <Trash onClose={() => setTrash(false)} />}
    </div>
  );
}

/** Onde o vídeo entra. A cor é a do canal escolhido: é para lá que ele vai. */
function Intake() {
  const channels = useStore((s) => s.channels);
  const publishTo = useStore((s) => s.publishTo);
  const presets = useStore((s) => s.presets);
  const channel = channels.find((c) => c.id === publishTo) ?? channels[0];
  if (!channel) return null;
  const ready = tellPreset(presetOf(presets, channel.id, "video"));
  return (
    <section className="intake" style={channelStyle(channel)} aria-label="Adicionar vídeo">
      <div className="intake-call">
        <div>
          <h2>Solte o vídeo aqui</h2>
          <p>Ou escolha no computador. Pode ser mais de um.</p>
        </div>
        <Button kind="primary" onClick={() => void createFromFiles(channel.id)}>
          <FileVideo size={16} /> Escolher vídeo
        </Button>
      </div>
      {channels.length > 1 && (
        <ChannelPicker
          channels={channels}
          value={channel.id}
          onChange={(id) => useStore.setState({ publishTo: id })}
        />
      )}
      <div className="intake-preset">
        <p>{ready ? `Já vêm prontos: ${ready}.` : "Título, descrição e horários que se repetem podem vir prontos."}</p>
        <Button onClick={() => editPreset({ channelId: channel.id, format: "video" })}>
          <SlidersHorizontal size={15} /> Padrão do canal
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
      ? `Agendado para ${when(video.scheduledAt, today, timeZone)}`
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
          {video.format === "short" && <span className="tag">Short</span>}
          {seconds !== undefined && formatDuration(seconds)}
        </span>
        <span className={`waiting-state ${left.length ? "" : "ready"}`}>
          {left.length ? "Preencher" : <><Check size={14} strokeWidth={2.6} /> Conferir e enviar</>}
        </span>
      </button>
      <IconButton label={`Excluir ${video.title}`} onClick={() => void deleteVideo(video.id)}>
        <Trash2 size={16} />
      </IconButton>
    </li>
  );
}

/** Guia até o primeiro vídeo enviado; depois some. */
function FirstSteps() {
  const videos = useStore((s) => s.videos);
  const uploads = useStore((s) => s.uploads);
  const connections = useStore((s) => s.connections);
  const channels = useStore((s) => s.channels);
  const steps = firstSteps(videos, uploads, connections);
  if (steps.every((step) => step.done)) return null;
  const current = steps.findIndex((step) => !step.done);
  return (
    <section className="first-steps" aria-label="Primeiros passos">
      <ol>
        {steps.map((step, index) => (
          <li key={step.title} className={step.done ? "done" : ""} aria-current={index === current ? "step" : undefined}>
            <span className="step-mark" aria-hidden="true">
              {step.done ? <Check size={15} strokeWidth={3} /> : index + 1}
            </span>
            <strong>
              {step.title}
              {step.done && <span className="sr-only"> (feito)</span>}
            </strong>
            <span>{step.text}</span>
            {index === 0 && !step.done && (
              <Button kind="primary" onClick={() => connect(channels.length === 1 ? channels[0]!.id : null)}>
                Conectar canal <ArrowRight size={15} />
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
