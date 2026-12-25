import { describe, expect, it } from "vitest";

import { endingPlans, jointCalendar, type PanelAthlete, silentFichas, withoutPlan } from "./panel";

const a = (id: string, x: Partial<PanelAthlete> = {}): PanelAthlete => ({ id, kind: "ficha", name: id.toUpperCase(), archived: false, restricted: false, plan: "ok", planDays: 30, ...x });

describe("E8 · panel de la entrenadora", () => {
  it("planes que acaban, el más urgente primero; archivadas y limitadas fuera", () => {
    const rows = [a("x", { plan: "ending", planDays: 5 }), a("y", { plan: "ending", planDays: 0, kind: "cuenta" }), a("z", { plan: "ending", planDays: 1, archived: true }), a("w", { plan: "ending", planDays: 1, restricted: true }), a("ok")];
    expect(endingPlans(rows)).toEqual([
      { id: "y", name: "Y", href: "/coach/multi?athlete=y", text: "acaba hoy" },
      { id: "x", name: "X", href: "/coach/athletes/x", text: "acaba en 5 días" },
    ]);
  });
  it("sin plan activo; si no comparte la planificación no se dice nada", () => {
    expect(withoutPlan([a("x", { plan: "none", planDays: null }), a("y", { plan: null, planDays: null, kind: "cuenta" })]).map((i) => i.id)).toEqual(["x"]);
  });
  it("sin registro: solo con plazo configurado, solo fichas, desde el alta si nunca hubo nada", () => {
    const rows = [
      { ...a("x"), lastLog: "2026-10-01", since: "2026-01-01" },
      { ...a("y"), lastLog: null, since: "2026-09-01" },
      { ...a("z"), lastLog: "2026-10-07", since: "2026-01-01" },
      { ...a("c", { kind: "cuenta" }), lastLog: null, since: "2020-01-01" },
      { ...a("new"), lastLog: null, since: "2026-10-08" },
    ];
    expect(silentFichas(rows, null, "2026-10-08")).toEqual([]);
    expect(silentFichas(rows, 7, "2026-10-08").map((i) => [i.id, i.text])).toEqual([["y", "sin ningún registro desde el alta (37 días)"], ["x", "último registro hace 7 días"]]);
  });
  it("calendario conjunto: la misma competición sale una vez con todas sus atletas", () => {
    const names = new Map([["1", "Bea"], ["2", "Ana"]]);
    expect(jointCalendar([{ userId: "1", date: "2026-11-02", title: "Control" }, { userId: "2", date: "2026-11-02", title: " control " }, { userId: "1", date: "2026-11-01", title: "Cross" }, { userId: "9", date: "2026-11-01", title: "Ajena" }], names)).toEqual([
      { date: "2026-11-01", title: "Cross", athletes: [{ id: "1", name: "Bea" }] },
      { date: "2026-11-02", title: "Control", athletes: [{ id: "2", name: "Ana" }, { id: "1", name: "Bea" }] },
    ]);
  });
});
