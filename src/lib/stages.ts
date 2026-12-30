import type { Label } from "./i18n";
import type { Format, Stage } from "./types";

export const STAGES: { id: Stage; label: Label }[] = [
  { id: "ideia", label: "Ideia" },
  { id: "roteiro", label: "Roteiro" },
  { id: "gravacao", label: "Gravação" },
  { id: "edicao", label: "Edição" },
  { id: "revisao", label: "Revisão" },
  { id: "pronto", label: "Pronto" },
  { id: "enviado", label: "Enviado" },
  { id: "publicado", label: "Publicado" },
];

export const FORMATS: { id: Format; label: Label }[] = [
  { id: "video", label: "Vídeo longo" },
  { id: "short", label: "Short" },
  { id: "live", label: "Live" },
];

/** Já saiu das mãos de quem produz: não conta como atrasado nem como pendente. */
export const isDelivered = (stage: Stage) => stage === "enviado" || stage === "publicado";

export function neighborStage(stage: Stage, step: 1 | -1): Stage | null {
  const index = STAGES.findIndex((s) => s.id === stage);
  return STAGES[index + step]?.id ?? null;
}
