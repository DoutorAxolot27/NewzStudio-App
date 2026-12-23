import { Check, ExternalLink, FileKey, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { chooseCredential, openSite } from "../lib/actions";
import { api, messageOf } from "../lib/api";
import { toast, useStore } from "../lib/store";
import { Button, Modal, ModalHeader, useClose } from "./ui";

/** Liga um canal ao YouTube. O login acontece no navegador, na página do próprio Google. */
export function Connect(props: { channelId: number | null; playlists: boolean }) {
  const ready = useStore((s) => s.google.ready);
  return (
    <Modal label="Conectar ao YouTube" onClose={() => useStore.setState({ connecting: null })}>
      <ModalHeader title={ready ? "Conectar ao YouTube" : "Preparar o acesso ao YouTube"} />
      {ready ? <Login {...props} /> : <Credential />}
    </Modal>
  );
}

function Login({ channelId, playlists }: { channelId: number | null; playlists: boolean }) {
  const close = useClose();
  const link = useStore((s) => s.connections.find((c) => c.channelId === channelId));
  const expected = link?.title;
  // Quem já permitiu continua permitindo ao conectar de novo.
  const [lists, setLists] = useState(playlists || link?.playlists === true);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");
  const [policy, setPolicy] = useState(false);
  const active = useRef(false);

  // Fechar a janela, de qualquer jeito, encerra a espera.
  useEffect(
    () => () => {
      if (active.current) void api.stopConnecting();
    },
    [],
  );

  const start = async () => {
    setProblem("");
    setWaiting(true);
    active.current = true;
    try {
      const result = await api.connect(channelId, lists);
      if (result) {
        const { channels, connections } = result;
        useStore.setState({ channels, connections, playlists: result.playlists });
        const made = connections.find((c) => c.channelId === result.id);
        if (lists && !made?.playlists) {
          toast(`“${made?.title}” está conectado, mas sem a permissão das playlists.`, "error");
        } else toast(`“${made?.title}” está conectado.`);
        close();
      }
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      active.current = false;
      setWaiting(false);
    }
  };

  return (
    <div className="form connect">
      <ol className="plain-steps">
        <li>
          O navegador abre na página do Google. Entre na sua conta e escolha o canal
          {expected ? <> <strong>{expected}</strong></> : ""}.
        </li>
        <li>
          Se aparecer “O Google não verificou este app”, é porque a credencial é sua e não passou pela análise do Google.
          Clique em Continuar ou, se não houver, em Avançado e em Acessar.
        </li>
        <li>
          Deixe todas as permissões marcadas: uma envia os vídeos, a outra só lê o nome do canal e a situação deles
          {lists && ", e a terceira cuida das playlists"}.
        </li>
      </ol>
      <label className="check">
        <input type="checkbox" checked={lists} disabled={waiting} onChange={(e) => setLists(e.target.checked)} />
        <span>
          Também colocar os vídeos em playlists
          <small>
            Para isso, o Google só oferece uma permissão ampla, de gerenciar o canal. O NewzStudio a usa apenas para ver as
            suas playlists e pôr nelas os vídeos que você enviar.
          </small>
        </span>
      </label>
      <p className="muted small">
        O aplicativo nunca vê sua senha. A autorização fica no cofre de senhas deste computador, e você pode desconectar
        quando quiser. O NewzStudio usa os Serviços de API do YouTube.{" "}
        <button type="button" className="link" onClick={() => setPolicy(true)}>Privacidade</button>{" · "}
        <button type="button" className="link" onClick={() => void openSite("terms")}>Termos do YouTube</button>{" · "}
        <button type="button" className="link" onClick={() => void openSite("privacy")}>Política do Google</button>
      </p>
      {problem && <p className="notice" role="alert">{problem}</p>}
      <div className="form-actions">
        {waiting ? (
          <>
            <p className="waiting" role="status">
              <LoaderCircle size={16} className="spin" /> Esperando você terminar no navegador
            </p>
            <Button onClick={() => void api.stopConnecting()}>Parar</Button>
          </>
        ) : (
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button kind="primary" onClick={() => void start()}>
              <ExternalLink size={15} /> Abrir a página do Google
            </Button>
          </>
        )}
      </div>
      {policy && <Privacy onClose={() => setPolicy(false)} />}
    </div>
  );
}

/** Enquanto não houver uma credencial oficial embutida, cada pessoa usa a sua. */
function Credential() {
  const close = useClose();
  const [busy, setBusy] = useState(false);
  return (
    <div className="form connect">
      <p>
        O Google pede que cada aplicativo se identifique com uma credencial. Você cria a sua uma vez, de graça, em uns 10
        minutos.
      </p>
      <ol className="plain-steps">
        <li>
          Abra o{" "}
          <button type="button" className="link" onClick={() => void openSite("cloud")}>Google Cloud</button> e crie um
          projeto com qualquer nome.
        </li>
        <li>
          Na busca do alto da página, procure <strong>YouTube Data API v3</strong> e clique em Ativar.
        </li>
        <li>
          Procure <strong>Google Auth Platform</strong>, comece a configuração, preencha o nome e o e-mail e escolha{" "}
          <strong>Externo</strong>.
        </li>
        <li>
          Em <strong>Público-alvo</strong>, <strong>Usuários de teste</strong>, adicione o e-mail da conta de cada canal.
          Sem isso, o Google bloqueia o login.
        </li>
        <li>
          Em <strong>Clientes</strong>, crie um cliente do tipo <strong>App para computador</strong> e baixe o arquivo
          JSON.
        </li>
        <li>Escolha esse arquivo aqui embaixo. Depois pode apagar: ele fica guardado no cofre de senhas do computador.</li>
      </ol>
      <p className="muted small">
        Enquanto o seu projeto estiver em teste, o Google pede para conectar os canais de novo a cada 7 dias.
      </p>
      <div className="form-actions">
        <Button onClick={close}>Agora não</Button>
        <Button
          kind="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void chooseCredential().then(() => setBusy(false));
          }}
        >
          <FileKey size={15} /> Escolher o arquivo
        </Button>
      </div>
    </div>
  );
}

