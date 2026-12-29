import { Check, ExternalLink, FileKey, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { chooseCredential, openSite, removeCredential } from "../lib/actions";
import { api, messageOf } from "../lib/api";
import { toast, useStore } from "../lib/store";
import { Button, Confirm, Modal, ModalHeader, useClose } from "./ui";

/** Liga um canal ao YouTube. O login acontece no navegador, na página do próprio Google. */
export function Connect(props: { channelId: number | null }) {
  const ready = useStore((s) => s.google.ready);
  return (
    <Modal label="Conectar ao YouTube" onClose={() => useStore.setState({ connecting: null })}>
      <ModalHeader title={ready ? "Conectar ao YouTube" : "Preparar o acesso ao YouTube"} />
      {ready ? <Login {...props} /> : <Credential />}
    </Modal>
  );
}

function Login({ channelId }: { channelId: number | null }) {
  const close = useClose();
  const link = useStore((s) => s.connections.find((c) => c.channelId === channelId));
  const expected = link?.title;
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
      const result = await api.connect(channelId);
      if (result) {
        const { channels, connections } = result;
        useStore.setState({ channels, connections, playlists: result.playlists });
        const made = connections.find((c) => c.channelId === result.id);
        if (!made?.playlists) {
          toast(`“${made?.title}” está conectado, mas faltou uma permissão. Conecte de novo e marque todas.`, "error");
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
    <div className="form">
      {waiting ? (
        <>
          <p>Termine na página do Google, no navegador. Esta janela fecha sozinha quando o canal estiver conectado.</p>
          <Steps channel={expected} />
        </>
      ) : (
        <>
          <p>A página do Google vai abrir no navegador. Lá, faça assim:</p>
          <Steps channel={expected} />
          <p className="muted small">
            Com as permissões, o NewzStudio pode gerenciar o canal. Hoje ele só envia os vídeos que você confirmar e os
            coloca nas playlists. Não muda nem apaga nada do que já está lá.
          </p>
          <OwnCredential />
          <p className="muted small">
            O NewzStudio nunca vê sua senha. Ele usa os Serviços de API do YouTube.
            <br />
            <button type="button" className="link" onClick={() => setPolicy(true)}>Privacidade</button>{" · "}
            <button type="button" className="link" onClick={() => void openSite("terms")}>Termos do YouTube</button>{" · "}
            <button type="button" className="link" onClick={() => void openSite("privacy")}>Política do Google</button>
          </p>
        </>
      )}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <div className="form-actions">
        {waiting ? (
          <>
            <p className="waiting" role="status">
              <LoaderCircle size={16} className="spin" /> Esperando o Google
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

/** O que fazer na página do Google. O aviso é dele e só some quando ele verifica o projeto. */
function Steps({ channel }: { channel: string | undefined }) {
  const builtIn = useStore((s) => s.google.builtIn);
  return (
    <ol className="plain-steps">
      <li>Entre na sua conta e escolha {channel ? <>o canal <strong>{channel}</strong></> : "o canal"}.</li>
      <li>
        Se aparecer “O Google não verificou este app”, clique em <strong>Avançado</strong> e em{" "}
        <strong>Acessar (não seguro)</strong>, ou em <strong>Continuar</strong>.
        {!builtIn && " O aviso é esperado, porque a credencial é sua: confira se o e-mail mostrado é o de quem a criou."}
      </li>
      <li>Marque <strong>todas as permissões</strong> e confirme.</li>
    </ol>
  );
}

/** Trocar ou apagar a credencial de quem criou a sua. Quase ninguém precisa, então não fica à vista. */
function OwnCredential() {
  const builtIn = useStore((s) => s.google.builtIn);
  const linked = useStore((s) => s.connections.length > 0);
  const [removing, setRemoving] = useState(false);
  if (builtIn) return null;
  return (
    <details className="more-options">
      <summary>Usar outra credencial</summary>
      <p className="muted small">
        O login usa a credencial do Google que você escolheu.{" "}
        <button type="button" className="link" onClick={() => void chooseCredential()}>Trocar credencial</button>{" · "}
        <button type="button" className="link" onClick={() => setRemoving(true)}>Apagar credencial</button>
      </p>
      {removing && (
        <Confirm
          title="Apagar a credencial?"
          action="Apagar"
          onConfirm={() => void removeCredential()}
          onClose={() => setRemoving(false)}
        >
          {linked
            ? "Os canais conectados precisarão entrar de novo com outra credencial."
            : "Para conectar um canal, será preciso escolher o arquivo de novo."}
        </Confirm>
      )}
    </details>
  );
}

/** Enquanto não houver uma credencial oficial embutida, cada pessoa usa a sua. */
function Credential() {
  const close = useClose();
  const [busy, setBusy] = useState(false);
  return (
    <div className="form">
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
        Com o projeto em teste, o login vence a cada 7 dias. Para não vencer, publique o projeto em Público-alvo.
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
            <Check size={15} /> Ele também lê o nome das suas playlists e coloca nelas os vídeos que você marcar. A permissão
            de gerenciar o canal deixaria fazer mais, mas nada além disso é criado, mudado ou apagado nele.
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
