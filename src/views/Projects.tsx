import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Confirm, Empty, Field, IconButton, Modal, ModalHeader, PageHeader, channelStyle, useClose } from "../components/ui";
import { createProject, deleteProject, updateProject } from "../lib/actions";
import { statusLabel } from "../lib/publish";
import { compose, openVideo, useStore } from "../lib/store";
import type { Project } from "../lib/types";
import { plural, t } from "../lib/i18n";

export function Projects() {
  const projects = useStore((s) => s.projects);
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<Project | "new" | null>(null);
  const project = projects.find((p) => p.id === selected) ?? projects[0];

  return (
    <>
      <PageHeader title={t("Projetos")} note={t("Um projeto, vários vídeos: reaproveite a ideia, não o vídeo inteiro.")}>
        <Button kind="primary" onClick={() => setForm("new")}>
          <Plus size={16} /> {t("Novo projeto")}
        </Button>
      </PageHeader>
      {project ? (
        <div className="split">
          <nav className="split-list" aria-label={t("Projetos")}>
            {projects.map((p) => (
              <ProjectItem key={p.id} project={p} active={p.id === project.id} onSelect={setSelected} />
            ))}
          </nav>
          <Detail key={project.id} project={project} onEdit={() => setForm(project)} />
        </div>
      ) : (
        <Empty title={t("Nenhum projeto ainda")}>
          {t("Um jogo, uma viagem ou uma série pode virar um vídeo diferente em cada canal.")}
        </Empty>
      )}
      {form && (
        <Modal label={form === "new" ? t("Novo projeto") : t("Editar projeto")} onClose={() => setForm(null)}>
          <ModalHeader title={form === "new" ? t("Novo projeto") : t("Editar projeto")} />
          <ProjectForm project={form === "new" ? null : form} onSaved={setSelected} />
        </Modal>
      )}
    </>
  );
}

function ProjectItem({ project, active, onSelect }: {
  project: Project;
  active: boolean;
  onSelect: (id: number) => void;
}) {
  const count = useStore((s) => s.videos.filter((v) => v.projectId === project.id).length);
  return (
    <button type="button" aria-current={active || undefined} onClick={() => onSelect(project.id)}>
      <strong>{project.title}</strong>
      <span className="muted small">{plural(count, "vídeo", "vídeos")}</span>
    </button>
  );
}

function Detail({ project, onEdit }: { project: Project; onEdit: () => void }) {
  const channels = useStore((s) => s.channels);
  const all = useStore((s) => s.videos);
  const [confirming, setConfirming] = useState(false);
  const videos = all.filter((v) => v.projectId === project.id);

  return (
    <section className="split-detail" aria-label={project.title}>
      <header className="detail-header">
        <h2>{project.title}</h2>
        <IconButton label={t("Editar projeto")} onClick={onEdit}>
          <Pencil size={16} />
        </IconButton>
        <IconButton label={t("Excluir projeto")} onClick={() => setConfirming(true)}>
          <Trash2 size={16} />
        </IconButton>
      </header>
      {project.description && <p className="prose">{project.description}</p>}
      <ul className="lanes">
        {channels.map((channel) => {
          const own = videos.filter((v) => v.channelId === channel.id);
          return (
            <li key={channel.id} className={own.length ? "lane" : "lane vacant"} style={channelStyle(channel)}>
              <Badge channel={channel} />
              <div className="lane-body">
                <p className="muted small">{channel.name}</p>
                {own.map((video) => (
                  <button key={video.id} type="button" className="lane-video" onClick={() => openVideo(video.id)}>
                    <strong>{video.title}</strong>
                    <span className="muted small">{statusLabel(video.stage, true)}</span>
                  </button>
                ))}
                {own.length === 0 && <p className="muted small clip">{channel.description}</p>}
              </div>
              <IconButton
                label={t("Novo vídeo para {channel}", { channel: channel.name })}
                onClick={() => compose({ channelId: channel.id, projectId: project.id })}
              >
                <Plus size={17} />
              </IconButton>
            </li>
          );
        })}
      </ul>
      {confirming && (
        <Confirm
          title={t("Excluir este projeto?")}
          action={t("Excluir projeto")}
          onConfirm={() => void deleteProject(project.id)}
          onClose={() => setConfirming(false)}
        >
          {videos.length > 0
            ? t("Os vídeos de “{project}” continuam nos canais, só deixam de fazer parte do projeto.", { project: project.title })
            : t("“{project}” será apagado. Não dá para desfazer.", { project: project.title })}
        </Confirm>
      )}
    </section>
  );
}

function ProjectForm({ project, onSaved }: { project: Project | null; onSaved: (id: number) => void }) {
  const close = useClose();
  const [title, setTitle] = useState(project?.title ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const input = { title, description };
    const saved = project ? await updateProject(project.id, input) : await createProject(input);
    setBusy(false);
    if (!saved) return;
    onSaved(saved.id);
    close();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label={t("Nome")}>
        <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} autoFocus required />
      </Field>
      <Field label={t("Descrição")}>
        <textarea
          className="grow"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="form-actions">
        <Button onClick={close}>{t("Cancelar")}</Button>
        <Button kind="primary" type="submit" disabled={!title.trim() || busy}>
          {project ? t("Salvar") : t("Criar projeto")}
        </Button>
      </div>
    </form>
  );
}
