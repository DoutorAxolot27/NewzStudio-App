import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { openUpload } from "../lib/actions";
import { useStore } from "../lib/store";
import type { Upload } from "../lib/types";
import { Button, Modal, ModalHeader } from "./ui";

/** O YouTube não oferece isto a nenhum aplicativo: o melhor caminho é levar até a página certa. */
export function EndScreen({ upload }: { upload: Upload }) {
  const [open, setOpen] = useState(false);
  const video = useStore((s) => s.videos.find((v) => v.id === upload.videoId));
  const seconds = video?.file?.shape?.seconds;
  return (
    <div className="end-screen">
      <p>
        <strong>Tela final e cards</strong>
        <span className="muted small">Só dá para colocar pelo YouTube Studio.</span>
      </p>
      <Button onClick={() => setOpen(true)}>Como colocar</Button>
      {open && (
        <Modal label="Tela final e cards" lightDismiss onClose={() => setOpen(false)}>
          <ModalHeader title="Tela final e cards" />
          <div className="form connect">
            {video?.madeForKids ? (
              <p className="notice">Vídeos feitos para crianças não aceitam tela final nem cards.</p>
            ) : (
              seconds !== undefined &&
              seconds < 25 && (
                <p className="notice">Este vídeo tem menos de 25 segundos, então o YouTube não aceita tela final nele.</p>
              )
            )}
            <p>O YouTube não deixa nenhum aplicativo mexer nestas duas coisas. No Studio, leva menos de um minuto:</p>
            <ol className="plain-steps">
              <li>Abra o vídeo pelo botão abaixo e clique em <strong>Editor</strong>, no menu da esquerda.</li>
              <li>
                Em <strong>Tela final</strong>, clique em Aplicar modelo ou escolha outro vídeo, uma playlist ou o botão de
                inscrição. Ela aparece nos últimos 5 a 20 segundos.
              </li>
              <li>Em <strong>Cards de informação</strong>, coloque até 5 links para vídeos, playlists ou canais.</li>
              <li>Clique em <strong>Salvar</strong>, no alto da página.</li>
            </ol>
            <div className="form-actions">
              <Button kind="primary" onClick={() => void openUpload(upload.id, "studio")}>
                <ExternalLink size={15} /> Abrir no YouTube Studio
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
