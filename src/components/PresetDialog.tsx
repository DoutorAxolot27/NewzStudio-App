import { Plus, X } from "lucide-react";
import { useState } from "react";
import { savePreset } from "../lib/actions";
import { BLANK_PRESET, COMMON_TIMES, VISIBILITIES, dressTitle, isOpen, isThere, uploadOf } from "../lib/publish";
import { isDelivered } from "../lib/stages";
import { editPreset, useStore, type Presetting } from "../lib/store";
import { DESCRIPTION_MAX, parseTags, plural, tagsError, tagsLength } from "../lib/text";
import type { Preset, PresetInput } from "../lib/types";
import { CategoryField, LanguageField, PlaylistField } from "./fields";
import { Button, Field, IconButton, Modal, ModalHeader, Segmented, useClose } from "./ui";

const PIECES_MAX = 60;
const TIMES_MAX = 6;

/** O que já vem pronto nos vídeos novos de um canal. */
export function PresetDialog({ channelId, format }: Presetting) {
  const channel = useStore((s) => s.channels.find((c) => c.id === channelId));
  if (!channel) return null;
  return (
    <Modal label="Padrão do canal" onClose={() => editPreset(null)}>
      <ModalHeader title={`Padrão de ${channel.name}`} />
      <PresetForm channelId={channelId} first={format} />
    </Modal>
  );
}

type Draft = PresetInput & { tagText: string };

function draftOf(preset: Preset | undefined): Draft {
  const { channelId: _, format: __, ...input } = preset ?? { channelId: 0, format: "video", ...BLANK_PRESET };
  return { ...input, tagText: input.tags.join(", ") };
}
function inputOf({ tagText, ...draft }: Draft): PresetInput {
  return { ...draft, tags: parseTags(tagText), times: draft.times.filter(Boolean) };
}

