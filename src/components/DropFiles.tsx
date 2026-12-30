import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { attachFile, createFromFiles } from "../lib/actions";
import { useChannelMap } from "../lib/hooks";
import { isOpen, isThere } from "../lib/publish";
import { go, toast, useStore } from "../lib/store";
import type { FileKind } from "../lib/types";
import { Badge, channelStyle } from "./ui";
import { t } from "../lib/i18n";

interface Drag {
  count: number;
  kind: FileKind;
}
type Target = { text: string; channelId?: number; videoId?: number } | { refuse: string };

/** O que acontece se o arquivo for solto agora. */
function target({ count, kind }: Drag): Target {
  const { editing, videos, uploads, channels, publishTo } = useStore.getState();
  const others = document.querySelectorAll("dialog[open]").length > (editing === null ? 0 : 1);
  if (others) return { refuse: t("Feche esta janela antes de soltar o arquivo.") };
  if (editing !== null) {
    const video = videos.find((v) => v.id === editing);
    const locked = uploads.some((u) => u.videoId === editing && (isOpen(u) || isThere(u)));
    if (!video || locked) return { refuse: t("Este vídeo já foi para o envio.") };
    if (count > 1) return { refuse: t("Solte um arquivo só.") };
    return {
      text: kind === "thumb" ? t("Solte para usar como thumbnail") : t("Solte para usar neste vídeo"),
      channelId: video.channelId,
      videoId: editing,
    };
  }
  if (kind === "thumb") return { refuse: t("Abra um vídeo antes de soltar a thumbnail.") };
  const channel = channels.find((c) => c.id === publishTo) ?? channels[0];
  if (!channel) return { refuse: t("Conecte um canal antes de soltar o vídeo.") };
  return { text: count > 1 ? t("Solte para preparar {count} vídeos", { count }) : t("Solte para preparar o vídeo"), channelId: channel.id };
}

/** Recebe arquivos soltos em qualquer lugar da janela. Quem guarda os caminhos é o backend. */
export function DropFiles() {
  const [over, setOver] = useState<Drag | null>(null);
  const channels = useChannelMap();
  const veil = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stops = [
      listen<Drag>("arquivo-sobre", ({ payload }) => setOver(payload)),
      listen("arquivo-saiu", () => setOver(null)),
      listen<Drag>("arquivo-solto", ({ payload }) => {
        setOver(null);
        const to = target(payload);
        if ("refuse" in to) toast(to.refuse, "error");
        else if (to.videoId !== undefined) void attachFile(to.videoId, payload.kind, true);
        else {
          go("publicar");
          void createFromFiles(to.channelId!, true);
        }
      }),
    ];
    return () => stops.forEach((stop) => void stop.then((off) => off()).catch(() => undefined));
  }, []);

  // Como popover, fica acima até de uma gaveta aberta.
  useEffect(() => {
    const element = veil.current;
    if (!element?.showPopover) return;
    if (over && !element.matches(":popover-open")) element.showPopover();
    else if (!over && element.matches(":popover-open")) element.hidePopover();
  }, [over]);

  const to = over && target(over);
  const channel = to && "text" in to ? channels.get(to.channelId!) : undefined;
  return (
    <div ref={veil} popover="manual" className="veil" style={channelStyle(channel)}>
      {to && (
        <p>
          {channel && <Badge channel={channel} size="lg" />}
          {"refuse" in to ? to.refuse : to.text}
        </p>
      )}
    </div>
  );
}
