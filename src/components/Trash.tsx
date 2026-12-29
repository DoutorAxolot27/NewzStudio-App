import { ExternalLink, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { emptyTrash, listTrash, openUpload, restoreVideo } from "../lib/actions";
import { dayOf, relativeDay } from "../lib/dates";
import { useChannelMap, useTimeZone, useToday } from "../lib/hooks";
import { plural } from "../lib/text";
import type { Trashed } from "../lib/types";
import { Badge, Button, Confirm, Empty, IconButton, Modal, ModalHeader } from "./ui";

/** Vídeos excluídos, que ainda dá para trazer de volta. */
export function Trash({ onClose }: { onClose: () => void }) {
  return (
    <Modal label="Lixeira" lightDismiss onClose={onClose}>
      <ModalHeader title="Lixeira" />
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
      <Empty title="A lixeira está vazia">
        <p>Um vídeo excluído fica aqui por 30 dias, com o texto e as tarefas.</p>
      </Empty>
    );
  }
  return (
    <div className="form trash">
      <p className="muted">
        Cada vídeo fica aqui por 30 dias e depois some. Excluir aqui não apaga o arquivo do computador.
        {videos.some((v) => v.uploadId !== null) &&
          " Também não apaga do YouTube: para apagar lá, abra o vídeo no YouTube Studio."}
      </p>
      <ul>
        {videos.map((video) => (
          <li key={video.id}>
            <Badge channel={channels.get(video.channelId)} />
            <span className="waiting-text">
              <strong>{video.title}</strong>
              <span className="muted small">
                Excluído {relativeDay(dayOf(video.deletedAt, timeZone), today)}
                {video.uploadId !== null && ", mas continua no YouTube"}
              </span>
            </span>
            {video.uploadId !== null && (
              <Button aria-label={`Abrir ${video.title} no YouTube Studio`} onClick={() => void openUpload(video.uploadId!, "studio")}>
                <ExternalLink size={14} /> Studio
              </Button>
            )}
            <Button aria-label={`Recuperar ${video.title}`} onClick={() => void restoreVideo(video.id).then(refresh)}>
              <RotateCcw size={14} /> Recuperar
            </Button>
            <IconButton label={`Apagar ${video.title} de vez`} onClick={() => setAsking(video)}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button className="danger-text" onClick={() => setAsking("all")}>Esvaziar lixeira</Button>
      {asking && (
        <Confirm
          title={asking === "all" ? `Apagar ${plural(videos.length, "vídeo", "vídeos")} de vez?` : `Apagar “${asking.title}” de vez?`}
          action="Apagar de vez"
          onConfirm={() => void emptyTrash(asking === "all" ? null : asking.id).then(refresh)}
          onClose={() => setAsking(null)}
        >
          O texto, as tarefas e o histórico de envio somem daqui e não voltam. O arquivo no computador e o que está no
          YouTube não mudam.
        </Confirm>
      )}
    </div>
  );
}
