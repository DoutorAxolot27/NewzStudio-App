import { ExternalLink, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { emptyTrash, listTrash, openUpload, restoreVideo } from "../lib/actions";
import { dayOf, relativeDay } from "../lib/dates";
import { useChannelMap, useTimeZone, useToday } from "../lib/hooks";
import type { Trashed } from "../lib/types";
import { Badge, Button, Confirm, Empty, IconButton, Modal, ModalHeader } from "./ui";
import { plural, t } from "../lib/i18n";

/** Vídeos excluídos, que ainda dá para trazer de volta. */
export function Trash({ onClose }: { onClose: () => void }) {
  return (
    <Modal label={t("Lixeira")} lightDismiss onClose={onClose}>
      <ModalHeader title={t("Lixeira")} />
      <TrashList />
    </Modal>
  );
}

function TrashList() {
  const channels = useChannelMap();
  const timeZone = useTimeZone();
  const today = useToday();
  const [videos, setVideos] = useState<Trashed[] | null>(null);
  /** Um vídeo para apagar de vez, ou todos. */
  const [asking, setAsking] = useState<Trashed | "all" | null>(null);
  const refresh = useCallback(async () => setVideos(await listTrash()), []);
  useEffect(() => void refresh(), [refresh]);

  if (!videos) return <div className="form trash" aria-busy="true" />;
  if (videos.length === 0) {
    return (
      <Empty title={t("A lixeira está vazia")}>
        <p>{t("Um vídeo excluído fica aqui por 30 dias, com o texto e as tarefas.")}</p>
      </Empty>
    );
  }
  return (
    <div className="form trash">
      <p className="muted">
        {t("Cada vídeo fica aqui por 30 dias e depois some. Excluir aqui não apaga o arquivo do computador.")}{" "}
        {videos.some((v) => v.uploadId !== null) &&
          t("Também não apaga do YouTube: para apagar lá, abra o vídeo no YouTube Studio.")}
      </p>
      <ul>
        {videos.map((video) => (
          <li key={video.id}>
            <Badge channel={channels.get(video.channelId)} />
            <span className="waiting-text">
              <strong>{video.title}</strong>
              <span className="muted small">
                {t(video.uploadId === null ? "Excluído {day}" : "Excluído {day}, mas continua no YouTube", {
                  day: relativeDay(dayOf(video.deletedAt, timeZone), today),
                })}
              </span>
            </span>
            {video.uploadId !== null && (
              <Button aria-label={t("Abrir {title} no YouTube Studio", { title: video.title })} onClick={() => void openUpload(video.uploadId!, "studio")}>
                <ExternalLink size={14} /> {t("Studio")}
              </Button>
            )}
            <Button aria-label={t("Recuperar {title}", { title: video.title })} onClick={() => void restoreVideo(video.id).then(refresh)}>
              <RotateCcw size={14} /> {t("Recuperar")}
            </Button>
            <IconButton label={t("Apagar {title} de vez", { title: video.title })} onClick={() => setAsking(video)}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button className="danger-text" onClick={() => setAsking("all")}>{t("Esvaziar lixeira")}</Button>
      {asking && (
        <Confirm
          title={asking === "all" ? t("Apagar {title} de vez?", { title: plural(videos.length, "vídeo", "vídeos") }) : t("Apagar {title} de vez?", { title: `“${asking.title}”` })}
          action={t("Apagar de vez")}
          onConfirm={() => void emptyTrash(asking === "all" ? null : asking.id).then(refresh)}
          onClose={() => setAsking(null)}
        >
          {t("O texto, as tarefas e o histórico de envio somem daqui e não voltam. O arquivo no computador e o que está no YouTube não mudam.")}
        </Confirm>
      )}
    </div>
  );
}
