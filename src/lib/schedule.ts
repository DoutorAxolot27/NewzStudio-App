import { dayOf, daysBetween } from "./dates";
import { isDelivered } from "./stages";
import type { Video } from "./types";

export const GRID_DAYS = 28;
const BLOCK_DAYS = 5;

export interface Block {
  video: Video;
  /** Coluna do dia, a partir de 0. */
  column: number;
  span: number;
  lane: number;
}

/** Distribui os vídeos em faixas: um bloco ocupa alguns dias só para o título caber. */
export function layoutBlocks(videos: Video[], start: string, timeZone: string): Block[] {
  const laneEnds: number[] = [];
  return videos
    .flatMap((video) => {
      if (!video.scheduledAt) return [];
      const column = daysBetween(start, dayOf(video.scheduledAt, timeZone));
      return column >= 0 && column < GRID_DAYS ? [{ video, column }] : [];
    })
    .sort((a, b) => a.video.scheduledAt!.localeCompare(b.video.scheduledAt!) || a.video.id - b.video.id)
    .map(({ video, column }) => {
      const span = Math.min(BLOCK_DAYS, GRID_DAYS - column);
      const free = laneEnds.findIndex((end) => end <= column);
      const lane = free < 0 ? laneEnds.length : free;
      laneEnds[lane] = column + span;
      return { video, column, span, lane };
    });
}

export interface Upcoming {
  late: Video[];
  next: Video[];
}

/** Atrasados primeiro (do mais antigo ao mais novo) e depois o que vem pela frente. */
export function upcoming(videos: Video[], now: Date): Upcoming {
  const instant = now.toISOString();
  const dated = videos
    .filter((v) => v.scheduledAt !== null)
    .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
  return {
    late: dated.filter((v) => v.scheduledAt! < instant && !isDelivered(v.stage)),
    next: dated.filter((v) => v.scheduledAt! >= instant),
  };
}
