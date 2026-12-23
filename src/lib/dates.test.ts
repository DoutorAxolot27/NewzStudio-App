import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dayOf,
  daysBetween,
  isTimeZone,
  monthGrid,
  relativeDay,
  timeOf,
  toInstant,
  weekOf,
  weekTitle,
} from "./dates";

const SP = "America/Sao_Paulo";
const NY = "America/New_York";

describe("fusos", () => {
  it("converte a hora local para UTC e de volta", () => {
    const instant = toInstant("2026-12-24", "22:30", SP);
    expect(instant).toBe("2026-12-25T01:30:00Z");
    expect(dayOf(instant, SP)).toBe("2026-12-24");
    expect(timeOf(instant, SP)).toBe("22:30");
  });

  it("mostra meia-noite como 00:00", () => {
    expect(timeOf(toInstant("2026-01-01", "00:00", SP), SP)).toBe("00:00");
  });

  it("respeita o horário de verão nos dois lados da virada", () => {
    // Nova York, 2026: começa em 8 de março e termina em 1º de novembro.
    expect(toInstant("2026-03-07", "12:00", NY)).toBe("2026-03-07T17:00:00Z");
    expect(toInstant("2026-03-08", "12:00", NY)).toBe("2026-03-08T16:00:00Z");
    expect(toInstant("2026-03-08", "00:30", NY)).toBe("2026-03-08T05:30:00Z");
    expect(toInstant("2026-11-01", "23:00", NY)).toBe("2026-11-02T04:00:00Z");
    // São Paulo tinha horário de verão em janeiro de 2019.
    expect(toInstant("2019-01-15", "12:00", SP)).toBe("2019-01-15T14:00:00Z");
  });

  it("ida e volta em fusos com meia hora", () => {
    for (const zone of ["Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Kiritimati", "UTC"]) {
      const instant = toInstant("2026-07-10", "09:15", zone);
      expect([dayOf(instant, zone), timeOf(instant, zone)]).toEqual(["2026-07-10", "09:15"]);
    }
  });

  it("reconhece nomes de fuso", () => {
    expect(isTimeZone(SP)).toBe(true);
    expect(isTimeZone("Marte/Olympus")).toBe(false);
  });
});

describe("calendário", () => {
  it("soma dias e meses sem escorregar", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
    expect(daysBetween("2026-12-22", "2027-01-01")).toBe(10);
  });

  it("monta semanas completas para todos os meses", () => {
    for (let month = 0; month < 48; month++) {
      const day = addMonths("2025-01-01", month);
      for (const start of ["sunday", "monday"] as const) {
        const grid = monthGrid(day, start);
        expect(grid.length % 7).toBe(0);
        const inside = grid.filter((d) => d.slice(0, 7) === day.slice(0, 7));
        expect(inside.length).toBe(daysBetween(day, addMonths(day, 1)));
        expect(grid[0]! <= day && grid[6]! >= day).toBe(true);
      }
    }
  });

  it("começa a semana no dia configurado", () => {
    expect(weekOf("2026-12-22", "sunday")[0]).toBe("2026-12-20");
    expect(weekOf("2026-12-22", "monday")[0]).toBe("2026-12-21");
    expect(weekOf("2026-12-20", "monday")[0]).toBe("2026-12-14");
  });

  it("dá nome à semana", () => {
    expect(weekTitle("2026-12-20", "2026-12-26")).toBe("20 a 26 de dezembro de 2026");
    expect(weekTitle("2026-12-27", "2027-01-02")).toBe("27 de dezembro a 2 de janeiro de 2027");
  });

  it("descreve dias próximos", () => {
    const today = "2026-12-22";
    expect(relativeDay(today, today)).toBe("hoje");
    expect(relativeDay("2026-12-23", today)).toBe("amanhã");
    expect(relativeDay("2026-12-19", today)).toBe("há 3 dias");
    expect(relativeDay("2027-01-20", today)).toBe("20 de jan.");
    expect(relativeDay("2027-12-20", today)).toContain("2027");
  });
});
