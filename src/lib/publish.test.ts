import { describe, expect, it } from "vitest";
import { BLANK_PRESET, CATEGORIES, dressTitle, firstSteps, formatClash, formatDuration, formatLeft, formatSize, missing, nextSlots, presetOf, slotLabel, statusLabel, tell, tellMissing, tellPreset, toPublish, uploadOf } from "./publish";
import type { Connection, Upload, Video } from "./types";

const video = (over: Partial<Video> = {}): Video => ({
  id: 1, title: "Aula", channelId: 1, projectId: null, stage: "pronto", format: "video", scheduledAt: null, idea: "",
  script: "", position: 0, description: "", tags: [], language: "pt-BR", category: "22", visibility: "private",
  madeForKids: false, synthetic: false, playlists: [], file: { name: "a.mp4", size: 10, shape: null }, thumb: null, createdAt: "", updatedAt: "", ...over,
});
const upload = (over: Partial<Upload> = {}): Upload => ({
  id: 1, videoId: 1, title: "Aula", visibility: "private", publishAt: null, state: "enviado", sent: 10, total: 10,
  remoteId: "x", remoteState: "pronto", remotePrivacy: "private", thumb: "", playlists: "", playlistsError: "", error: "", createdAt: "", finishedAt: null, ...over,
});
const link: Connection = { channelId: 1, youtubeId: "UC1", title: "Canal", avatar: "", status: "ok", playlists: false };
const now = new Date("2030-01-01T12:00:00Z");

describe("o que falta para enviar", () => {
  it("nada, quando tudo está preenchido", () => {
    expect(missing(video(), link, now)).toEqual([]);
  });

  it("cada problema aparece com o que fazer", () => {
    expect(missing(video({ file: null, madeForKids: null, title: "a < b" }), undefined, now)).toEqual([
      "escolher o arquivo do vídeo",
      "tirar os sinais < e > do título e da descrição",
      "responder se é para crianças",
      "conectar o canal ao YouTube",
    ]);
    expect(missing(video(), { ...link, status: "expirada" }, now)).toEqual(["conectar o canal de novo"]);
    expect(missing(video({ playlists: ["PL1"] }), link, now)).toEqual(["permitir as playlists ou desmarcar todas"]);
    expect(missing(video({ playlists: ["PL1"] }), { ...link, playlists: true }, now)).toEqual([]);
    expect(tellMissing([])).toBe("");
    expect(tellMissing(["um"])).toBe("Falta um");
    expect(tellMissing(["um", "dois", "três"])).toBe("Falta um, dois e três");
  });

  it("agendamento precisa de folga, com o mesmo limite do backend", () => {
    const at = (scheduledAt: string | null) => missing(video({ visibility: "scheduled", scheduledAt }), link, now);
    expect(at(null)).toEqual(["escolher o dia e o horário"]);
    expect(at("2030-01-01T12:14:59Z")).toHaveLength(1);
    expect(at("2030-01-01T12:15:00Z")).toEqual([]);
    // Sem agendar, uma data vencida é só do calendário.
    expect(missing(video({ scheduledAt: "2020-01-01T00:00:00Z" }), link, now)).toEqual([]);
  });
});

describe("envios", () => {
  it("o aberto vale mais que o entregue, e o entregue mais que o cancelado", () => {
    const canceled = upload({ id: 3, state: "cancelado" });
    const refused = upload({ id: 1, remoteState: "recusado" });
    expect(uploadOf([refused, canceled], 1)?.id).toBe(3);
    expect(uploadOf([upload({ id: 2 }), canceled], 1)?.id).toBe(2);
    expect(uploadOf([upload({ id: 2, remoteState: "removido" }), upload({ id: 4, state: "falhou" })], 1)?.id).toBe(4);
    expect(uploadOf([upload()], 9)).toBeUndefined();
  });

  it("a lista de publicar deixa de fora o que já foi ou está indo", () => {
    const videos = [
      video({ id: 1 }), video({ id: 2 }), video({ id: 3, stage: "ideia", file: null }), video({ id: 4, stage: "edicao" }),
      video({ id: 5, stage: "publicado" }), video({ id: 6, file: null, scheduledAt: "2030-01-02T00:00:00Z" }),
    ];
    const uploads = [upload({ videoId: 1, state: "fila" }), upload({ id: 2, videoId: 2, state: "cancelado" })];
    expect(toPublish(videos, uploads).map((v) => v.id)).toEqual([6, 4, 2]);
  });

  it("diz o que está acontecendo sem inventar", () => {
    const say = (over: Partial<Upload>) => tell(upload(over), null, "2030-01-01", "UTC").text;
    expect(say({})).toBe("No YouTube, privado");
    expect(say({ remotePrivacy: "public" })).toBe("Público no YouTube");
    expect(say({ remoteState: "processando" })).toBe("Chegou. O YouTube está processando");
    expect(say({ visibility: "scheduled", publishAt: "2030-01-02T18:00:00Z" })).toBe("Publica amanhã às 18:00");
    expect(say({ remoteState: "removido" })).toBe("Não está mais no YouTube");
    expect(say({ remoteState: "recusado", error: "Recusado por direitos." })).toBe("Recusado por direitos.");
    expect(say({ playlists: "falhou", playlistsError: "Não entrou em “Aulas”." })).toBe("Não entrou em “Aulas”.");
    expect(say({ state: "enviando" })).toBe("Começando…");
    const live = { id: 1, sent: 10, total: 10, rate: 5, note: "" };
    expect(tell(upload({ state: "enviando" }), live, "2030-01-01", "UTC").text).toBe("Esperando o YouTube confirmar");
  });

  it("os passos acompanham o que já foi feito", () => {
    const done = (...args: Parameters<typeof firstSteps>) => firstSteps(...args).map((s) => s.done);
    expect(done([], [], [])).toEqual([false, false, false]);
    expect(done([], [], [{ ...link, status: "expirada" }])).toEqual([false, false, false]);
    expect(done([video()], [], [link])).toEqual([true, true, false]);
    expect(done([], [upload({ state: "falhou" })], [])).toEqual([true, true, false]);
    expect(done([], [upload()], [])).toEqual([true, true, true]);
  });
});

