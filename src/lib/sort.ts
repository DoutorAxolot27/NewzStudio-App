/** Reordenar uma lista vertical arrastando pela alça ou com as setas do teclado. */
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Posição de destino: troca de lugar com cada linha cujo meio foi ultrapassado. */
export function dropIndex(from: number, center: number, middles: number[]): number {
  let to = from;
  while (to > 0 && center < middles[to - 1]!) to--;
  if (to === from) while (to < middles.length - 1 && center > middles[to + 1]!) to++;
  return to;
}

/** Troca de lugar só os itens de um grupo, sem mexer nos outros. */
export function mergeOrder(all: number[], group: number[]): number[] {
  const inside = new Set(group);
  let next = 0;
  return all.map((id) => (inside.has(id) ? group[next++]! : id));
}

interface Grab {
  y: number;
  listTop: number;
  rows: DOMRect[];
}
interface Drag {
  from: number;
  to: number;
  dy: number;
  size: number;
}

export function useSort(list: RefObject<HTMLElement | null>, onPlace: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const grab = useRef<Grab | null>(null);

  const stop = () => {
    grab.current = null;
    setDrag(null);
  };

  const follow = (index: number, pointer: number): Drag | null => {
    if (!grab.current || !list.current) return null;
    const { y, listTop, rows } = grab.current;
    const own = rows[index]!;
    // A tela pode ter rolado durante o arraste.
    const scrolled = list.current.getBoundingClientRect().top - listTop;
    const dy = Math.min(Math.max(pointer - y - scrolled, rows[0]!.top - own.top), rows.at(-1)!.bottom - own.bottom);
    const middles = rows.map((row) => row.top + row.height / 2);
    return { from: index, to: dropIndex(index, middles[index]! + dy, middles), dy, size: own.height };
  };

  const grip = (index: number) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0 || !list.current) return;
      const rows = [...list.current.children].map((row) => row.getBoundingClientRect());
      grab.current = { y: event.clientY, listTop: list.current.getBoundingClientRect().top, rows };
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ from: index, to: index, dy: 0, size: rows[index]!.height });
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const next = follow(index, event.clientY);
      if (next) setDrag(next);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const last = follow(index, event.clientY);
      stop();
      if (last && last.to !== index) onPlace(index, last.to);
    },
    onLostPointerCapture: stop,
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key === "Escape" && grab.current) return stop();
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (step === undefined || grab.current) return;
      event.preventDefault();
      const to = index + step;
      if (list.current && to >= 0 && to < list.current.children.length) onPlace(index, to);
    },
  });

  /** A linha segue o ponteiro e as outras abrem espaço. */
  const rowStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    const { from, to, dy, size } = drag;
    if (index === from) return { translate: `0 ${dy}px` };
    if (index > from && index <= to) return { translate: `0 ${-size}px` };
    if (index < from && index >= to) return { translate: `0 ${size}px` };
    return undefined;
  };

  return { lifted: drag?.from ?? null, grip, rowStyle };
}
