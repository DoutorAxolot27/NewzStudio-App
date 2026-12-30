/** Campos do YouTube usados no vídeo e no padrão do canal. */
import { RefreshCw } from "lucide-react";
import { useId, useState } from "react";
import { syncPlaylists } from "../lib/actions";
import { CATEGORIES, LANGUAGES, languages } from "../lib/publish";
import { connect, useStore } from "../lib/store";
import { Button, Field } from "./ui";
import { labeled, locale, t } from "../lib/i18n";

export function CategoryField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label={t("Categoria")}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {labeled(CATEGORIES).sort((a, b) => a.label.localeCompare(b.label, locale())).map((c) => (
          <option key={c.id} value={c.id}>{c.label}</option>
        ))}
      </select>
    </Field>
  );
}

export function LanguageField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label={t("Idioma do vídeo")}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!LANGUAGES.includes(value) && <option value={value}>{value}</option>}
        {languages().map((l) => (
          <option key={l.id} value={l.id}>{l.label}</option>
        ))}
      </select>
    </Field>
  );
}

/** As playlists do canal, para marcar. Elas são criadas no próprio YouTube. */
export function PlaylistField({ channelId, value, onChange }: {
  channelId: number;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const label = useId();
  const link = useStore((s) => s.connections.find((c) => c.channelId === channelId));
  const all = useStore((s) => s.playlists);
  const [busy, setBusy] = useState(false);
  const allowed = link?.playlists === true;
  const own = all.filter((p) => p.channelId === channelId);
  // Marcada antes, mas apagada no YouTube: continua aqui para dar para desmarcar.
  const lost = value.filter((id) => !own.some((p) => p.id === id)).map((id) => ({ id, title: t("Playlist que saiu do canal") }));
  const shown = [...own, ...lost];

  const refresh = async () => {
    setBusy(true);
    await syncPlaylists(channelId);
    setBusy(false);
  };

  return (
    <div className="field" role="group" aria-labelledby={label}>
      <div className="field-top">
        <span className="field-label" id={label}>{t("Playlists")}</span>
        {allowed && (
          <button type="button" className="link small" disabled={busy} onClick={() => void refresh()}>
            <RefreshCw size={12} className={busy ? "spin" : ""} /> {t("Atualizar")}
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <div className="toggles">
          {shown.map(({ id, title }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={value.includes(id)}
                onChange={() => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])}
              />
              <span>{title}</span>
            </label>
          ))}
        </div>
      )}
      {allowed && own.length === 0 && (
        <span className="field-hint">{t("Este canal ainda não tem playlists. Crie no YouTube e clique em Atualizar.")}</span>
      )}
      {!allowed && (
        <div className="ask">
          <span className="field-hint">
            {link
              ? t("Falta uma permissão do Google para usar as playlists do canal.")
              : t("Conecte o canal ao YouTube para ver as playlists dele.")}
          </span>
          <Button onClick={() => connect(channelId)}>{link ? t("Permitir playlists") : t("Conectar canal")}</Button>
        </div>
      )}
    </div>
  );
}
