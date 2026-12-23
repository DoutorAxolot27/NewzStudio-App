import type { TemplateInput } from "./types";

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 5000;
const TAG_MAX = 100;
const TAGS_TOTAL_MAX = 500;
const WORDS_PER_MINUTE = 150;

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

/** Tempo de fala aproximado, a 150 palavras por minuto. */
export function speakingTime(words: number): string {
  const seconds = Math.round((words / WORDS_PER_MINUTE) * 60);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[,\n]/)
    .map((tag) => tag.trim())
    .filter((tag) => {
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Mesma contagem do backend: tag com espaço custa 2 a mais e cada separador custa 1. */
export function tagsLength(tags: string[]): number {
  const own = tags.reduce((sum, tag) => sum + [...tag].length + (tag.includes(" ") ? 2 : 0), 0);
  return own + Math.max(0, tags.length - 1);
}

export function tagsError(tags: string[]): string | null {
  if (tags.some((tag) => [...tag].length > TAG_MAX)) {
    return `Cada tag aceita até ${TAG_MAX} caracteres.`;
  }
  return tagsLength(tags) > TAGS_TOTAL_MAX
    ? `As tags passaram do limite de ${TAGS_TOTAL_MAX} caracteres do YouTube.`
    : null;
}

export function templateText(template: Pick<TemplateInput, "description" | "links" | "credits">) {
  return [template.description, template.links, template.credits].filter(Boolean).join("\n\n");
}

export function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

const INK = "#07110c";
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Cor do texto sobre a cor de um canal. Prefere tinta escura; usa branco quando ela some. */
export function inkOn(color: string): string {
  const contrast = (luminance(color) + 0.05) / (luminance(INK) + 0.05);
  return contrast >= 4.2 ? INK : "#ffffff";
}
