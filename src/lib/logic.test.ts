import { describe, expect, it } from "vitest";
import { reorder } from "./actions";
import { edgeSpeed } from "./drag";
import { GRID_DAYS, layoutBlocks, upcoming } from "./schedule";
import { plain, searchVideos, type Part } from "./search";
import { dropIndex, mergeOrder, moveItem } from "./sort";
import { neighborStage } from "./stages";
import { countWords, inkOn, parseTags, speakingTime, tagsError, tagsLength, templateText } from "./text";
import type { Stage, Video } from "./types";

const video = (id: number, over: Partial<Video> = {}): Video => ({
  id,
  title: `Vídeo ${id}`,
  channelId: 1,
  projectId: null,
  stage: "ideia",
  format: "video",
  scheduledAt: null,
  idea: "",
  script: "",
  position: id,
  description: "",
  tags: [],
  language: "pt-BR",
  category: "22", visibility: "private", madeForKids: null, synthetic: false, playlists: [], file: null, thumb: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...over,
});

const ids = (videos: Video[], stage: Stage) =>
  videos
    .filter((v) => v.stage === stage)
    .sort((a, b) => a.position - b.position)
    .map((v) => v.id);

describe("mover no kanban", () => {
  // Mesmos casos do teste em Rust: a tela e o banco precisam concordar.
  const base = [video(1), video(2), video(3)];
  it("reordena na mesma etapa", () => {
    expect(ids(reorder(base, 3, "ideia", 1), "ideia")).toEqual([3, 1, 2]);
    expect(ids(reorder(base, 1, "ideia", null), "ideia")).toEqual([2, 3, 1]);
    expect(ids(reorder(base, 1, "ideia", 1), "ideia")).toEqual([2, 3, 1]);
  });
  it("troca de etapa sem mexer nas outras", () => {
    const moved = reorder(base, 2, "publicado", 1);
    expect(ids(moved, "publicado")).toEqual([2]);
    expect(ids(moved, "ideia")).toEqual([1, 3]);
    expect(ids(reorder(moved, 2, "ideia", 3), "ideia")).toEqual([1, 2, 3]);
  });
  it("ignora um vídeo que não existe", () => {
    expect(reorder(base, 99, "pronto", null)).toBe(base);
  });
  it("não passa das pontas", () => {
    expect(neighborStage("ideia", -1)).toBeNull();
    expect(neighborStage("publicado", 1)).toBeNull();
    expect(neighborStage("pronto", -1)).toBe("revisao");
  });
});

describe("rolagem na borda", () => {
  it("fica parada no meio e acelera até o limite", () => {
    expect(edgeSpeed(500, 200, 1200)).toBe(0);
    expect(edgeSpeed(257, 200, 1200)).toBe(0);
    expect(edgeSpeed(228, 200, 1200)).toBe(-7);
    expect(edgeSpeed(1200, 200, 1200)).toBe(14);
    expect(edgeSpeed(5000, 200, 1200)).toBe(14);
  });
});

describe("grade", () => {
  const at = (id: number, day: string) => video(id, { scheduledAt: `${day}T21:00:00Z` });
  it("empilha blocos que se tocam e reaproveita faixas livres", () => {
    const blocks = layoutBlocks(
      [at(1, "2026-12-22"), at(2, "2026-12-24"), at(3, "2026-12-27"), at(4, "2026-12-24")],
      "2026-12-22",
      "America/Sao_Paulo",
    );
    expect(blocks.map((b) => [b.video.id, b.column, b.lane])).toEqual([
      [1, 0, 0],
      [2, 2, 1],
      [4, 2, 2],
      [3, 5, 0],
    ]);
  });
  it("corta na borda e ignora o que está fora", () => {
    const blocks = layoutBlocks(
      [at(1, "2027-01-18"), at(2, "2027-01-19"), at(3, "2026-12-21"), video(4)],
      "2026-12-22",
      "America/Sao_Paulo",
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.column + blocks[0]!.span).toBe(GRID_DAYS);
  });
  it("separa atrasados do que vem pela frente", () => {
    const { late, next } = upcoming(
      [
        video(1, { scheduledAt: "2026-12-20T21:00:00Z" }),
        video(2, { scheduledAt: "2026-12-20T21:00:00Z", stage: "publicado" }),
        video(3, { scheduledAt: "2026-12-25T21:00:00Z" }),
        video(4),
      ],
      new Date("2026-12-22T00:00:00Z"),
    );
    expect(late.map((v) => v.id)).toEqual([1]);
    expect(next.map((v) => v.id)).toEqual([3]);
  });
});

