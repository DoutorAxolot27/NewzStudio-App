import type { DndContextProps } from "@dnd-kit/core";
import { useEffect, useRef, type RefObject } from "react";

type Point = { x: number; y: number };

/** Posição atual do ponteiro na janela. */
export function usePointer() {
  const position = useRef<Point>({ x: 0, y: 0 });
  useEffect(() => {
    const track = (event: PointerEvent) => {
      position.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", track, { capture: true });
    return () => window.removeEventListener("pointermove", track, { capture: true });
  }, []);
  return position;
}

const EDGE = 56;
const SPEED = 14;

/** Quanto rolar neste quadro: zero no meio, mais rápido perto da borda. */
export function edgeSpeed(position: number, start: number, end: number): number {
  if (position < start + EDGE) return -SPEED * Math.min(1, (start + EDGE - position) / EDGE);
  if (position > end - EDGE) return SPEED * Math.min(1, (position - end + EDGE) / EDGE);
  return 0;
}

/**
 * Durante um arraste, rola o quadro para os lados e a coluna sob o ponteiro para cima e para baixo.
 * A rolagem do dnd-kit fica desligada porque desloca o quadro mesmo longe das bordas.
 */
export function useEdgeScroll(
  active: boolean,
  pointer: RefObject<Point>,
  board: RefObject<HTMLElement | null>,
  onFrame: () => void,
) {
  const latest = useRef(onFrame);
  latest.current = onFrame;
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const tick = () => {
      const element = board.current;
      if (element) {
        const { x, y } = pointer.current;
        const box = element.getBoundingClientRect();
        element.scrollLeft += edgeSpeed(x, box.left, box.right);
        for (const list of element.querySelectorAll<HTMLElement>("[data-scroll]")) {
          const area = list.getBoundingClientRect();
          if (x >= area.left && x <= area.right) list.scrollTop += edgeSpeed(y, area.top, area.bottom);
        }
        latest.current();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, pointer, board]);
}

/** Textos em português para leitores de tela; o padrão do dnd-kit é em inglês. */
export const dragAccessibility: DndContextProps["accessibility"] = {
  screenReaderInstructions: {
    draggable: "Enter abre o vídeo. Na Produção, Alt com as setas para os lados muda a etapa.",
  },
  announcements: {
    onDragStart: () => "Vídeo selecionado.",
    onDragOver: () => undefined,
    onDragEnd: () => "Vídeo solto.",
    onDragCancel: () => "Movimento cancelado.",
  },
};