export function Privacy({ onClose }: { onClose: () => void }) {
  return (
    <Modal label="Privacidade" lightDismiss onClose={onClose}>
      <ModalHeader title="Privacidade" />
      <div className="form policy">
        <p>O NewzStudio não tem servidor, conta própria, anúncios nem rastreamento. Quem o criou não recebe nada do que você faz aqui.</p>
        <ul>
          <li><Check size={15} /> Vídeos, textos e datas ficam só neste computador.</li>
          <li><Check size={15} /> O aplicativo só conversa com o Google e o YouTube, e só depois que você conecta um canal.</li>
          <li>
            <Check size={15} /> Para isso, ele lê o nome, a foto e o identificador do canal e a situação dos vídeos que você
            enviou por aqui. Ele não lê comentários, inscritos nem estatísticas.
          </li>
          <li>
            <Check size={15} /> Se você permitir as playlists, ele também lê o nome delas e coloca nelas os vídeos que você
            marcar. Nada mais é criado, mudado ou apagado no canal.
          </li>
          <li><Check size={15} /> A autorização e a credencial ficam no cofre de senhas do sistema. Elas não entram nas cópias nem na exportação.</li>
          <li><Check size={15} /> Desconectar um canal apaga a autorização daqui e pede ao Google para cancelá-la.</li>
        </ul>
        <p>
          O envio usa os Serviços de API do YouTube e segue os{" "}
          <button type="button" className="link" onClick={() => void openSite("terms")}>Termos do YouTube</button> e a{" "}
          <button type="button" className="link" onClick={() => void openSite("privacy")}>Política de Privacidade do Google</button>.
          Você também pode tirar o acesso na{" "}
          <button type="button" className="link" onClick={() => void openSite("permissions")}>página de permissões da sua conta</button>.
        </p>
      </div>
    </Modal>
  );
}
