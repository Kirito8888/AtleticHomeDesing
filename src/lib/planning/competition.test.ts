import { describe, expect, it } from "vitest";

import { hashShareToken, isShareToken, newShareToken } from "@/lib/security/share-token";

import { type CompeteData, type CompeteProtocol, type CompeteRule, competeStatus, countdownLabel, hhmm, sheetBest, warmupSchedule } from "./competition";
import { buildIcs, foldLine, icsText } from "./ics";

describe("modo competición", () => {
  it("cuenta atrás", () => {
    expect(countdownLabel("2026-10-10", "2026-10-07")).toBe("D−3");
    expect(countdownLabel("2026-10-07", "2026-10-07")).toBe("Día D");
    expect(countdownLabel("2026-10-06", "2026-10-07")).toBe("D+1");
  });

  it("mejor intento de la hoja", () => {
    expect(sheetBest([{ markM: 50, isFoul: false, windMs: null }, { markM: 55, isFoul: true, windMs: null }, { markM: null, isFoul: false, windMs: null }])).toBe(50);
    expect(sheetBest([{ markM: null, isFoul: true, windMs: null }])).toBeNull();
  });
});

describe("calentamiento cronometrado", () => {
  it("bloques hacia atrás desde la hora de la prueba", () => {
    const blocks = [
      { name: "Movilidad", minutes: 10 },
      { name: "Carrera", minutes: 10 },
      { name: "Lanzamientos", minutes: 15 },
    ];
    const ev = 18 * 60; // 18:00
    expect(hhmm(warmupSchedule(blocks, ev, 0).startMin)).toBe("17:25");
    expect(warmupSchedule(blocks, ev, (17 * 60 + 20) * 60)).toMatchObject({ phase: "before", remainingSec: 300 });
    expect(warmupSchedule(blocks, ev, (17 * 60 + 40) * 60)).toMatchObject({ phase: "during", current: 1, remainingSec: 300 });
    expect(warmupSchedule(blocks, ev, ev * 60)).toMatchObject({ phase: "done" });
  });
});

