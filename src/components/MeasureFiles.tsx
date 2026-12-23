import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { measureFile } from "../lib/actions";
import { api } from "../lib/api";
import { useStore } from "../lib/store";
import type { Video } from "../lib/types";

const LIMIT_MS = 15_000;
const keyOf = (video: Video) => `${video.id}/${video.file?.name}/${video.file?.size}`;

/**
 * Descobre a duração e o formato dos vídeos escolhidos, um por vez, para separar Shorts de vídeos longos.
 * O que esta tela não sabe abrir fica sem medida, e o envio funciona do mesmo jeito.
 */
export function MeasureFiles() {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const next = useStore((s) => s.videos.find((v) => v.file && !v.file.shape && !skipped.has(keyOf(v))));
  const id = next?.id;
  const key = next && keyOf(next);

  useEffect(() => {
    if (id === undefined || key === undefined) return;
    let current = true;
    const skip = () => current && setSkipped((all) => new Set(all).add(key));
    const limit = setTimeout(skip, LIMIT_MS);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.muted = true;
    probe.onerror = skip;
    probe.onloadedmetadata = () => {
      const { videoWidth, videoHeight, duration } = probe;
      if (!videoWidth || !videoHeight || !Number.isFinite(duration) || duration <= 0) return skip();
      void measureFile(id, videoWidth, videoHeight, duration).then((ok) => ok || skip());
    };
    api.previewFile(id, "video").then((path) => {
      if (current) probe.src = convertFileSrc(path);
    }, skip);
    return () => {
      current = false;
      clearTimeout(limit);
      probe.onerror = null;
      probe.onloadedmetadata = null;
      // Sem isto, o navegador segura o arquivo aberto.
      probe.removeAttribute("src");
      probe.load();
    };
  }, [id, key]);

  return null;
}