function PresetForm({ channelId, first }: { channelId: number; first: Preset["format"] }) {
  const close = useClose();
  const presets = useStore((s) => s.presets);
  const videos = useStore((s) => s.videos);
  const uploads = useStore((s) => s.uploads);
  const [initial] = useState(() => {
    const own = (format: Preset["format"]) => draftOf(presets.find((p) => p.channelId === channelId && p.format === format));
    return { video: own("video"), short: own("short") };
  });
  const [format, setFormat] = useState(first);
  // Os dois ficam guardados até salvar: trocar de aba não perde nada.
  const [drafts, setDrafts] = useState(initial);
  const [apply, setApply] = useState(true);
  const [busy, setBusy] = useState(false);
  const draft = drafts[format];
  const edit = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [format]: { ...all[format], ...patch } }));

  const problem = (one: Draft) => {
    const tags = tagsError(parseTags(one.tagText));
    const long = one.titleStart.trim().length + one.titleEnd.trim().length > PIECES_MAX;
    return { tags, title: long ? `O começo e o fim somam até ${PIECES_MAX} caracteres, para sobrar lugar para o resto.` : null };
  };
  const wrong = problem(draft);
  const blocked = (["video", "short"] as const).some((f) => Object.values(problem(drafts[f])).some(Boolean));
  const waiting = videos.filter((v) => {
    const upload = uploadOf(uploads, v.id);
    return (
      v.channelId === channelId && v.stage !== "ideia" && !isDelivered(v.stage) && !(upload && (isOpen(upload) || isThere(upload)))
    );
  }).length;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || blocked) return;
    setBusy(true);
    for (const one of ["video", "short"] as const) {
      if (JSON.stringify(drafts[one]) === JSON.stringify(initial[one])) continue;
      if (!(await savePreset(channelId, one, inputOf(drafts[one]), apply))) return setBusy(false);
    }
    close();
  };

  return (
    <form className="form preset" onSubmit={submit}>
      <p className="muted">Os vídeos novos deste canal já vêm assim. Em cada um, você ainda pode mudar o que quiser.</p>
      <Segmented<Preset["format"]>
        label="Tipo de vídeo"
        value={format}
        onChange={setFormat}
        options={[
          { id: "video", label: "Vídeo longo" },
          { id: "short", label: "Short" },
        ]}
      />
      <div className="field-pair">
        <Field label="Começo do título">
          <input value={draft.titleStart} maxLength={PIECES_MAX} placeholder="Ex.: Aula |" onChange={(e) => edit({ titleStart: e.target.value })} />
        </Field>
        <Field label="Fim do título">
          <input value={draft.titleEnd} maxLength={PIECES_MAX} placeholder="Ex.: #estudo" onChange={(e) => edit({ titleEnd: e.target.value })} />
        </Field>
        {wrong.title ? (
          <p className="field-error" role="alert">{wrong.title}</p>
        ) : (
          (draft.titleStart.trim() || draft.titleEnd.trim()) && (
            <p className="field-hint">Fica assim: <strong>{dressTitle("Nome do vídeo", draft)}</strong></p>
          )
        )}
      </div>
      <Field label="Descrição" hint="Links, redes sociais, créditos: o que você repete em todo vídeo.">
        <textarea
          className="grow"
          rows={4}
          maxLength={DESCRIPTION_MAX}
          value={draft.description}
          onChange={(e) => edit({ description: e.target.value })}
        />
      </Field>
      <div className="field" role="group" aria-label="Horários para publicar">
        <span className="field-label">Horários para publicar</span>
        <div className="times">
          {draft.times.map((time, index) => (
            <span key={index} className="time">
              <input
                type="time"
                aria-label={`Horário ${index + 1}`}
                value={time}
                onChange={(e) => edit({ times: draft.times.map((t, i) => (i === index ? e.target.value : t)) })}
              />
              <IconButton
                label={`Tirar o horário ${time}`}
                onClick={() => edit({ times: draft.times.filter((_, i) => i !== index) })}
              >
                <X size={15} />
              </IconButton>
            </span>
          ))}
          {draft.times.length < TIMES_MAX && (
            <Button
              onClick={() => {
                const next = COMMON_TIMES.find((time) => !draft.times.includes(time)) ?? "09:00";
                edit({ times: [...draft.times, next] });
              }}
            >
              <Plus size={15} /> Horário
            </Button>
          )}
        </div>
        <span className="field-hint">Viram botões na hora de agendar: um clique marca o próximo livre.</span>
      </div>
      <div className="field">
        <span className="field-label">Quem pode ver</span>
        <Segmented label="Quem pode ver" value={draft.visibility} onChange={(visibility) => edit({ visibility })} options={VISIBILITIES} />
      </div>
      <div className="field">
        <span className="field-label">Os vídeos são feitos para crianças?</span>
        <Segmented<"" | "nao" | "sim">
          label="Os vídeos são feitos para crianças?"
          value={draft.madeForKids === null ? "" : draft.madeForKids ? "sim" : "nao"}
          onChange={(value) => edit({ madeForKids: value === "" ? null : value === "sim" })}
          options={[
            { id: "", label: "Perguntar sempre" },
            { id: "nao", label: "Não" },
            { id: "sim", label: "Sim" },
          ]}
        />
      </div>
      <PlaylistField channelId={channelId} value={draft.playlists} onChange={(playlists) => edit({ playlists })} />
      <details className="more-options">
        <summary>Mais opções</summary>
        <div className="publish-fields">
          <Field label="Tags" error={wrong.tags} hint={`Separe por vírgula. ${tagsLength(parseTags(draft.tagText))} de 500`}>
            <textarea className="grow" rows={2} value={draft.tagText} onChange={(e) => edit({ tagText: e.target.value })} />
          </Field>
          <div className="form-row">
            <CategoryField value={draft.category} onChange={(category) => edit({ category })} />
            <LanguageField value={draft.language} onChange={(language) => edit({ language })} />
          </div>
        </div>
      </details>
      <footer className="form-foot">
        {waiting > 0 && (
          <label className="check">
            <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
            <span>
              Usar também em {plural(waiting, "vídeo que ainda não foi enviado", "vídeos que ainda não foram enviados")}
              <small>Os textos que você já escreveu continuam lá.</small>
            </span>
          </label>
        )}
        <div className="form-actions">
          <Button onClick={close}>Cancelar</Button>
          <Button kind="primary" type="submit" disabled={busy || blocked}>Salvar padrão</Button>
        </div>
      </footer>
    </form>
  );
}
