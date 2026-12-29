import { GripVertical, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, Confirm, Empty, Field, IconButton, Modal, ModalHeader, PageHeader, channelStyle, useClose } from "../components/ui";
import {
  createChannel,
  createProfile,
  createTemplate,
  deleteChannel,
  deleteProfile,
  deleteTemplate,
  disconnect,
  renameProfile,
  reorderChannels,
  updateChannel,
  updateTemplate,
} from "../lib/actions";
import { mergeOrder, moveItem, useSort } from "../lib/sort";
import { presetOf, tellPreset } from "../lib/publish";
import { connect, editPreset, go, useStore } from "../lib/store";
import { DESCRIPTION_MAX, parseTags, plural, tagsError } from "../lib/text";
import type { Channel, ChannelInput, Profile, Template } from "../lib/types";

export function Channels() {
  const channels = useStore((s) => s.channels);
  const profiles = useStore((s) => s.profiles);
  const planning = useStore((s) => s.settings.planning);
  const [form, setForm] = useState<Channel | "new" | null>(null);
  const [profileForm, setProfileForm] = useState<Profile | "new" | null>(null);
  const [removing, setRemoving] = useState<Profile | null>(null);
  const known = new Set(profiles.map((p) => p.id));
  const orphans = channels.filter((c) => c.profileId === null || !known.has(c.profileId));

  return (
    <div className="narrow wide">
      <PageHeader title="Canais" note={
          channels.length > 0 &&
          `Clique em um canal para mudar o nome, a cor e o que já vem pronto nos vídeos.${channels.length > 1 ? " Arraste para mudar a ordem." : ""}`
        }>
        {(planning || profiles.length > 0) && <Button onClick={() => setProfileForm("new")}>Novo grupo</Button>}
        <Button kind="ghost" onClick={() => setForm("new")}>Criar sem conectar</Button>
        <Button kind="primary" onClick={() => connect(null)}>
          <Plus size={16} /> Conectar canal
        </Button>
      </PageHeader>
      {profiles.map((profile) => {
        const own = channels.filter((c) => c.profileId === profile.id);
        return (
          <section key={profile.id} className="profile" aria-label={`Grupo ${profile.alias}`}>
            <header>
              <h2>{profile.alias}</h2>
              <IconButton label={`Renomear grupo ${profile.alias}`} onClick={() => setProfileForm(profile)}>
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Excluir grupo ${profile.alias}`} onClick={() => setRemoving(profile)}>
                <Trash2 size={14} />
              </IconButton>
            </header>
            {own.length ? <ChannelList channels={own} onOpen={setForm} /> : <p className="muted">Nenhum canal neste grupo.</p>}
          </section>
        );
      })}
      {orphans.length > 0 && (
        <section className="profile" aria-label={profiles.length ? "Sem grupo" : "Todos os canais"}>
          {profiles.length > 0 && (
            <header>
              <h2>Sem grupo</h2>
            </header>
          )}
          <ChannelList channels={orphans} onOpen={setForm} />
        </section>
      )}
      {channels.length === 0 && (
        <Empty title="Nenhum canal ainda">
          <p>Conecte o seu para enviar vídeos. Para só planejar, crie um sem conectar.</p>
        </Empty>
      )}

      {form && (
        <Modal
          label={form === "new" ? "Novo canal" : form.name}
          variant={form === "new" ? "window" : "drawer"}
          onClose={() => setForm(null)}
        >
          <ModalHeader title={form === "new" ? "Novo canal" : "Editar canal"} />
          {form !== "new" && <Youtube channel={form} />}
          <ChannelForm channel={form === "new" ? null : form} />
          {form !== "new" && <Presets channelId={form.id} />}
          {form !== "new" && <Templates channelId={form.id} />}
        </Modal>
      )}
      {profileForm && (
        <Modal label="Grupo" onClose={() => setProfileForm(null)}>
          <ModalHeader title={profileForm === "new" ? "Novo grupo" : "Renomear grupo"} />
          <ProfileForm profile={profileForm === "new" ? null : profileForm} />
        </Modal>
      )}
      {removing && (
        <Confirm
          title={`Excluir o grupo ${removing.alias}?`}
          action="Excluir grupo"
          onConfirm={() => void deleteProfile(removing.id)}
          onClose={() => setRemoving(null)}
        >
          Os canais dele continuam aqui, só ficam sem grupo.
        </Confirm>
      )}
    </div>
  );
}

function ChannelList({ channels, onOpen }: { channels: Channel[]; onOpen: (channel: Channel) => void }) {
  const videos = useStore((s) => s.videos);
  const connections = useStore((s) => s.connections);
  const list = useRef<HTMLUListElement>(null);
  const [said, setSaid] = useState("");
  const { lifted, grip, rowStyle } = useSort(list, (from, to) => {
    const group = moveItem(channels.map((c) => c.id), from, to);
    const all = useStore.getState().channels.map((c) => c.id);
    setSaid(`${channels[from]!.name} foi para a posição ${to + 1} de ${channels.length}.`);
    void reorderChannels(mergeOrder(all, group));
  });

  return (
    <>
      <ul ref={list} className={`channel-list ${lifted === null ? "" : "sorting"}`}>
        {channels.map((channel, index) => {
          const count = videos.filter((v) => v.channelId === channel.id).length;
          const link = connections.find((c) => c.channelId === channel.id);
          return (
            <li key={channel.id} className={lifted === index ? "lifted" : ""} style={rowStyle(index)}>
              {channels.length > 1 && (
                <button
                  type="button"
                  className="icon-btn grip"
                  aria-label={`Mudar a ordem de ${channel.name}`}
                  title="Arraste ou use as setas para cima e para baixo"
                  {...grip(index)}
                >
                  <GripVertical size={16} />
                </button>
              )}
              <button type="button" className="channel-row" style={channelStyle(channel)} onClick={() => onOpen(channel)}>
                <Badge channel={channel} size="lg" />
                <span className="channel-text">
                  <strong>{channel.name}</strong>
                  <span className="channel-state">
                    {link?.status === "ok" ? (
                      <span className="linked">Conectado</span>
                    ) : (
                      <span className={link ? "late" : ""}>{link ? "A autorização venceu" : "Não conectado"}</span>
                    )}
                    <span>{plural(count, "vídeo", "vídeos")}</span>
                    {link?.status === "ok" && !link.playlists && <span>falta uma permissão</span>}
                    {channel.role && <span>{channel.role}</span>}
                  </span>
                  {channel.description && <span className="muted small clip">{channel.description}</span>}
                </span>
              </button>
              {link?.status === "ok" ? (
                <Button
                  aria-label={`Publicar em ${channel.name}`}
                  onClick={() => {
                    useStore.setState({ publishTo: channel.id });
                    go("publicar");
                  }}
                >
                  <Upload size={15} /> Publicar
                </Button>
              ) : (
                <Button
                  aria-label={`${link ? "Conectar de novo" : "Conectar"} ${channel.name}`}
                  onClick={() => connect(channel.id)}
                >
                  {link ? "Conectar de novo" : "Conectar"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status">{said}</p>
    </>
  );
}

/** A ligação deste canal com o YouTube. */
function Youtube({ channel }: { channel: Channel }) {
  const link = useStore((s) => s.connections.find((c) => c.channelId === channel.id));
  const [confirming, setConfirming] = useState(false);
  if (!link) {
    return (
      <section className="youtube">
        <p>Este canal ainda não está ligado ao YouTube.</p>
        <Button onClick={() => connect(channel.id)}>Conectar</Button>
      </section>
    );
  }
  return (
    <section className="youtube">
      {link.avatar && <img src={link.avatar} alt="" />}
      <p>
        <strong>{link.title}</strong>
        <span className={link.status === "ok" ? "linked" : "late"}>
          {link.status !== "ok"
            ? "A autorização venceu"
            : link.playlists
              ? "Conectado ao YouTube"
              : "Conectado, mas falta uma permissão"}
        </span>
      </p>
      {(link.status !== "ok" || !link.playlists) && <Button onClick={() => connect(channel.id)}>Conectar de novo</Button>}
      <Button onClick={() => setConfirming(true)}>Desconectar</Button>
      {confirming && (
        <Confirm
          title={`Desconectar “${link.title}”?`}
          action="Desconectar"
          onConfirm={() => void disconnect(channel.id)}
          onClose={() => setConfirming(false)}
        >
          O aplicativo perde o acesso ao canal e apaga a autorização. Os vídeos que já estão no YouTube não mudam.
        </Confirm>
      )}
    </section>
  );
}

const BLANK: ChannelInput = {
  name: "",
  code: "",
  color: "#278b59",
  role: "",
  description: "",
  profileId: null,
};

function ChannelForm({ channel }: { channel: Channel | null }) {
  const close = useClose();
  const profiles = useStore((s) => s.profiles);
  const [draft, setDraft] = useState<ChannelInput>(() => {
    if (!channel) return { ...BLANK, profileId: profiles[0]?.id ?? null };
    const { id: _, ...input } = channel;
    return input;
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const edit = (patch: Partial<ChannelInput>) => setDraft((d) => ({ ...d, ...patch }));
  const ready = draft.name.trim() !== "" && draft.code.trim() !== "";
  const linked = useStore((s) => s.connections.some((c) => c.channelId === channel?.id));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    const saved = channel ? await updateChannel(channel.id, draft) : await createChannel(draft);
    setBusy(false);
    if (saved) close();
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row channel-id">
        <Badge channel={{ ...draft, id: 0, code: draft.code || "?" }} size="lg" />
        <Field label="Nome">
          <input value={draft.name} maxLength={60} onChange={(e) => edit({ name: e.target.value })} autoFocus={!channel} required />
        </Field>
        <Field label="Sigla">
          <input value={draft.code} maxLength={3} onChange={(e) => edit({ code: e.target.value.toUpperCase() })} required />
        </Field>
        <Field label="Cor">
          <input type="color" value={draft.color} onChange={(e) => edit({ color: e.target.value })} />
        </Field>
      </div>
      <div className="form-row">
        <Field label="Tema">
          <input value={draft.role} maxLength={40} placeholder="Jogos, aulas, música…" onChange={(e) => edit({ role: e.target.value })} />
        </Field>
        {profiles.length > 0 && <Field label="Grupo">
          <select value={draft.profileId ?? 0} onChange={(e) => edit({ profileId: Number(e.target.value) || null })}>
            <option value={0}>Sem grupo</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.alias}</option>
            ))}
          </select>
        </Field>}
      </div>
      <Field label="O que vai neste canal">
        <textarea className="grow" rows={2} maxLength={300} value={draft.description} onChange={(e) => edit({ description: e.target.value })} />
      </Field>
      <div className="form-actions">
        {channel && (
          <Button kind="ghost" className="push" onClick={() => setConfirming(true)}>
            Excluir canal
          </Button>
        )}
        <Button onClick={close}>Cancelar</Button>
        <Button kind="primary" type="submit" disabled={!ready || busy}>
          {channel ? "Salvar canal" : "Criar canal"}
        </Button>
      </div>
      {confirming && channel && (
        <Confirm
          title={`Excluir ${channel.name}?`}
          action="Excluir canal"
          onConfirm={() => void deleteChannel(channel.id).then((ok) => ok && close())}
          onClose={() => setConfirming(false)}
        >
          O padrão e os modelos dele também serão apagados{linked && ", e a autorização do YouTube é cancelada"}. Um canal com vídeos
          aqui não pode ser excluído. No YouTube, nada muda.
        </Confirm>
      )}
    </form>
  );
}

function ProfileForm({ profile }: { profile: Profile | null }) {
  const close = useClose();
  const [alias, setAlias] = useState(profile?.alias ?? "");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!alias.trim()) return;
    if (profile ? await renameProfile(profile.id, alias) : await createProfile(alias)) close();
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Nome do grupo">
        <input value={alias} maxLength={40} onChange={(e) => setAlias(e.target.value)} autoFocus required />
      </Field>
      <div className="form-actions">
        <Button onClick={close}>Cancelar</Button>
        <Button kind="primary" type="submit" disabled={!alias.trim()}>
          {profile ? "Salvar" : "Criar grupo"}
        </Button>
      </div>
    </form>
  );
}

function Presets({ channelId }: { channelId: number }) {
  const presets = useStore((s) => s.presets);
  const rows = [
    { format: "video", label: "Vídeos longos" },
    { format: "short", label: "Shorts" },
  ] as const;
  return (
    <section className="templates">
      <header>
        <h3>Padrão dos vídeos</h3>
      </header>
      <p className="muted">Título, descrição, horários e o que mais se repete já vêm prontos em cada vídeo novo.</p>
      <ul>
        {rows.map(({ format, label }) => (
          <li key={format}>
            <button type="button" className="row" onClick={() => editPreset({ channelId, format })}>
              <span className="row-title">{label}</span>
              <span className="muted small clip">{tellPreset(presetOf(presets, channelId, format)) || "Nada ainda"}</span>
              <span className="link small">Mudar</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Templates({ channelId }: { channelId: number }) {
  const all = useStore((s) => s.templates);
  const templates = all.filter((t) => t.channelId === channelId);
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  return (
    <section className="templates">
      <header>
        <h3>Modelos de descrição</h3>
        <Button onClick={() => setEditing("new")}>
          <Plus size={15} /> Novo modelo
        </Button>
      </header>
      {templates.length === 0 && (
        <p className="muted">Guarde aqui a descrição, os links e os créditos que se repetem nos vídeos deste canal.</p>
      )}
      <ul>
        {templates.map((template) => (
          <li key={template.id}>
            <button type="button" className="row" onClick={() => setEditing(template)}>
              <span className="row-title">{template.name}</span>
              <span className="muted small">{plural(template.tags.length, "tag", "tags")}</span>
            </button>
            <IconButton label={`Excluir modelo ${template.name}`} onClick={() => void deleteTemplate(template.id)}>
              <Trash2 size={15} />
            </IconButton>
          </li>
        ))}
      </ul>
      {editing && (
        <Modal label="Modelo" onClose={() => setEditing(null)}>
          <ModalHeader title={editing === "new" ? "Novo modelo" : "Editar modelo"} />
          <TemplateForm channelId={channelId} template={editing === "new" ? null : editing} />
        </Modal>
      )}
    </section>
  );
}

function TemplateForm({ channelId, template }: { channelId: number; template: Template | null }) {
  const close = useClose();
  const [draft, setDraft] = useState({
    name: template?.name ?? "",
    description: template?.description ?? "",
    links: template?.links ?? "",
    credits: template?.credits ?? "",
  });
  const [tagText, setTagText] = useState(template?.tags.join(", ") ?? "");
  const tags = parseTags(tagText);
  const problem = tagsError(tags);
  const edit = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || problem) return;
    const input = { ...draft, tags };
    if (template ? await updateTemplate(template.id, input) : await createTemplate(channelId, input)) close();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Nome do modelo">
        <input value={draft.name} maxLength={60} onChange={(e) => edit({ name: e.target.value })} autoFocus required />
      </Field>
      <Field label="Descrição">
        <textarea className="grow" rows={3} maxLength={DESCRIPTION_MAX} value={draft.description} onChange={(e) => edit({ description: e.target.value })} />
      </Field>
      <Field label="Links">
        <textarea className="grow" rows={2} maxLength={2000} value={draft.links} onChange={(e) => edit({ links: e.target.value })} />
      </Field>
      <Field label="Créditos">
        <textarea className="grow" rows={2} maxLength={2000} value={draft.credits} onChange={(e) => edit({ credits: e.target.value })} />
      </Field>
      <Field label="Tags" hint="Separe por vírgula." error={problem}>
        <input value={tagText} onChange={(e) => setTagText(e.target.value)} />
      </Field>
      <div className="form-actions">
        <Button onClick={close}>Cancelar</Button>
        <Button kind="primary" type="submit" disabled={!draft.name.trim() || problem !== null}>
          {template ? "Salvar modelo" : "Criar modelo"}
        </Button>
      </div>
    </form>
  );
}
