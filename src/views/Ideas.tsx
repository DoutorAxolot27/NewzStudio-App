import { ArrowRight, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, ChannelPicker, Empty, PageHeader } from "../components/ui";
import { createVideo, moveVideo } from "../lib/actions";
import { dayOf, relativeDay } from "../lib/dates";
import { useChannelMap, useTimeZone, useToday } from "../lib/hooks";
import { go, openVideo, toast, useStore } from "../lib/store";
import { TITLE_MAX } from "../lib/text";
import { plural, t } from "../lib/i18n";
import { rich } from "../components/rich";

export function Ideas() {
  const channels = useStore((s) => s.channels);
  const videos = useStore((s) => s.videos);
  const byId = useChannelMap();
  const planning = useStore((s) => s.settings.planning);
  const today = useToday();
  const timeZone = useTimeZone();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const channelId = picked ?? channels[0]?.id;
  const ideas = videos.filter((v) => v.stage === "ideia").sort((a, b) => b.id - a.id);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy || channelId === undefined) return;
    setBusy(true);
    const video = await createVideo({
      title,
      channelId,
      projectId: null,
      stage: "ideia",
      format: "video",
      scheduledAt: null,
    });
    setBusy(false);
    if (video) setTitle("");
    input.current?.focus();
  };

  return (
    <div className="narrow">
      <PageHeader title={t("Ideias")} note={planning ? t("Anote agora, desenvolva depois.") : t("Um bloco de notas para os vídeos que você ainda vai gravar.")} />
      {channels.length === 0 ? (
        <Empty title={t("Crie um canal primeiro")}>
          <p>{t("Toda ideia pertence a um canal.")}</p>
          <Button onClick={() => go("canais")}>{t("Ir para Canais")}</Button>
        </Empty>
      ) : (
        <form className="capture" onSubmit={add}>
          <input
            ref={input}
            value={title}
            maxLength={TITLE_MAX}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("Escreva a ideia e aperte Enter")}
            aria-label={t("Nova ideia")}
            autoFocus
          />
          <div className="capture-foot">
            {channels.length > 1 && (
              <ChannelPicker compact channels={channels} value={channelId ?? 0} onChange={setPicked} />
            )}
            <Button kind="primary" type="submit" disabled={!title.trim() || busy}>
              <Plus size={16} /> {t("Guardar")}
            </Button>
          </div>
        </form>
      )}
      {ideas.length === 0 && channels.length > 0 && !planning && (
        <ol className="plain-steps idea-steps">
          <li>{t("Escreva a ideia do vídeo ali em cima. Ela fica guardada só aqui, para você não esquecer.")}</li>
          <li>{t("Clique na ideia para anotar os detalhes.")}</li>
          <li>{rich("Quando o vídeo estiver gravado, clique em *Já gravei*. Ele vai para a tela Publicar.")}</li>
        </ol>
      )}
      {ideas.length > 0 && <p className="muted small">{plural(ideas.length, "ideia guardada", "ideias guardadas")}</p>}
      <ul className="ideas">
        {ideas.map((video) => (
          <li key={video.id}>
            <button type="button" className="idea" onClick={() => openVideo(video.id)}>
              <Badge channel={byId.get(video.channelId)} />
              <span>
                <strong>{video.title}</strong>
                {video.idea && <span className="muted clamp">{video.idea}</span>}
              </span>
              <time className="muted small" dateTime={video.createdAt}>
                {relativeDay(dayOf(video.createdAt, timeZone), today)}
              </time>
            </button>
            <Button
              kind="ghost"
              onClick={() => {
                if (planning) {
                  void moveVideo(video.id, "roteiro");
                  toast(t("“{title}” foi para o roteiro.", { title: video.title }));
                } else {
                  void moveVideo(video.id, "pronto");
                  openVideo(video.id);
                }
              }}
            >
              {planning ? t("Roteirizar") : t("Já gravei")} <ArrowRight size={15} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
