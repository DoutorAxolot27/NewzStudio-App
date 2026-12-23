import { Search as Magnifier } from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useChannelMap } from "../lib/hooks";
import { searchVideos, type Part } from "../lib/search";
import { statusLabel } from "../lib/publish";
import { openVideo, search, useStore } from "../lib/store";
import type { Video } from "../lib/types";
import { Badge, Modal, useClose } from "./ui";

const LIMIT = 30;

export function Search() {
  return (
    <Modal label="Buscar vídeos" lightDismiss onClose={() => search(false)}>
      <SearchBody />
    </Modal>
  );
}

function SearchBody() {
  const close = useClose();
  const videos = useStore((s) => s.videos);
  const planning = useStore((s) => s.settings.planning);
  const channels = useChannelMap();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const settled = useDeferredValue(query);
  const { total, found } = useMemo(() => searchVideos(videos, settled, LIMIT), [videos, settled]);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = Math.min(picked, found.length - 1);

  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: "nearest" });
  }, [current, found]);

  const open = (video: Video | undefined) => {
    if (!video) return;
    close();
    openVideo(video.id);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (found.length) setPicked((current + step + found.length) % found.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // Quem digita rápido pode apertar Enter antes de a lista alcançar o texto.
      open((settled === query ? found[current] : searchVideos(videos, query, 1).found[0])?.video);
    }
  };

  const empty = videos.length === 0 ? "Nenhum vídeo ainda." : "Nada encontrado. Tente outra palavra ou só um pedaço dela.";
  return (
    <div className="search">
      <div className="search-box">
        <Magnifier size={18} aria-hidden="true" />
        <input
          // O <dialog> só respeita o atributo de verdade, que o React não escreve.
          ref={(input) => input?.setAttribute("autofocus", "")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPicked(0);
          }}
          onKeyDown={onKeyDown}
          maxLength={200}
          placeholder={planning ? "Título, ideia ou roteiro" : "Título ou anotação"}
          role="combobox"
          aria-label="Buscar vídeos"
          aria-expanded={found.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={found.length ? `${id}-${current}` : undefined}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {found.length > 0 && !settled.trim() && <p className="search-note">Mexidos por último</p>}
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Vídeos encontrados">
        {found.map(({ video, title, excerpt }, index) => (
          <li
            key={video.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === current}
            onMouseMove={() => setPicked(index)}
            onClick={() => open(video)}
          >
            <Badge channel={channels.get(video.channelId)} />
            <span className="search-text">
              <strong><Parts parts={title} /></strong>
              {excerpt && (
                <span className="muted small">
                  {excerpt.field === "script" ? "Roteiro: " : planning ? "Ideia: " : "Anotação: "}
                  <Parts parts={excerpt.parts} />
                </span>
              )}
            </span>
            <span className="muted small">{statusLabel(video.stage, planning)}</span>
          </li>
        ))}
      </ul>
      <p className="search-note" role="status">
        {found.length === 0 ? empty : settled.trim() && total > LIMIT ? `Mostrando ${LIMIT} de ${total}.` : ""}
      </p>
    </div>
  );
}

const Parts = ({ parts }: { parts: Part[] }) =>
  parts.map((part, index) => (part.hit ? <mark key={index}>{part.text}</mark> : part.text));
