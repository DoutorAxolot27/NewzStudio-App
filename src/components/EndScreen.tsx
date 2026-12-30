import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { openUpload } from "../lib/actions";
import { useStore } from "../lib/store";
import type { Upload } from "../lib/types";
import { Button, Modal, ModalHeader } from "./ui";
import { t } from "../lib/i18n";
import { rich } from "./rich";

/** O YouTube não oferece isto a nenhum aplicativo: o melhor caminho é levar até a página certa. */
export function EndScreen({ upload }: { upload: Upload }) {
  const [open, setOpen] = useState(false);
  const video = useStore((s) => s.videos.find((v) => v.id === upload.videoId));
  const seconds = video?.file?.shape?.seconds;
  return (
    <div className="end-screen">
      <p>
        <strong>{t("Tela final e cards")}</strong>
        <span className="muted small">{t("Só dá para colocar pelo YouTube Studio.")}</span>
      </p>
      <Button onClick={() => setOpen(true)}>{t("Como colocar")}</Button>
      {open && (
        <Modal label={t("Tela final e cards")} lightDismiss onClose={() => setOpen(false)}>
          <ModalHeader title={t("Tela final e cards")} />
          <div className="form">
            {video?.madeForKids ? (
              <p className="notice">{t("Vídeos feitos para crianças não aceitam tela final nem cards.")}</p>
            ) : (
              seconds !== undefined &&
              seconds < 25 && (
                <p className="notice">{t("Este vídeo tem menos de 25 segundos, então o YouTube não aceita tela final nele.")}</p>
              )
            )}
            <p>{t("O YouTube não deixa nenhum aplicativo mexer nestas duas coisas. No Studio, leva menos de um minuto:")}</p>
            <ol className="plain-steps">
              <li>{rich("Abra o vídeo pelo botão abaixo e clique em *Editor*, no menu da esquerda.")}</li>
              <li>
                {rich("Em *Tela final*, clique em Aplicar modelo ou escolha outro vídeo, uma playlist ou o botão de inscrição. Ela aparece nos últimos 5 a 20 segundos.")}
              </li>
              <li>{rich("Em *Cards de informação*, coloque até 5 links para vídeos, playlists ou canais.")}</li>
              <li>{rich("Clique em *Salvar*, no alto da página.")}</li>
            </ol>
            <div className="form-actions">
              <Button kind="primary" onClick={() => void openUpload(upload.id, "studio")}>
                <ExternalLink size={15} /> {t("Abrir no YouTube Studio")}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