describe("texto", () => {
  it("conta palavras e estima a fala", () => {
    expect(countWords("  Olá, mundo! Guarda-chuva d'água 2026 ")).toBe(5);
    expect(countWords("")).toBe(0);
    expect(speakingTime(50)).toBe("20 s");
    expect(speakingTime(375)).toBe("2 min 30 s");
    expect(speakingTime(300)).toBe("2 min");
  });
  it("lê tags com a contagem do YouTube", () => {
    expect(parseTags("nes, NES,, jogo retrô\nmods ")).toEqual(["nes", "jogo retrô", "mods"]);
    expect(tagsLength(["nes", "jogo retrô"])).toBe(3 + 12 + 1);
    const many = ["a", "b", "c", "d", "e"].map((c) => c.repeat(99));
    expect(tagsError(many)).toBeNull();
    expect(tagsError([...many, "x"])).toContain("500");
    expect(tagsError(["x".repeat(101)])).toContain("100");
  });
  it("junta só as partes preenchidas do modelo", () => {
    expect(templateText({ description: "Oi", links: "", credits: "Trilha" })).toBe("Oi\n\nTrilha");
  });
  it("escolhe tinta legível para cores claras e escuras", () => {
    expect(inkOn("#d39a37")).toBe("#07110c");
    expect(inkOn("#174e3a")).toBe("#ffffff");
  });
});

describe("busca", () => {
  const join = (parts: Part[]) => parts.map((p) => (p.hit ? `[${p.text}]` : p.text)).join("");
  const find = (videos: Video[], query: string) => searchVideos(videos, query, 30).found;

  it("ignora acentos e maiúsculas sem mudar o comprimento", () => {
    for (const text of ["AÇÃO à noite", "İstanbul ß ﬁ 한국 🎮 é", "e\u0301", "\ud800"]) {
      expect(plain(text)).toHaveLength(text.length);
    }
    expect(plain("AÇÃO à noite")).toBe("acao a noite");
  });

  it("procura todas as palavras em título, ideia e roteiro", () => {
    const list = [
      video(1, { title: "Criei um videogame", script: "Cena 1\nLigo a televisão antiga." }),
      video(2, { title: "Videogame antigo" }),
      video(3, { title: "Outro", idea: "videogame de papelão" }),
    ];
    expect(find(list, "VIDEOGAME").map((f) => f.video.id)).toEqual([2, 1, 3]);
    expect(find(list, "videogame televisao").map((f) => f.video.id)).toEqual([1]);
    expect(find(list, "nada disso")).toEqual([]);
    const [first] = find(list, "videogame televisao");
    expect(join(first!.title)).toBe("Criei um [videogame]");
    expect(first!.excerpt!.field).toBe("script");
    expect(join(first!.excerpt!.parts)).toBe("Cena 1 Ligo a [televisão] antiga.");
  });

  it("acha texto decomposto e trata símbolos como texto comum", () => {
    expect(join(find([video(1, { title: "ac\u0327a\u0303o" })], "ação")[0]!.title)).toBe("[ação]");
    expect(find([video(1, { title: "Vale a pena? (sim)" })], "? (").length).toBe(1);
  });

  it("corta o trecho entre palavras, mesmo longe do começo", () => {
    const script = `${"palavra ".repeat(500)}agulha${" depois".repeat(500)}`;
    const text = join(find([video(1, { script })], "agulha")[0]!.excerpt!.parts);
    expect(text).toMatch(/^… ?palavra .*\[agulha\] depois.* depois…$/);
    expect(text.length).toBeLessThan(220);
    const solid = join(find([video(1, { script: `${"x".repeat(900)}agulha${"y".repeat(900)}` })], "agulha")[0]!.excerpt!.parts);
    expect(solid).toContain("[agulha]");
  });

  it("sem nada escrito, mostra os mexidos por último e conta todos", () => {
    const list = Array.from({ length: 40 }, (_, i) =>
      video(i + 1, { updatedAt: `2026-12-01T00:00:${String(i).padStart(2, "0")}Z` }));
    const { total, found } = searchVideos(list, "  ", 30);
    expect([total, found.length, found[0]!.video.id]).toEqual([40, 30, 40]);
  });
});

describe("ordem dos canais", () => {
  it("troca de lugar ao passar do meio de cada linha", () => {
    const middles = [25, 75, 125, 175];
    expect([74, 80, 130, 999].map((y) => dropIndex(0, y, middles))).toEqual([0, 1, 2, 3]);
    expect([170, 120, 60, -5].map((y) => dropIndex(3, y, middles))).toEqual([3, 2, 1, 0]);
    expect(dropIndex(0, 10, [10])).toBe(0);
  });

  it("move um item e preserva o lugar dos outros grupos", () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(mergeOrder([1, 9, 2, 8, 3], [3, 1, 2])).toEqual([3, 9, 1, 8, 2]);
  });
});
