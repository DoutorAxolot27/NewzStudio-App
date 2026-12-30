/**
 * Idioma da tela. O texto em português é a própria chave: `t("Publicar")` sai como está em português e,
 * em inglês, pelo que diz `en.ts`. O TypeScript recusa um texto que ainda não tem tradução.
 */
import { en } from "./en";
import type { Settings } from "./types";

export type Text = keyof typeof en;
type Names<T extends string> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | Names<Rest> : never;
/** Os textos sem nada para preencher, que servem de nome em listas prontas. */
export type Label = { [T in Text]: [Names<T>] extends [never] ? T : never }[Text];
/** O que preenche cada `{nome}` do texto. */
export type Vars<T extends string> = Record<Names<T>, string | number>;
type Needed<T extends string> = [Names<T>] extends [never] ? [] : [vars: Vars<T>];

let chosen: Settings["language"] = "system";
/** Vale a partir do próximo desenho da tela. Quem chama é a loja, sempre que as configurações mudam. */
export const speak = (language: Settings["language"]) => {
  chosen = language;
};

/** Enquanto ninguém escolhe, vale o idioma do computador. */
export function language(): "pt" | "en" {
  if (chosen !== "system") return chosen;
  return navigator.language.toLowerCase().startsWith("pt") ? "pt" : "en";
}
export const locale = () => (language() === "pt" ? "pt-BR" : "en-US");

export const raw = (text: Text): string => (language() === "pt" ? text : en[text]);
export const fill = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => String(vars[name] ?? whole));

export const t = <T extends Text>(text: T, ...[vars]: Needed<T>): string => fill(raw(text), vars);

/** “1 vídeo”, “3 vídeos”. */
export const plural = (count: number, one: Label, many: Label) => `${count} ${raw(count === 1 ? one : many)}`;

/** Opções prontas para mostrar, a partir de uma lista com os textos em português. */
export const labeled = <T extends { label: Label }>(options: readonly T[]) =>
  options.map((option) => ({ ...option, label: raw(option.label) }));

/** “isto, aquilo e aquilo outro”. */
export const sentence = (parts: string[]) => new Intl.ListFormat(locale(), { type: "conjunction" }).format(parts);
