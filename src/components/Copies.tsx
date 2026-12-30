import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { deleteCopy, listCopies, restoreCopy } from "../lib/actions";
import { dayOf, relativeDay, timeOf } from "../lib/dates";
import { useTimeZone, useToday } from "../lib/hooks";
import type { Copy } from "../lib/types";
import { Button, Confirm, IconButton } from "./ui";
import { plural, t } from "../lib/i18n";

const SHORT = 4;

/** Cópias de segurança guardadas, para voltar a uma delas ou apagar. */
export function Copies({ title }: { title?: string }) {
  const timeZone = useTimeZone();
  const today = useToday();
  const [copies, setCopies] = useState<Copy[] | null>(null);
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<Copy | null>(null);
  const [removing, setRemoving] = useState<Copy | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => setCopies(await listCopies()), []);
  useEffect(() => void refresh(), [refresh]);

  if (!copies?.length) return null;
  const when = (copy: Copy) =>
    `${relativeDay(dayOf(copy.createdAt, timeZone), today)}, ${timeOf(copy.createdAt, timeZone)}`;

  const restore = async (copy: Copy) => {
    setBusy(true);
    await restoreCopy(copy.name);
    await refresh();
    setBusy(false);
  };

  return (
    <div className="copies">
      {title && <p>{title}</p>}
      <ul>
        {(all ? copies : copies.slice(0, SHORT)).map((copy) => (
          <li key={copy.name}>
            <time dateTime={copy.createdAt}>{when(copy)}</time>
            <span className="muted small">
              {copy.videos === null ? t("Estragada") : plural(copy.videos, "vídeo", "vídeos")}
              {copy.kind === "antes" && `, ${t("feita antes de uma troca")}`}
            </span>
            {copy.videos !== null && (
              <Button aria-label={t("Restaurar a cópia de {when}", { when: when(copy) })} disabled={busy} onClick={() => setChosen(copy)}>
                {t("Restaurar")}
              </Button>
            )}
            <IconButton label={t("Apagar a cópia de {when}", { when: when(copy) })} disabled={busy} onClick={() => setRemoving(copy)}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      {copies.length > SHORT && (
        <Button kind="ghost" onClick={() => setAll(!all)}>
          {all ? t("Mostrar menos") : t("Mostrar todas ({count})", { count: copies.length })}
        </Button>
      )}
      {removing && (
        <Confirm
          title={t("Apagar a cópia de {when}?", { when: when(removing) })}
          action={t("Apagar cópia")}
          onConfirm={() => void deleteCopy(removing.name).then(refresh)}
          onClose={() => setRemoving(null)}
        >
          {t("Essa cópia não volta. O que está no aplicativo agora e as outras cópias não mudam.")}
        </Confirm>
      )}
      {chosen && (
        <Confirm
          title={t("Voltar para a cópia de {when}?", { when: when(chosen) })}
          action={t("Restaurar")}
          onConfirm={() => void restore(chosen)}
          onClose={() => setChosen(null)}
        >
          {t("Vídeos, projetos, canais e configurações voltam a ser como estavam. O que existe agora é guardado antes, então dá para desfazer.")}
        </Confirm>
      )}
    </div>
  );
}
