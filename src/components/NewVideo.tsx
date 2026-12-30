import { Plus } from "lucide-react";
import { useState } from "react";
import { createVideo } from "../lib/actions";
import { DEFAULT_TIME, toInstant } from "../lib/dates";
import { useTimeZone } from "../lib/hooks";
import { dressTitle, presetOf } from "../lib/publish";
import { FORMATS, STAGES } from "../lib/stages";
import { compose, go, openVideo, useStore, type VideoDefaults } from "../lib/store";
import { TITLE_MAX } from "../lib/text";
import type { Format, Stage } from "../lib/types";
import { Button, ChannelPicker, Empty, Field, Modal, ModalHeader, Segmented, useClose } from "./ui";
import { labeled, t } from "../lib/i18n";

export function NewVideo({ defaults }: { defaults: VideoDefaults }) {
  return (
    <Modal label={t("Novo vídeo")} onClose={() => compose(null)}>
      <ModalHeader title={t("Novo vídeo")} />
      <NewVideoForm defaults={defaults} />
    </Modal>
  );
}

function NewVideoForm({ defaults }: { defaults: VideoDefaults }) {
  const close = useClose();
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const planning = useStore((s) => s.settings.planning);
  const presets = useStore((s) => s.presets);
  const timeZone = useTimeZone();
  const [title, setTitle] = useState("");
  const [channelId, setChannelId] = useState(defaults.channelId ?? channels[0]?.id ?? 0);
  const [projectId, setProjectId] = useState(defaults.projectId ?? 0);
  const [stage, setStage] = useState<Stage>(defaults.stage ?? (planning ? "ideia" : "pronto"));
  const [format, setFormat] = useState<Format>(defaults.format ?? "video");
  const [day, setDay] = useState(defaults.day ?? "");
  const [time, setTime] = useState(DEFAULT_TIME);
  const [busy, setBusy] = useState(false);

  if (channels.length === 0) {
    return (
      <Empty title={t("Crie um canal primeiro")}>
        <p>{t("Todo vídeo pertence a um canal.")}</p>
        <Button
          onClick={() => {
            close();
            go("canais");
          }}
        >
          {t("Ir para Canais")}
        </Button>
      </Empty>
    );
  }

  // Uma ideia só recebe o padrão quando vira vídeo.
  const preset = stage === "ideia" ? undefined : presetOf(presets, channelId, format);
  const dressed = preset && title.trim() ? dressTitle(title.trim(), preset) : title.trim();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const video = await createVideo({
      title,
      channelId,
      projectId: projectId || null,
      stage,
      format,
      scheduledAt: day ? toInstant(day, time || DEFAULT_TIME, timeZone) : null,
    });
    setBusy(false);
    if (!video) return;
    close();
    openVideo(video.id);
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label={t("Título")} hint={dressed !== title.trim() ? t("Vai ficar “{title}”", { title: dressed }) : t("{count} de {total}", { count: title.length, total: TITLE_MAX })}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX}
          autoFocus
          required
        />
      </Field>
      <ChannelPicker channels={channels} value={channelId} onChange={setChannelId} />
      {planning && <div className="form-row">
        <Field label={t("Etapa")}>
          <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>{t(s.label)}</option>
            ))}
          </select>
        </Field>
        <Field label={t("Projeto")}>
          <select value={projectId} onChange={(e) => setProjectId(Number(e.target.value))}>
            <option value={0}>{t("Sem projeto")}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </Field>
      </div>}
      <div className="form-row">
        <Field label={t("Dia planejado")}>
          <input type="date" value={day} min="2005-01-01" max="2100-12-31" onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label={t("Horário")}>
          <input type="time" value={time} disabled={!day} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <Segmented
        label={t("Tipo de vídeo")}
        value={format}
        options={labeled(planning ? FORMATS : FORMATS.filter((f) => f.id !== "live"))}
        onChange={setFormat}
      />
      <div className="form-actions">
        <Button onClick={close}>{t("Cancelar")}</Button>
        <Button kind="primary" type="submit" disabled={!title.trim() || busy}>
          {t("Criar vídeo")}
        </Button>
      </div>
    </form>
  );
}

export function NewVideoButton() {
  return (
    <Button kind="primary" onClick={() => compose({})} title="Ctrl+N">
      <Plus size={16} /> {t("Novo vídeo")}
    </Button>
  );
}