describe("padrão do canal", () => {
  const aula = { ...BLANK_PRESET, titleStart: "AULA |", titleEnd: "#estudo" };

  // Mesmos casos do teste em Rust: o que a tela promete precisa ser o que o banco faz.
  it("veste o título sem repetir nem cortar", () => {
    expect(dressTitle("Frações", aula)).toBe("AULA | Frações #estudo");
    expect(dressTitle("AULA | Frações #estudo", aula)).toBe("AULA | Frações #estudo");
    expect(dressTitle("Frações", BLANK_PRESET)).toBe("Frações");
    expect(dressTitle("é".repeat(90), aula)).toBe("é".repeat(90));
  });

  it("diz o que já vem pronto", () => {
    expect(tellPreset(undefined)).toBe("");
    expect(tellPreset(BLANK_PRESET)).toBe("");
    expect(tellPreset({ ...aula, description: "x", madeForKids: false, visibility: "scheduled" })).toBe(
      "título, descrição, a resposta sobre crianças e agendado",
    );
  });

  it("uma live usa o dos vídeos longos", () => {
    const presets = [{ ...aula, channelId: 1, format: "video" as const }, { ...BLANK_PRESET, channelId: 1, format: "short" as const }];
    expect(presetOf(presets, 1, "live")?.titleStart).toBe("AULA |");
    expect(presetOf(presets, 1, "short")?.titleStart).toBe("");
    expect(presetOf(presets, 2, "video")).toBeUndefined();
  });

  it("sugere os próximos horários livres", () => {
    const at = new Date("2030-01-01T14:50:00Z"); // 11:50 em São Paulo
    const zone = "America/Sao_Paulo";
    // 12:00 está em cima da hora; às 18:00 já tem outro vídeo.
    expect(nextSlots([], ["2030-01-01T21:00:00Z"], at, zone)).toEqual([
      "2030-01-01T23:00:00Z", "2030-01-02T15:00:00Z", "2030-01-02T21:00:00Z", "2030-01-02T23:00:00Z",
    ]);
    const daily = nextSlots(["09:30"], [], at, zone);
    expect(daily.map((slot) => slotLabel(slot, "2030-01-01", zone))).toEqual([
      "amanhã 09:30", "qui, 3 09:30", "sex, 4 09:30", "sáb, 5 09:30",
    ]);
    // Em Tóquio são 23:50: a meia-noite que vem está em cima da hora, então vale a seguinte.
    expect(nextSlots(["00:00"], [], at, "Asia/Tokyo", 1)).toEqual(["2030-01-02T15:00:00Z"]);
  });
});

it("avisa quando o arquivo não combina com o tipo escolhido", () => {
  const file = (width: number, height: number, seconds: number, short: boolean) => ({ name: "a", size: 1, shape: { width, height, seconds, short } });
  expect(formatClash("video", null)).toBeNull();
  expect(formatClash("short", { name: "a", size: 1, shape: null })).toBeNull();
  expect(formatClash("short", file(1080, 1920, 60, true))).toBeNull();
  expect(formatClash("live", file(1080, 1920, 60, true))).toBeNull();
  expect(formatClash("video", file(1080, 1920, 60, true))).toMatch(/como Short/);
  expect(formatClash("short", file(1920, 1080, 60, false))).toMatch(/deitado/);
  expect(formatClash("short", file(1080, 1920, 200, false))).toMatch(/mais de 3 minutos/);
});

it("formata tamanhos, tempos e etapas", () => {
  expect([0, 900, 1536, 5_242_880, 1_610_612_736, 200 * 1024 ** 3].map(formatSize)).toEqual([
    "0 bytes", "900 bytes", "2 KB", "5 MB", "1,5 GB", "200 GB",
  ]);
  expect([5, 61, 3600, 3700].map(formatLeft)).toEqual(["menos de 1 min", "faltam 2 min", "faltam 1 h", "faltam 1 h 2 min"]);
  expect([5, 65, 3725.4].map(formatDuration)).toEqual(["0:05", "1:05", "1:02:05"]);
  expect([statusLabel("edicao", false), statusLabel("edicao", true), statusLabel("ideia", false)]).toEqual(["A publicar", "Edição", "Ideia"]);
  expect(CATEGORIES).toHaveLength(15);
});
