import { convertFileSrc } from "@tauri-apps/api/core";
import { CalendarX2, FileVideo, ImagePlus, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { attachFile, createUpload, detachFile, openSite, updateVideo } from "../lib/actions";
import { api } from "../lib/api";
import { DEFAULT_TIME, dayOf, timeOf, toInstant } from "../lib/dates";
import { useAutosave, useNow, useTimeZone, useToday } from "../lib/hooks";
import {
  VISIBILITIES,
  formatDuration,
  formatSize,
  isOpen,
  isThere,
  missing,
  nextSlots,
  presetFormat,
  presetOf,
  slotLabel,
  tellMissing,
  visibilityLabel,
  when,
} from "../lib/publish";
import { isDelivered } from "../lib/stages";
import { connect, editPreset, toast, useStore } from "../lib/store";
import { DESCRIPTION_MAX, parseTags, tagsError, tagsLength, templateText } from "../lib/text";
import type { Channel, FileKind, Upload, Video, VideoPatch } from "../lib/types";
import { EndScreen } from "./EndScreen";
import { UploadCard } from "./UploadCard";
import { CategoryField, LanguageField, PlaylistField } from "./fields";
import { Badge, Button, Field, IconButton, Modal, ModalHeader, Segmented, useClose } from "./ui";
import { labeled, locale, t } from "../lib/i18n";
import { rich } from "./rich";

export type Autosave = ReturnType<typeof useAutosave<VideoPatch>>;

interface Props {
  video: Video;
  channel: Channel | undefined;
  upload: Upload | undefined;
  autosave: Autosave;
  description: string;
  tags: string;
  onDescription: (value: string) => void;
  onTags: (value: string) => void;
}

/** Tudo o que vai para o YouTube, na ordem em que a pessoa pensa: arquivo, texto, quem vê. */
export function PublishForm({ video, channel, upload, autosave, description, tags, onDescription, onTags }: Props) {
  const now = useNow();
  const connection = useStore((s) => s.connections.find((c) => c.channelId === video.channelId));
  const [confirming, setConfirming] = useState(false);
  const locked = upload !== undefined && (isOpen(upload) || isThere(upload));
  const left = missing({ ...video, description }, connection, now);
  const parsed = parseTags(tags);
  const chosen = VISIBILITIES.find((v) => v.id === video.visibility)!;
  const save = (patch: VideoPatch) => void updateVideo(video.id, patch);

  const confirm = async () => {
    // O que será confirmado precisa ser o que está gravado.
    await autosave.flush();
    setConfirming(true);
  };

  return (
    <div className="editor-pane publish">
      {upload && upload.state !== "cancelado" && <UploadCard upload={upload} channel={channel} />}
      {upload && isThere(upload) && <EndScreen upload={upload} />}
      <fieldset disabled={locked} className="publish-fields">
        <Files video={video} locked={locked} />
        <Field
          label={t("Descrição")}
          hint={t("{count} de {total}", {
            count: description.length.toLocaleString(locale()),
            total: DESCRIPTION_MAX.toLocaleString(locale()),
          })}
        >
          <textarea
            className="grow"
            rows={5}
            maxLength={DESCRIPTION_MAX}
            value={description}
            onChange={(e) => onDescription(e.target.value)}
          />
        </Field>
        {!locked && (
          <TemplatePicker
            channelId={video.channelId}
            onApply={(template) => {
              const text = [description.trim(), templateText(template)].filter(Boolean).join("\n\n");
              const merged = parseTags([...parsed, ...template.tags].join(","));
              const problem =
                text.length > DESCRIPTION_MAX
                  ? t("Com este modelo, a descrição passa do limite do YouTube.")
                  : tagsError(merged);
              if (problem) return toast(problem, "error");
              onDescription(text);
              onTags(merged.join(", "));
            }}
          />
        )}
        <div className="field">
          <span className="field-label">{t("Este vídeo é feito para crianças?")}</span>
          <Segmented<"" | "nao" | "sim">
            label={t("Este vídeo é feito para crianças?")}
            value={video.madeForKids === null ? "" : video.madeForKids ? "sim" : "nao"}
            onChange={(value) => save({ madeForKids: value === "sim" })}
            options={[
              { id: "nao", label: t("Não") },
              { id: "sim", label: t("Sim") },
            ]}
          />
          <span className="field-hint">
            {t("A lei exige a resposta. Se for sim, o YouTube desliga comentários e notificações.")}
          </span>
        </div>
        <label className="check">
          <input type="checkbox" checked={video.synthetic} onChange={(e) => save({ synthetic: e.target.checked })} />
          <span>
            {t("Tem cena que parece real, mas foi criada ou alterada, por exemplo com IA")}
          </span>
        </label>
        <div className="field">
          <span className="field-label">{t("Quem pode ver")}</span>
          <Segmented
            label={t("Quem pode ver")}
            value={video.visibility}
            onChange={(visibility) => save({ visibility })}
            options={labeled(VISIBILITIES)}
          />
          <span className="field-hint">{t(chosen.hint)}</span>
        </div>
      </fieldset>
      <Schedule
        video={video}
        autosave={autosave}
        locked={locked}
        disabled={upload !== undefined && (isOpen(upload) || (isThere(upload) && upload.visibility === "scheduled"))}
      />
      <fieldset disabled={locked} className="publish-fields">
        <PlaylistField channelId={video.channelId} value={video.playlists} onChange={(playlists) => save({ playlists })} />
      </fieldset>
      {!locked && (
        <p className="field-hint">
          {t("Tela final e cards só existem no YouTube Studio. Depois do envio, aparece aqui um atalho para colocar.")}
        </p>
      )}
      <details className="more-options">
        <summary>{t("Mais opções")}</summary>
        <fieldset disabled={locked} className="publish-fields">
          <Field label={t("Tags")} error={tagsError(parsed)} hint={t("Separe por vírgula. {count} de 500", { count: tagsLength(parsed) })}>
            <textarea className="grow" rows={2} value={tags} onChange={(e) => onTags(e.target.value)} />
          </Field>
          <div className="form-row">
            <CategoryField value={video.category} onChange={(category) => save({ category })} />
            <LanguageField value={video.language} onChange={(language) => save({ language })} />
          </div>
        </fieldset>
      </details>
      {!locked && (
        <footer className="send-bar">
          {left.length > 0 ? (
            <p>{tellMissing(left)}.</p>
          ) : (
            <p className="ready">{t("Tudo pronto para enviar.")}</p>
          )}
          {connection?.status !== "ok" && (
            <Button onClick={() => connect(video.channelId)}>
              {connection ? t("Conectar de novo") : t("Conectar canal")}
            </Button>
          )}
          <Button kind="primary" disabled={left.length > 0} onClick={() => void confirm()}>
            <Send size={15} /> {t("Enviar")}
          </Button>
        </footer>
      )}
      {confirming && <SendDialog id={video.id} channel={channel} onClose={() => setConfirming(false)} />}
    </div>
  );
}

/** A última conferência: para onde vai, quem vai ver e qual arquivo. */
function SendDialog({ id, channel, onClose }: { id: number; channel: Channel | undefined; onClose: () => void }) {
  return (
    <Modal label={t("Enviar ao YouTube")} onClose={onClose}>
      <ModalHeader title={t("Enviar ao YouTube?")} />
      <SendBody id={id} channel={channel} />
    </Modal>
  );
}

function SendBody({ id, channel }: { id: number; channel: Channel | undefined }) {
  const close = useClose();
  const video = useStore((s) => s.videos.find((v) => v.id === id));
  const connection = useStore((s) => s.connections.find((c) => c.channelId === channel?.id));
  const known = useStore((s) => s.playlists);
  const today = useToday();
  const timeZone = useTimeZone();
  const [busy, setBusy] = useState(false);
  if (!video?.file || !connection) return null;
  const visible = VISIBILITIES.find((v) => v.id === video.visibility)!;
  const { title, channelId, visibility, scheduledAt, madeForKids, playlists, file } = video;
  const lists = known.filter((p) => p.channelId === channelId && playlists.includes(p.id)).map((p) => p.title);

  const send = async () => {
    setBusy(true);
    const accepted = await createUpload(id, {
      title, channelId, visibility, scheduledAt, madeForKids, playlists, file: file.name,
    });
    setBusy(false);
    if (accepted) close();
  };

  return (
    <div className="form send">
      <dl>
        <dt>{t("Canal")}</dt>
        <dd className="send-channel">
          <Badge channel={channel} size="sm" />
          <strong>{connection.title}</strong>
        </dd>
        <dt>{t("Título")}</dt>
        <dd>{title}</dd>
        <dt>{t("Arquivo")}</dt>
        <dd>{file.name}, {formatSize(file.size)}</dd>
        <dt>{t("Quem vê")}</dt>
        <dd>
          <strong>{t(visible.label)}</strong>
          <span className="muted">
            {visibility === "scheduled" && scheduledAt
              ? t("Vira público {when}, sozinho.", { when: when(scheduledAt, today, timeZone) })
              : t(visible.hint)}
          </span>
        </dd>
        {/* Pode ter vindo do padrão do canal: quem envia precisa ver a resposta. */}
        <dt>{t("Crianças")}</dt>
        <dd>{madeForKids ? t("Feito para crianças") : t("Não é feito para crianças")}</dd>
        {playlists.length > 0 && (
          <>
            <dt>{t("Playlists")}</dt>
            <dd>{lists.join(", ") || t("Nenhuma das marcadas está mais no canal")}</dd>
          </>
        )}
      </dl>
      {visibility === "public" && (
        <p className="notice">{t("Qualquer pessoa vai poder ver este vídeo, e quem é inscrito pode ser avisado.")}</p>
      )}
      <p className="muted small">
        {rich(
          "Ao enviar, você confirma que o vídeo segue os [Termos de Serviço do YouTube], incluindo as Diretrizes da Comunidade, e respeita os direitos autorais e a privacidade de outras pessoas.",
          null,
          [() => void openSite("terms")],
        )}
      </p>
      <div className="form-actions">
        <Button onClick={close}>{t("Voltar")}</Button>
        <Button kind="primary" disabled={busy} onClick={() => void send()}>
          <Send size={15} />{" "}
          {visibility === "public" ? t("Enviar e publicar") : visibility === "scheduled" ? t("Enviar e agendar") : t("Enviar como {visibility}", { visibility: visibilityLabel(visibility).toLowerCase() })}
        </Button>
      </div>
    </div>
  );
}

/** Endereço local do arquivo, liberado pelo backend só para este vídeo. */
function usePreview(video: Video, kind: FileKind): string | null {
  const file = video[kind === "video" ? "file" : "thumb"];
  const key = file && `${video.id}/${file.name}/${file.size}`;
  const [found, setFound] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    let current = true;
    api.previewFile(video.id, kind).then(
      (path) => current && setFound({ key, url: convertFileSrc(path) }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [video.id, kind, key]);
  return found && found.key === key ? found.url : null;
}

function Files({ video, locked }: { video: Video; locked: boolean }) {
  const source = usePreview(video, "video");
  const thumb = usePreview(video, "thumb");
  const [broken, setBroken] = useState("");
  const shape = video.file?.shape;

  if (!video.file) {
    return (
      <button type="button" className="pick-file" onClick={() => void attachFile(video.id, "video")}>
        <FileVideo size={22} />
        <strong>{t("Escolher o arquivo do vídeo")}</strong>
        <span>{t("ou solte ele em qualquer lugar da janela")}</span>
      </button>
    );
  }
  return (
    <div className="files">
      <div className="file">
        <div className="screen">
          {source && broken !== source ? (
            <video
              key={source}
              src={source}
              poster={thumb ?? undefined}
              controls
              preload="metadata"
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              onError={() => setBroken(source)}
            />
          ) : (
            <p>{source ? t("Sem prévia para este formato. O envio funciona normalmente.") : ""}</p>
          )}
        </div>
        <p className="file-name" title={video.file.name}>{video.file.name}</p>
        <p className="muted small">
          {[shape?.short && t("Short"), shape && formatDuration(shape.seconds), formatSize(video.file.size)].filter(Boolean).join(", ")}
        </p>
        {shape && shape.seconds > 15 * 60 && (
          <p className="muted small">{t("Com mais de 15 minutos, o canal precisa ter o telefone confirmado no YouTube.")}</p>
        )}
        {!locked && <Button kind="ghost" onClick={() => void attachFile(video.id, "video")}>{t("Trocar vídeo")}</Button>}
      </div>
      <div className="file thumb">
        {video.thumb ? (
          <>
            <div className="screen">{thumb && <img src={thumb} alt={t("Thumbnail escolhida")} />}</div>
            <p className="file-name" title={video.thumb.name}>{video.thumb.name}</p>
            {!locked && (
              <p className="file-actions">
                <Button kind="ghost" onClick={() => void attachFile(video.id, "thumb")}>{t("Trocar")}</Button>
                <IconButton label={t("Tirar thumbnail")} onClick={() => void detachFile(video.id, "thumb")}>
                  <X size={15} />
                </IconButton>
              </p>
            )}
          </>
        ) : (
          <button type="button" className="pick-file" onClick={() => void attachFile(video.id, "thumb")}>
            <ImagePlus size={20} />
            <strong>{t("Thumbnail")}</strong>
            <span>{locked ? t("Nenhuma foi escolhida") : t("JPG ou PNG, opcional")}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Schedule({ video, autosave, locked, disabled }: {
  video: Video;
  autosave: Autosave;
  locked: boolean;
  disabled: boolean;
}) {
  const videos = useStore((s) => s.videos);
  const presets = useStore((s) => s.presets);
  const today = useToday();
  const timeZone = useTimeZone();
  const now = useNow();
  const savedDay = video.scheduledAt ? dayOf(video.scheduledAt, timeZone) : "";
  const savedTime = video.scheduledAt ? timeOf(video.scheduledAt, timeZone) : DEFAULT_TIME;
  // Só o que está sendo digitado fica aqui; o resto vem sempre do que está gravado.
  const [typing, setTyping] = useState<{ day?: string; time?: string }>({});
  const day = typing.day ?? savedDay;
  const time = typing.time ?? savedTime;

  const type = (part: { day?: string; time?: string }) => {
    const next = { day, time, ...part };
    setTyping((current) => ({ ...current, ...part }));
    // Enquanto se digita, o ano passa por valores como 0002.
    if (next.day >= "2005-01-01" && next.day <= "2100-12-31" && next.time) {
      autosave.change({ scheduledAt: toInstant(next.day, next.time, timeZone) });
    } else {
      autosave.discard("scheduledAt");
    }
  };

  // Só esquece o que foi digitado depois de gravar: até lá, o outro campo ainda depende dele.
  const settle = () => void autosave.flush().then(() => setTyping({}));

  const times = presetOf(presets, video.channelId, video.format)?.times ?? [];
  const taken = videos.flatMap((v) => (v.id !== video.id && v.channelId === video.channelId && v.scheduledAt ? [v.scheduledAt] : []));
  const pick = (scheduledAt: string) => {
    autosave.discard("scheduledAt");
    setTyping({});
    void updateVideo(video.id, { visibility: "scheduled", scheduledAt });
  };

  const real = video.visibility === "scheduled";
  const late = video.scheduledAt && !isDelivered(video.stage) && new Date(video.scheduledAt) < now;

  return (
    <fieldset className="schedule" disabled={disabled}>
      {!locked && (
        <div className="field" role="group" aria-label={t("Agendar para")}>
          <div className="field-top">
            <span className="field-label">{t("Agendar para")}</span>
            <button
              type="button"
              className="link small"
              onClick={() => editPreset({ channelId: video.channelId, format: presetFormat(video.format) })}
            >
              {times.length ? t("Mudar horários") : t("Escolher meus horários")}
            </button>
          </div>
          <div className="slots">
            {nextSlots(times, taken, now, timeZone).map((slot) => (
              <button
                key={slot}
                type="button"
                className="btn slot"
                aria-pressed={real && video.scheduledAt === slot}
                onClick={() => pick(slot)}
              >
                {slotLabel(slot, today, timeZone)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="schedule-fields">
        <Field label={t("Dia")} error={late ? t("Essa data já passou.") : null}>
          <input
            type="date"
            value={day}
            min="2005-01-01"
            max="2100-12-31"
            onChange={(e) => type({ day: e.target.value })}
            onBlur={settle}
          />
        </Field>
        <Field label={t("Horário")}>
          <input
            type="time"
            value={time}
            disabled={!day}
            onChange={(e) => type({ time: e.target.value })}
            onBlur={settle}
          />
        </Field>
        <IconButton
          label={t("Tirar a data")}
          disabled={!video.scheduledAt}
          onClick={() => {
            autosave.change({ scheduledAt: null });
            settle();
          }}
        >
          <CalendarX2 size={17} />
        </IconButton>
      </div>
      <p className="field-hint">
        {real
          ? t("O YouTube publica nesse horário, mesmo com o computador desligado.")
          : t("Aparece só no seu calendário. Para o YouTube publicar sozinho, escolha Agendado.")}
      </p>
    </fieldset>
  );
}

function TemplatePicker({ channelId, onApply }: {
  channelId: number;
  onApply: (template: ReturnType<typeof useStore.getState>["templates"][number]) => void;
}) {
  const all = useStore((s) => s.templates);
  const templates = all.filter((t) => t.channelId === channelId);
  if (templates.length === 0) return null;
  return (
    <div className="template-picker">
      <span className="muted small">{t("Usar modelo:")}</span>
      {templates.map((template) => (
        <Button key={template.id} onClick={() => onApply(template)}>
          {template.name}
        </Button>
      ))}
    </div>
  );
}
