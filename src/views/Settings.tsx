import { Download, FileKey, FolderOpen, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Privacy } from "../components/Connect";
import { Copies } from "../components/Copies";
import { Trash } from "../components/Trash";
import { Button, Confirm, Field, PageHeader, Segmented } from "../components/ui";
import { chooseCredential, exportData, importData, openFolder, openSite, removeCredential, updateSettings } from "../lib/actions";
import { timeOf } from "../lib/dates";
import { systemTimeZone, useNow, useTimeZone } from "../lib/hooks";
import { useStore } from "../lib/store";

const ZONES = Intl.supportedValuesOf("timeZone");
const zoneName = (zone: string) => zone.replaceAll("_", " ");

export function Settings() {
  const settings = useStore((s) => s.settings);
  const google = useStore((s) => s.google);
  const connections = useStore((s) => s.connections);
  const version = useStore((s) => s.version);
  const timeZone = useTimeZone();
  const now = useNow();
  const [importing, setImporting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [trash, setTrash] = useState(false);
  const [imports, setImports] = useState(0);

  return (
    <div className="narrow settings">
      <PageHeader title="Configurações" />
      <section>
        <h2>Tema</h2>
        <Segmented
          label="Tema"
          value={settings.theme}
          onChange={(theme) => void updateSettings({ theme })}
          options={[
            { id: "system", label: "Do computador" },
            { id: "light", label: "Claro" },
            { id: "dark", label: "Escuro" },
          ]}
        />
      </section>
      <section>
        <h2>Planejamento</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.planning}
            onChange={(e) => void updateSettings({ planning: e.target.checked })}
          />
          <span>
            Mostrar roteiro, etapas de produção e projetos
            <small>Para quem escreve antes de gravar ou acompanha muitos vídeos ao mesmo tempo.</small>
          </span>
        </label>
      </section>
      <section>
        <h2>Datas</h2>
        <Field label="Fuso horário" hint={`Agora são ${timeOf(now, timeZone)} neste fuso.`}>
          <select value={settings.timeZone} onChange={(e) => void updateSettings({ timeZone: e.target.value })}>
            <option value="system">Do computador ({zoneName(systemTimeZone())})</option>
            {settings.timeZone !== "system" && !ZONES.includes(settings.timeZone) && (
              <option value={settings.timeZone}>{zoneName(settings.timeZone)}</option>
            )}
            {ZONES.map((zone) => (
              <option key={zone} value={zone}>{zoneName(zone)}</option>
            ))}
          </select>
        </Field>
        <div className="field">
          <span className="field-label">A semana começa</span>
          <Segmented
            label="A semana começa"
            value={settings.weekStart}
            onChange={(weekStart) => void updateSettings({ weekStart })}
            options={[
              { id: "sunday", label: "No domingo" },
              { id: "monday", label: "Na segunda" },
            ]}
          />
        </div>
      </section>
      <section>
        <h2>YouTube</h2>
        {google.builtIn ? (
          <p>A conexão usa a credencial do próprio NewzStudio.</p>
        ) : (
          <>
            <p>
              {google.ready
                ? "A sua credencial do Google está guardada no cofre de senhas deste computador."
                : "Falta a credencial do Google. O passo a passo aparece ao conectar um canal."}
            </p>
            <div className="button-row">
              <Button onClick={() => void chooseCredential()}>
                <FileKey size={16} /> {google.ready ? "Trocar credencial" : "Escolher credencial"}
              </Button>
              {google.ready && <Button onClick={() => setRemoving(true)}>Apagar credencial</Button>}
            </div>
          </>
        )}
        <p className="muted small">
          <button type="button" className="link" onClick={() => setPolicy(true)}>Privacidade</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("terms")}>Termos do YouTube</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("privacy")}>Política do Google</button>{" · "}
          <button type="button" className="link" onClick={() => void openSite("permissions")}>Permissões da sua conta</button>
        </p>
      </section>
      <section>
        <h2>Cópias de segurança</h2>
        <p>O aplicativo guarda uma cópia por dia, ao abrir, e mantém as 10 mais recentes.</p>
        {/* Importar também cria uma cópia: a chave nova recarrega a lista. */}
        <Copies key={imports} />
      </section>
      <section>
        <h2>Lixeira</h2>
        <p>Um vídeo excluído fica guardado por 30 dias, para dar para voltar atrás.</p>
        <Button onClick={() => setTrash(true)}>
          <Trash2 size={16} /> Abrir lixeira
        </Button>
      </section>
      <section>
        <h2>Seus dados</h2>
        <p>
          Tudo fica só neste computador. Exporte para levar a outro ou guardar em outro lugar: o arquivo tem os textos, as
          datas e os canais. Os arquivos de vídeo, as conexões com o YouTube e a lista de envios não vão junto.
        </p>
        <div className="button-row">
          <Button onClick={() => void exportData()}>
            <Download size={16} /> Exportar
          </Button>
          <Button onClick={() => setImporting(true)}>
            <Upload size={16} /> Importar
          </Button>
          <Button onClick={() => void openFolder()}>
            <FolderOpen size={16} /> Abrir pasta
          </Button>
        </div>
        <p className="muted small">
          NewzStudio {version}, feito pelo{" "}
          <button type="button" className="link" onClick={() => void openSite("emgn")}>EMGN Studio</button>
        </p>
      </section>
      {trash && <Trash onClose={() => setTrash(false)} />}
      {policy && <Privacy onClose={() => setPolicy(false)} />}
      {removing && (
        <Confirm
          title="Apagar a credencial?"
          action="Apagar"
          onConfirm={() => void removeCredential()}
          onClose={() => setRemoving(false)}
        >
          {connections.length > 0
            ? "Os canais conectados precisarão entrar de novo com outra credencial."
            : "Para conectar um canal, será preciso escolher o arquivo de novo."}
        </Confirm>
      )}
      {importing && (
        <Confirm
          title="Importar troca tudo o que está aqui"
          action="Escolher arquivo"
          onConfirm={() => void importData().then(() => setImports((count) => count + 1))}
          onClose={() => setImporting(false)}
        >
          Os dados do arquivo entram no lugar dos atuais, que são guardados antes em uma cópia. Um arquivo com defeito é
          recusado sem mudar nada.{connections.length > 0 && " Depois, será preciso conectar os canais ao YouTube de novo."}
        </Confirm>
      )}
    </div>
  );
}
