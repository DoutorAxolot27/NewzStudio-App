import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { Connect } from "./components/Connect";
import { Copies } from "./components/Copies";
import { DropFiles } from "./components/DropFiles";
import { MeasureFiles } from "./components/MeasureFiles";
import { NewVideo } from "./components/NewVideo";
import { PresetDialog } from "./components/PresetDialog";
import { Search } from "./components/Search";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/Toasts";
import { Button } from "./components/ui";
import { VideoEditor } from "./components/VideoEditor";
import { dailyCopy } from "./lib/actions";
import { api } from "./lib/api";
import { useSafeClose, useToday } from "./lib/hooks";
import { videoLanguage } from "./lib/publish";
import { applyNews, compose, load, search, useStore, type View } from "./lib/store";
import type { Live, News } from "./lib/types";
import { Calendar } from "./views/Calendar";
import { Channels } from "./views/Channels";
import { Home } from "./views/Home";
import { Ideas } from "./views/Ideas";
import { Production } from "./views/Production";
import { Projects } from "./views/Projects";
import { Publish } from "./views/Publish";
import { Settings } from "./views/Settings";
import { language, locale, t } from "./lib/i18n";

const VIEWS: Record<View, () => React.ReactNode> = {
  publicar: () => <Publish />,
  inicio: () => <Home />,
  ideias: () => <Ideas />,
  producao: () => <Production />,
  projetos: () => <Projects />,
  calendario: () => <Calendar />,
  canais: () => <Channels />,
  configuracoes: () => <Settings />,
};

export function App() {
  const status = useStore((s) => s.status);
  const failure = useStore((s) => s.failure);
  const view = useStore((s) => s.view);
  const theme = useStore((s) => s.settings.theme);
  const editing = useStore((s) => s.editing);
  const composing = useStore((s) => s.composing);
  const searching = useStore((s) => s.searching);
  const connecting = useStore((s) => s.connecting);
  const presetting = useStore((s) => s.presetting);
  // Ler a escolha faz esta tela redesenhar quando ela muda; quem decide o idioma é `language`.
  useStore((s) => s.settings.language);
  const spoken = language();
  const today = useToday();

  useSafeClose();
  // Primeiro escuta e depois lê: nenhum aviso do envio se perde entre as duas coisas.
  useEffect(() => {
    const stops = [
      listen<News>("envio-mudou", ({ payload }) => applyNews(payload)),
      listen<Live>("envio-andamento", ({ payload }) => useStore.setState({ live: payload })),
    ];
    void Promise.allSettled(stops).then(load);
    return () => stops.forEach((stop) => void stop.then((off) => off()).catch(() => undefined));
  }, []);

  // Ao abrir e, se o aplicativo ficar aberto, quando o dia vira.
  useEffect(() => {
    if (status === "ready") void dailyCopy();
  }, [status, today]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale();
    void api.speak(spoken, videoLanguage()).catch(() => undefined);
  }, [spoken]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.shiftKey) return;
      const open = { n: () => compose({}), k: () => search(true) }[event.key.toLowerCase()];
      if (!open) return;
      event.preventDefault();
      // Com outra janela aberta, o atalho poderia esconder um formulário pela metade.
      if (useStore.getState().status === "ready" && !document.querySelector("dialog[open]")) open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (status === "loading") return <div className="splash" aria-busy="true" />;

  if (status === "failed") {
    return (
      <main className="splash">
        <div className="splash-card" role="alert">
          <h1>{t("O NewzStudio não abriu seus dados")}</h1>
          <p>{failure}</p>
          <p className="muted">{t("Nada foi apagado. Feche outros programas que usem o arquivo e tente de novo.")}</p>
          <Button kind="primary" onClick={() => void load()}>
            {t("Tentar de novo")}
          </Button>
          <Copies title={t("Se continuar assim, volte para uma cópia:")} />
        </div>
        <Toasts />
      </main>
    );
  }

  return (
    // Trocar de idioma redesenha tudo do zero: nenhum texto antigo fica para trás.
    <div className="shell" key={spoken}>
      <Sidebar />
      <main className="stage" key={view}>
        {VIEWS[view]()}
      </main>
      {editing !== null && <VideoEditor key={editing} id={editing} />}
      {composing !== null && <NewVideo defaults={composing} />}
      {searching && <Search />}
      {presetting && <PresetDialog {...presetting} />}
      {connecting && <Connect {...connecting} />}
      <MeasureFiles />
      <DropFiles />
      <Toasts />
    </div>
  );
}
