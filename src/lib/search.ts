/** Busca em títulos, ideias e roteiros, sem diferenciar acentos nem maiúsculas. */
import type { Video } from "./types";

export interface Part {
  text: string;
  hit: boolean;
}
export interface Found {
  video: Video;
  title: Part[];
  /** Trecho onde está o que o título não tem. */
  excerpt: { field: "idea" | "script"; parts: Part[] } | null;
}

const letters = new Map<string, string>();
function bareLetter(letter: string): string {
  let bare = letters.get(letter);
  if (bare === undefined) {
    bare = letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (bare.length !== 1) bare = letter;
    letters.set(letter, bare);
  }
  return bare;
}

/** Tem sempre o mesmo comprimento do original: uma posição achada aqui vale nos dois. */
export function plain(text: string): string {
  return text.replace(/[\u0080-\uffff]/g, bareLetter).toLowerCase();
}

const FIELDS = ["title", "idea", "script"] as const;
type Entry = Record<(typeof FIELDS)[number], { text: string; plain: string }>;

// Um vídeo alterado vira outro objeto, então a entrada antiga some junto com ele.
const entries = new WeakMap<Video, Entry>();
function entryOf(video: Video): Entry {
  let entry = entries.get(video);
  if (!entry) {
    entry = Object.fromEntries(
      FIELDS.map((field) => {
        const text = video[field].normalize("NFC");
        return [field, { text, plain: plain(text) }];
      }),
    ) as Entry;
    entries.set(video, entry);
  }
  return entry;
}

/** Separa o texto nos pedaços que casam com alguma palavra e nos que não casam. */
function split(text: string, bare: string, words: string[]): Part[] {
  const hits = new Uint8Array(text.length);
  for (const word of words) {
    for (let at = bare.indexOf(word); at >= 0; at = bare.indexOf(word, at + word.length)) {
      hits.fill(1, at, at + word.length);
    }
  }
  const parts: Part[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i < text.length && hits[i] === hits[start]) continue;
    parts.push({ text: text.slice(start, i), hit: hits[start] === 1 });
    start = i;
  }
  return parts;
}

const BEFORE = 36;
const AFTER = 110;

function excerpt({ text, plain: bare }: Entry["idea"], words: string[], at: number): Part[] {
  // Começa e termina entre palavras, para não cortar nenhuma ao meio.
  const from = at <= BEFORE ? 0 : at - BEFORE + Math.max(0, text.slice(at - BEFORE, at).search(/\s/));
  const rest = text.slice(at + AFTER).search(/\s/);
  const to = rest < 0 || rest > 40 ? Math.min(text.length, at + AFTER + 40) : at + AFTER + rest;
  const parts = split(text.slice(from, to).replace(/\s/g, " "), bare.slice(from, to), words);
  if (from > 0) parts.unshift({ text: "…", hit: false });
  if (to < text.length) parts.push({ text: "…", hit: false });
  return parts;
}

/** Com a busca vazia, os vídeos mexidos por último. */
export function searchVideos(videos: Video[], query: string, limit: number): { total: number; found: Found[] } {
  const words = plain(query.normalize("NFC")).split(/\s+/).filter(Boolean);
  const ranked: { video: Video; rank: number }[] = [];
  for (const video of videos) {
    const entry = entryOf(video);
    const inside = (field: keyof Entry) => (word: string) => entry[field].plain.includes(word);
    if (!words.every((word) => FIELDS.some((field) => inside(field)(word)))) continue;
    const rank = words.every(inside("title")) ? 0 : words.some(inside("title")) ? 1 : words.some(inside("idea")) ? 2 : 3;
    ranked.push({ video, rank });
  }
  ranked.sort(
    (a, b) =>
      a.rank - b.rank || b.video.updatedAt.localeCompare(a.video.updatedAt) || b.video.id - a.video.id,
  );
  const found = ranked.slice(0, limit).map(({ video }): Found => {
    const entry = entryOf(video);
    const title = split(entry.title.text, entry.title.plain, words);
    const missing = words.find((word) => !entry.title.plain.includes(word));
    if (missing === undefined) return { video, title, excerpt: null };
    const field = entry.idea.plain.includes(missing) ? "idea" : "script";
    const at = entry[field].plain.indexOf(missing);
    return { video, title, excerpt: { field, parts: excerpt(entry[field], words, at) } };
  });
  return { total: ranked.length, found };
}
