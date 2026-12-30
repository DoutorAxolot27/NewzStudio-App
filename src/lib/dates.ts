/**
 * Datas: o banco guarda instantes em UTC; a tela usa o fuso do computador.
 * Um dia do calendário é uma chave "AAAA-MM-DD", sem fuso.
 */
import type { WeekStart } from "./types";
import { locale } from "./i18n";

export const DEFAULT_TIME = "18:00";
const DAY_MS = 86_400_000;

const wallClocks = new Map<string, Intl.DateTimeFormat>();
function wallClock(timeZone: string) {
  let format = wallClocks.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    wallClocks.set(timeZone, format);
  }
  return format;
}

function parts(instant: Date | string, timeZone: string) {
  const out: Record<string, string> = {};
  for (const part of wallClock(timeZone).formatToParts(new Date(instant))) {
    out[part.type] = part.value;
  }
  return out;
}

export function dayOf(instant: Date | string, timeZone: string): string {
  const p = parts(instant, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function timeOf(instant: Date | string, timeZone: string): string {
  const p = parts(instant, timeZone);
  return `${p.hour}:${p.minute}`;
}

/** Diferença entre o relógio local do fuso e o UTC naquele instante. */
function offsetAt(ms: number, timeZone: string): number {
  const p = parts(new Date(ms), timeZone);
  const local = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return local - Math.floor(ms / 1000) * 1000;
}

/** Converte dia e hora de parede do fuso em instante UTC, respeitando horário de verão. */
export function toInstant(day: string, time: string, timeZone: string): string {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const guess = wall - offsetAt(wall, timeZone);
  const exact = wall - offsetAt(guess, timeZone);
  return new Date(exact).toISOString().replace(".000Z", "Z");
}

const asUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, amount: number): string {
  return new Date(asUtc(day) + amount * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((asUtc(to) - asUtc(from)) / DAY_MS);
}

/** 0 = domingo. */
export const weekdayOf = (day: string) => new Date(asUtc(day)).getUTCDay();

export function startOfWeek(day: string, weekStart: WeekStart): string {
  const first = weekStart === "monday" ? 1 : 0;
  return addDays(day, -((weekdayOf(day) - first + 7) % 7));
}

export function weekOf(day: string, weekStart: WeekStart): string[] {
  const start = startOfWeek(day, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Semanas completas que cobrem o mês. */
export function monthGrid(day: string, weekStart: WeekStart): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const last = addDays(addMonths(first, 1), -1);
  const start = startOfWeek(first, weekStart);
  const weeks = Math.ceil((daysBetween(start, last) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

/** Sempre volta ao dia 1 para não pular meses curtos. */
export function addMonths(day: string, amount: number): string {
  const [year, month] = day.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + amount, 1)).toISOString().slice(0, 10);
}

const dayFormats = new Map<string, Intl.DateTimeFormat>();
export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  const key = locale() + JSON.stringify(options);
  let format = dayFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale(), { ...options, timeZone: "UTC" });
    dayFormats.set(key, format);
  }
  return format.format(asUtc(day));
}

/** "hoje", "amanhã", "em 5 dias"; mais longe que uma semana vira data curta. O ano só aparece longe. */
export function relativeDay(day: string, today: string): string {
  const distance = daysBetween(today, day);
  if (Math.abs(distance) <= 7) return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(distance, "day");
  return formatDay(day, {
    day: "numeric",
    month: "short",
    year: Math.abs(distance) > 300 ? "numeric" : undefined,
  });
}

/** "20 a 26 de dezembro de 2026" ou "27 de dezembro a 2 de janeiro de 2027". */
export function weekTitle(first: string, last: string): string {
  if (locale() !== "pt-BR") {
    const format = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return format.formatRange(asUtc(first), asUtc(last));
  }
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  const start = sameMonth ? String(Number(first.slice(8))) : formatDay(first, { day: "numeric", month: "long" });
  return `${start} a ${formatDay(last, { day: "numeric", month: "long", year: "numeric" })}`;
}
