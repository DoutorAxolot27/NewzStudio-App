import type { ReactNode } from "react";
import { fill, raw, type Text, type Vars } from "../lib/i18n";

/** Um texto com *destaques* e [links]. Cada link usa a ação que está na mesma posição da lista. */
export function rich<T extends Text>(text: T, vars?: Vars<T> | null, links: (() => void)[] = []): ReactNode {
  let link = 0;
  return raw(text)
    .split(/(\*[^*]+\*|\[[^\]]+\])/)
    .map((part, index) => {
      const inside = fill(part.slice(1, -1), vars ?? {});
      if (part.startsWith("*")) return <strong key={index}>{inside}</strong>;
      if (!part.startsWith("[")) return fill(part, vars ?? {});
      return <button key={index} type="button" className="link" onClick={links[link++]}>{inside}</button>;
    });
}
