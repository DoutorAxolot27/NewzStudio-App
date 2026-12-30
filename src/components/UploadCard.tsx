import { ExternalLink, Pause, Play, RotateCcw, Trash2, X } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { cancelUpload, deleteVideo, forgetUpload, openUpload, pauseUpload, resumeUpload, retryUpload } from "../lib/actions";
import { useTimeZone, useToday } from "../lib/hooks";
import { isOpen, tell } from "../lib/publish";
import { openVideo, useStore } from "../lib/store";
import type { Channel, Upload } from "../lib/types";
import { Badge, Button, Confirm, IconButton, channelStyle } from "./ui";
import { sentence, t } from "../lib/i18n";

/** Um envio, com o andamento e o que dá para fazer com ele. Com `title`, leva ao vídeo. */
export function UploadCard({ upload, channel, title }: {
  upload: Upload;
  channel: Channel | undefined;
  title?: string;
}) {
  const live = useStore((s) => (s.live?.id === upload.id && upload.state === "enviando" ? s.live : null));
  const today = useToday();
  const timeZone = useTimeZone();
  const [canceling, setCanceling] = useState(false);
  // O pedido leva um instante para valer; até o estado mudar, o botão não aceita outro.
  const [waiting, setWaiting] = useState(false);
  const [state, setState] = useState(upload.state);
  if (state !== upload.state) {
    setState(upload.state);
    setWaiting(false);
  }
  const ask = (job: Promise<unknown>) => {
    setWaiting(true);
    void job.then((ok) => !ok && setWaiting(false));
  };

  const told = tell(upload, live, today, timeZone);
  const part = upload.total ? Math.min(1, (live?.sent ?? upload.sent) / upload.total) : 0;
  const percent = Math.floor(part * 100);
  const sent = upload.state === "enviado" && upload.remoteState !== "removido" && upload.remoteState !== "recusado";
  const failed = [upload.thumb === "falhou" && "thumbnail", upload.playlists === "falhou" && "playlists"].filter((part) => part !== false);
  const broken = upload.state === "enviado" && upload.remoteState === "recusado";

  return (
    <div className={`upload ${upload.state}`} style={channelStyle(channel)}>
      {title !== undefined && <Badge channel={channel} />}
      <div className="upload-body">
        {title !== undefined && (
          <button type="button" className="upload-title" onClick={() => openVideo(upload.videoId)}>
            {title}
          </button>
        )}
        <p className={`upload-status ${told.tone}`} role={title === undefined ? "status" : undefined}>
          {waiting && upload.state === "enviando" ? t("Parando…") : told.text}
        </p>
        {isOpen(upload) && (
          <div
            className="bar"
            role="progressbar"
            aria-label={t("Andamento do envio")}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ "--part": part } as CSSProperties}
          />
        )}
      </div>
      {isOpen(upload) && <span className="upload-percent">{percent}%</span>}
      <div className="upload-actions">
        {(upload.state === "enviando" || upload.state === "fila") && (
          <IconButton label={t("Pausar envio")} disabled={waiting} onClick={() => ask(pauseUpload(upload.id))}>
            <Pause size={16} />
          </IconButton>
        )}
        {(upload.state === "pausado" || upload.state === "falhou") && (
          <Button onClick={() => void resumeUpload(upload.id)}>
            <Play size={14} /> {upload.state === "falhou" ? t("Tentar de novo") : t("Continuar")}
          </Button>
        )}
        {isOpen(upload) && (
          <IconButton label={t("Cancelar envio")} onClick={() => setCanceling(true)}>
            <X size={17} />
          </IconButton>
        )}
        {upload.state === "cancelado" && (
          <IconButton label={t("Tirar da lista")} onClick={() => void forgetUpload(upload.id)}>
            <X size={17} />
          </IconButton>
        )}
        {sent && failed.length > 0 && (
          <Button onClick={() => void retryUpload(upload.id)}>
            <RotateCcw size={14} /> {t("Repetir {parts}", { parts: sentence(failed) })}
          </Button>
        )}
        {upload.state === "enviado" && upload.remoteState !== "removido" && (
          <>
            {!broken && (
              <Button onClick={() => void openUpload(upload.id, "watch")}>
                <ExternalLink size={14} /> {t("Ver")}
              </Button>
            )}
            <Button onClick={() => void openUpload(upload.id, "studio")} title={t("Abrir no YouTube Studio")}>
              {t("Studio")}
            </Button>
          </>
        )}
        {upload.state === "enviado" && title !== undefined && (
          <IconButton label={t("Excluir {title} daqui", { title })} onClick={() => void deleteVideo(upload.videoId)}>
            <Trash2 size={16} />
          </IconButton>
        )}
      </div>
      {canceling && (
        <Confirm
          title={t("Cancelar este envio?")}
          action={t("Cancelar envio")}
          keep={t("Continuar enviando")}
          onConfirm={() => ask(cancelUpload(upload.id))}
          onClose={() => setCanceling(false)}
        >
          {t("O que já foi enviado é descartado. O vídeo e o texto continuam aqui, e dá para enviar de novo do começo.")}
        </Confirm>
      )}
    </div>
  );
}
