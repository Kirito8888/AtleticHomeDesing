// v3.26 · Reglas puras de clubes: sin BD ni esquemas (las importan también los componentes de cliente).

/** Fechas «de pared» (AAAA-MM-DDTHH:mm, Madrid) de un evento semanal: misma hora aunque cambie el horario. */
export function weeklyWalls(wall: string, count: number): string[] {
  const [date, time] = wall.split("T");
  const base = Date.parse(`${date}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => `${new Date(base + i * 7 * 864e5).toISOString().slice(0, 10)}T${time}`);
}
export const MAX_WEEKS = 26;

export interface YesResponse {
  memberId: string;
  yesAt: Date | null;
  updatedAt: Date;
}

/** Reparte las plazas por orden de «Sí». `yes` = solo atletas. Sin aforo, todas dentro. */
export function splitSeats(yes: YesResponse[], capacity: number | null): { confirmed: string[]; waiting: string[] } {
  const ids = [...yes]
    .sort((a, b) => (a.yesAt ?? a.updatedAt).getTime() - (b.yesAt ?? b.updatedAt).getTime() || a.memberId.localeCompare(b.memberId))
    .map((r) => r.memberId);
  return capacity == null ? { confirmed: ids, waiting: [] } : { confirmed: ids.slice(0, capacity), waiting: ids.slice(capacity) };
}

/** Ventana del porcentaje de asistencia. */
export const ATTENDANCE_DAYS = 90;

/** Sin ninguna lista pasada = null (nunca 0 %). */
export function attendanceRate(marks: Array<{ present: boolean }>): { present: number; total: number; pct: number | null } {
  const present = marks.filter((m) => m.present).length;
  return { present, total: marks.length, pct: marks.length ? Math.round((present / marks.length) * 100) : null };
}

/** Punto de encuentro: lista cerrada a propósito, para no guardar nunca direcciones particulares. */
export const RIDE_POINTS = ["CLUB", "STATION", "PARKING", "ASK"] as const;
export type RidePointKey = (typeof RIDE_POINTS)[number];
export const RIDE_POINT_LABEL: Record<RidePointKey, string> = {
  CLUB: "Puerta de la instalación del club",
  STATION: "Estación o parada de transporte público",
  PARKING: "Aparcamiento de la instalación",
  ASK: "A concretar en persona",
};
export const RIDE_LEGS = ["BOTH", "GO", "BACK"] as const;
export type RideLegKey = (typeof RIDE_LEGS)[number];
export const RIDE_LEG_LABEL: Record<RideLegKey, string> = { BOTH: "Ida y vuelta", GO: "Solo ida", BACK: "Solo vuelta" };
export const MAX_SEATS = 8;
export const NOTICE_MAX = 1000;

/** Coche compartido solo entre mayores de edad. Las atletas sin fecha de nacimiento no entran; el staff del club sí. */
export type RideAccess = "ok" | "minor" | "nodate";
export function rideAccess(role: "ADMIN" | "COACH" | "ATHLETE", birthDay: string | null, todayIso: string): RideAccess {
  if (!birthDay) return role === "ATHLETE" ? "nodate" : "ok";
  const limit = `${Number(todayIso.slice(0, 4)) - 18}${todayIso.slice(4)}`;
  return birthDay <= limit ? "ok" : "minor";
}
