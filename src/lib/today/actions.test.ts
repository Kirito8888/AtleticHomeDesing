import { describe, expect, it } from "vitest";

import { mealForHour, todayActions, type TodayInput } from "./actions";

const base: TodayInput = {
  sessions: [],
  dueCards: 0,
  mealsLogged: [],
  hour: 9,
  weekday: 3,
  reviewed: false,
  light: { level: "green", label: "ok", reasons: [] },
  hidden: [],
};

describe("todayActions", () => {
  it("entre semana: sesión planificada manda sobre toma y repasos", () => {
    const r = todayActions({ ...base, sessions: [{ id: "s1", title: "Fuerza", status: "PLANNED", durationSec: 3600 }], dueCards: 4 });
    expect(r.main).toMatchObject({ id: "session", href: "/training/s1" });
    expect(r.rest.map((a) => a.id)).toEqual(["meal", "cards"]);
  });
  it("fin de semana sin revisar: aparece la revisión; entre semana no", () => {
    expect(todayActions({ ...base, weekday: 6 }).rest.concat(todayActions({ ...base, weekday: 6 }).main ?? []).map((a) => a.id)).toContain("review");
    const wk = todayActions({ ...base, weekday: 2 });
    expect([wk.main, ...wk.rest].map((a) => a?.id)).not.toContain("review");
  });
  it("semáforo ámbar o rojo va primero; con recuperación oculta no se muestra ni sus motivos", () => {
    const light = { level: "red" as const, label: "descanso", reasons: ["dolor 7/10"] };
    expect(todayActions({ ...base, light }).main?.id).toBe("recovery");
    const hidden = todayActions({ ...base, light, hidden: ["recovery"] });
    expect(JSON.stringify(hidden)).not.toMatch(/dolor|descanso/);
  });
  it("módulos ocultos y toma ya registrada no generan acción", () => {
    const r = todayActions({ ...base, dueCards: 3, mealsLogged: ["BREAKFAST"], hidden: ["study"] });
    expect(r.main).toBeNull();
  });
  it("toma según la hora", () => {
    expect([8, 12, 14, 18, 21].map(mealForHour)).toEqual(["BREAKFAST", "MID_MORNING", "LUNCH", "SNACK", "DINNER"]);
  });

  describe("AT8 · atleta", () => {
    const ath = { morning: false, close: null, pain: null, sessionDetail: null };
    const planned = [{ id: "s1", title: "Técnica", status: "PLANNED", durationSec: 3600 }];
    it("orden por estado: dolor → cierre → mañana → semáforo → sesión", () => {
      const all = todayActions({ ...base, sessions: planned, light: { level: "red", label: "descanso", reasons: [] }, athlete: { morning: true, close: { sessionId: "s1" }, pain: { sessionId: "s0", slug: "hora" }, sessionDetail: null } });
      expect([all.main?.id, ...all.rest.map((a) => a.id)]).toEqual(["pain", "close", "morning", "recovery"]);
      expect(all.main?.href).toBe("/training/s0/dolor?m=hora");
      const m = todayActions({ ...base, sessions: planned, athlete: { ...ath, morning: true } });
      expect(m.main).toMatchObject({ id: "morning", href: "/recovery/manana" });
      expect(todayActions({ ...base, sessions: planned, athlete: ath }).main?.id).toBe("session");
    });
    it("el detalle de la sesión lleva el tope y el escalón solo si vienen", () => {
      const r = todayActions({ ...base, sessions: planned, athlete: { ...ath, sessionDetail: "escalón 2/4 · Carga · tope 20 por sesión" } });
      expect(r.main?.detail).toContain("tope 20 por sesión");
      expect(todayActions({ ...base, sessions: planned, athlete: ath }).main?.detail).not.toMatch(/tope|escalón/);
    });
    it("módulos ocultos: sin recuperación no hay control; sin entreno no hay cierre ni dolor", () => {
      const a = { morning: true, close: { sessionId: "s1" }, pain: { sessionId: "s1", slug: "durante" as const }, sessionDetail: null };
      expect(todayActions({ ...base, athlete: a, hidden: ["recovery", "training"] }).main?.id).not.toMatch(/morning|close|pain/);
      expect(JSON.stringify(todayActions({ ...base, athlete: a, hidden: ["recovery", "training"] }))).not.toMatch(/dolor|manana/);
    });
    it("resumen: kcal y avisos; sin nutrición no hay kcal", () => {
      expect(todayActions({ ...base, kcal: { eaten: 800, goal: 2400 }, alerts: 2 }).summary).toEqual({ kcal: { eaten: 800, goal: 2400 }, alerts: 2 });
      expect(todayActions({ ...base, kcal: { eaten: 800, goal: null }, hidden: ["nutrition"] }).summary.kcal).toBeNull();
    });
  });
});