describe("calendario .ics", () => {
  it("escapa, pliega y marca días completos con DTEND exclusivo", () => {
    expect(icsText("A, B; C\\D\nE")).toBe("A\\, B\\; C\\\\D\\nE");
    const long = "SUMMARY:" + "á".repeat(80);
    expect(foldLine(long).split("\r\n ").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    const ics = buildIcs("Atlenza", [{ uid: "e1", title: "Control, Burgos", start: new Date("2026-10-10"), allDay: true, location: "Pista" }], new Date("2026-10-07T10:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261010\r\nDTEND;VALUE=DATE:20261011");
    expect(ics).toContain("SUMMARY:Control\\, Burgos");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("tokens: 32 bytes, solo el hash se guarda", () => {
    const { token, hash } = newShareToken();
    expect(isShareToken(token)).toBe(true);
    expect(hash).toBe(hashShareToken(token));
    expect(hash).not.toContain(token);
    expect(isShareToken("../../etc")).toBe(false);
  });
});

describe("v3.9 AT11 · condiciones para competir (puro, datos sintéticos)", () => {
  const comp = { key: "ev:c1", day: "2027-03-10" };
  const pain = (o: Partial<{ competition: string; max: number; days: number }> = {}): CompeteRule => ({ key: "p", kind: "compete-pain", params: { competition: "all", zone: "z1", max: 2, days: 2, ...o } });
  const proto = (current: number, since: (string | null)[], done: boolean[][]): CompeteProtocol => ({
    area: "ELBOW",
    current,
    createdDay: "2027-01-01",
    phases: since.map((s, i) => ({ name: `F${i + 1}`, since: s, criteria: (done[i] ?? []).map((d, j) => ({ text: `c${j}`, done: d })) })),
  });
  const data = (o: Partial<CompeteData> = {}): CompeteData => ({ today: "2027-03-05", morning: {}, zoneNames: { z1: "Codo" }, protocols: {}, ...o });

  it("sin condiciones no hay estado (no se inventa ninguna)", () => {
    expect(competeStatus([], comp, data())).toBeNull();
    // una condición de otra competición no se aplica
    expect(competeStatus([pain({ competition: "ev:otra" })], comp, data())).toBeNull();
  });

  it("dolor: sin control = «falta dato», nunca «puedes»", () => {
    const v = competeStatus([pain()], comp, data())!;
    expect(v.state).toBe("missing");
    expect(v.checks[0].reason).toMatch(/no hay control/);
  });

  it("dolor: por encima = «no todavía» con el motivo; al anotar un control que lo cumple = «puedes»", () => {
    const over = competeStatus([pain({ days: 1 })], comp, data({ morning: { "2027-03-05": { z1: 5 } } }))!;
    expect(over.state).toBe("not-yet");
    expect(over.checks[0].reason).toMatch(/dolor 5\/10 el 05\/03 \(máximo 2\)/);
    expect(competeStatus([pain({ days: 1 })], comp, data({ morning: { "2027-03-05": { z1: 2 } } }))!.state).toBe("ok");
  });

  it("dolor: la ventana son los N días que terminan hoy (o el día D) y otra zona no cuenta", () => {
    const m = { "2027-03-03": { z1: 6 }, "2027-03-05": { z1: 1, z2: 9 } };
    expect(competeStatus([pain({ days: 3 })], comp, data({ morning: m }))!.state).toBe("not-yet");
    expect(competeStatus([pain({ days: 2 })], comp, data({ morning: m }))!.state).toBe("ok");
    // pasado el día D la ventana se queda en el día D
    expect(competeStatus([pain({ days: 1 })], { ...comp, day: "2027-03-05" }, data({ today: "2027-03-08", morning: m }))!.state).toBe("ok");
  });

  it("fase de AT2: sin vuelta = falta dato; fase inferior = no todavía; alcanzada hace menos de N días = no todavía; con N días = puedes", () => {
    const r: CompeteRule = { key: "f", kind: "compete-phase", params: { competition: "ev:c1", injury: "i1", phase: 2, days: 7 } };
    expect(competeStatus([r], comp, data())!.state).toBe("missing");
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(0, [null, null], []) } }))!.checks[0].reason).toMatch(/estás en «F1»; hace falta «F2»/);
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(1, [null, "2027-03-01"], []) } }))!.state).toBe("not-yet");
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(1, [null, "2027-02-20"], []) } }))!.state).toBe("ok");
    // fase alcanzada sin fecha de inicio = falta dato (no se supone)
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(1, [null, null], []) } }))!.state).toBe("missing");
    // una fase que no existe = falta dato
    expect(competeStatus([{ ...r, params: { ...r.params, phase: 5 } }], comp, data({ protocols: { i1: proto(1, [null, "2027-02-20"], []) } }))!.state).toBe("missing");
  });

  it("criterios: todos marcados = puedes; alguno sin marcar = no todavía con cuáles; sin criterios = falta dato", () => {
    const r: CompeteRule = { key: "c", kind: "compete-criteria", params: { competition: "all", injury: "i1", phase: 1 } };
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(0, [null], [[true, false]]) } }))!.checks[0].reason).toBe("falta: c1");
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(0, [null], [[true, true]]) } }))!.state).toBe("ok");
    expect(competeStatus([r], comp, data({ protocols: { i1: proto(0, [null], [[]]) } }))!.state).toBe("missing");
  });

  it("estado conjunto: «no todavía» manda sobre «falta dato»; «puedes» solo si todas se cumplen con dato", () => {
    const crit: CompeteRule = { key: "c", kind: "compete-criteria", params: { competition: "all", injury: "i1", phase: 1 } };
    const ok = { i1: proto(0, [null], [[true]]) };
    expect(competeStatus([pain(), crit], comp, data({ protocols: ok }))!.state).toBe("missing");
    expect(competeStatus([pain(), crit], comp, data({ protocols: { i1: proto(0, [null], [[false]]) } }))!.state).toBe("not-yet");
    expect(competeStatus([pain(), crit], comp, data({ protocols: ok, morning: { "2027-03-05": { z1: 0 } } }))!.state).toBe("ok");
  });
});
