import { Download, FolderOpen, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Privacy } from "../components/Connect";
import { Copies } from "../components/Copies";
import { Trash } from "../components/Trash";
import { Button, Confirm, PageHeader, Segmented } from "../components/ui";
import { exportData, importData, openFolder, openSite, updateSettings } from "../lib/actions";
import { timeOf } from "../lib/dates";
import { useNow, useTimeZone } from "../lib/hooks";
import { useStore } from "../lib/store";
import { language, t } from "../lib/i18n";
import { rich } from "../components/rich";

/** Cada idioma com o próprio nome, para quem não entende o que está na tela. */
const LANGUAGE_NAMES = { pt: "Português", en: "English" };

export function Settings() {
  const settings = useStore((s) => s.settings);
  const connections = useStore((s) => s.connections);
  const version = useStore((s) => s.version);
  const timeZone = useTimeZone();
  const now = useNow();
  const [importing, setImporting] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [trash, setTrash] = useState(false);
  const [imports, setImports] = useState(0);

  return (
    <div className="narrow settings">
      <PageHeader title={t("Configurações")} />
      <section>
        <h2>{t("Tema")}</h2>
        <Segmented
          label={t("Tema")}
          value={settings.theme}
          onChange={(theme) => void updateSettings({ theme })}
          options={[
            { id: "system", label: t("Do computador") },
            { id: "light", label: t("Claro") },
            { id: "dark", label: t("Escuro") },
          ]}
        />
      </section>
      <section>
        <h2>{t("Idioma")}</h2>
        <Segmented
          label={t("Idioma")}
          value={language()}
          onChange={(language) => void updateSettings({ language })}
          options={[
            { id: "pt", label: LANGUAGE_NAMES.pt },
            { id: "en", label: LANGUAGE_NAMES.en },
          ]}
        />
      </section>
      {/* Só para quem já usava, que continua podendo desligar. */}
      {settings.planning && <section>
        <h2>{t("Planejamento")}</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.planning}
            onChange={(e) => void updateSettings({ planning: e.target.checked })}
          />
          <span>
            {t("Mostrar roteiro, etapas de produção e projetos")}
            <small>{t("Desligar só esconde: os textos continuam guardados.")}</small>
          </span>
        </label>
      </section>}
      <section>
        <h2>{t("A semana começa")}</h2>
        <Segmented
          label={t("A semana começa")}
          value={settings.weekStart}
          onChange={(weekStart) => void updateSettings({ weekStart })}
          options={[
            { id: "sunday", label: t("No domingo") },
            { id: "monday", label: t("Na segunda") },
          ]}
        />
        <p className="muted small">{t("Os horários seguem o relógio deste computador. Agora são {time}.", { time: timeOf(now, timeZone) })}</p>
      </section>
      <section>
        <h2>{t("Cópias de segurança")}</h2>
        <p>{t("O aplicativo guarda uma cópia por dia, ao abrir, e mantém as 10 mais recentes.")}</p>
        {/* Importar também cria uma cópia: a chave nova recarrega a lista. */}
        <Copies key={imports} />
      </section>
      <section>
        <h2>{t("Lixeira")}</h2>
        <p>{t("Um vídeo excluído fica guardado por 30 dias, para dar para voltar atrás.")}</p>
        <Button onClick={() => setTrash(true)}>
          <Trash2 size={16} /> {t("Abrir lixeira")}
        </Button>
      </section>
      <section>
        <h2>{t("Seus dados")}</h2>
        <p>
          {t("Tudo fica só neste computador. Exporte para levar a outro ou guardar em outro lugar: o arquivo tem os textos, as datas e os canais. Os arquivos de vídeo, as conexões com o YouTube e a lista de envios não vão junto.")}
        </p>
        <div className="button-row">
          <Button onClick={() => void exportData()}>
            <Download size={16} /> {t("Exportar")}
          </Button>
          <Button onClick={() => setImporting(true)}>
            <Upload size={16} /> {t("Importar")}
          </Button>
          <Button onClick={() => void openFolder()}>
            <FolderOpen size={16} /> {t("Abrir pasta")}
          </Button>
        </div>
      </section>
      <section>
        <h2>{t("Sobre")}</h2>
        <p>
          {rich("NewzStudio {version}, feito pelo [EMGN Studio]", { version }, [() => void openSite("emgn")])}
        </p>
        <p className="muted small">
          <button type="button" className="link" onClick={() => setPolicy(true)}>{t("Privacidade")}</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("terms")}>{t("Termos do YouTube")}</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("privacy")}>{t("Política do Google")}</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("permissions")}>{t("Permissões da sua conta")}</button>
        </p>
      </section>
      {trash && <Trash onClose={() => setTrash(false)} />}
      {policy && <Privacy onClose={() => setPolicy(false)} />}
      {importing && (
        <Confirm
          title={t("Importar troca tudo o que está aqui")}
          action={t("Escolher arquivo")}
          onConfirm={() => void importData().then(() => setImports((count) => count + 1))}
          onClose={() => setImporting(false)}
        >
          {t("Os dados do arquivo entram no lugar dos atuais, que são guardados antes em uma cópia. Um arquivo com defeito é recusado sem mudar nada.")}{" "}
          {connections.length > 0 && t("Depois, será preciso conectar os canais ao YouTube de novo.")}
        </Confirm>
      )}
    </div>
  );
}
