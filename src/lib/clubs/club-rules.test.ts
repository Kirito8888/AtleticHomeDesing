import { describe, expect, it } from "vitest";

import { attendanceRate, rideAccess, splitSeats, weeklyWalls } from "./club-rules";
import { madridWallToInstant, rideSchema } from "./events";

describe("v3.26 · reglas de clubes", () => {
  it("semanal: misma hora de pared aunque cambie el horario", () => {
    const walls = weeklyWalls("2027-03-22T19:30", 3);
    expect(walls).toEqual(["2027-03-22T19:30", "2027-03-29T19:30", "2027-04-05T19:30"]);
    expect(walls.map((w) => madridWallToInstant(w)!.toISOString())).toEqual(["2027-03-22T18:30:00.000Z", "2027-03-29T17:30:00.000Z", "2027-04-05T17:30:00.000Z"]);
  });

  it("plazas por orden de «Sí»; sin aforo, todas dentro", () => {
    const y = (memberId: string, at: number) => ({ memberId, yesAt: new Date(at), updatedAt: new Date(0) });
    const list = [y("c", 3), y("a", 1), y("b", 2)];
    expect(splitSeats(list, 2)).toEqual({ confirmed: ["a", "b"], waiting: ["c"] });
    expect(splitSeats(list, null).confirmed).toEqual(["a", "b", "c"]);
  });

  it("asistencia sin listas = sin datos, nunca 0 %", () => {
    expect(attendanceRate([])).toEqual({ present: 0, total: 0, pct: null });
    expect(attendanceRate([{ present: true }, { present: false }, { present: true }]).pct).toBe(67);
  });

  it("coche compartido: solo mayores de edad; atleta sin fecha de nacimiento, no", () => {
    expect(rideAccess("ATHLETE", "2008-06-02", "2026-06-02")).toBe("ok");
    expect(rideAccess("ATHLETE", "2008-06-03", "2026-06-02")).toBe("minor");
    expect(rideAccess("ATHLETE", null, "2026-06-02")).toBe("nodate");
    expect(rideAccess("COACH", null, "2026-06-02")).toBe("ok");
  });

  it("la oferta de coche no admite texto libre (ninguna dirección)", () => {
    expect(rideSchema.safeParse({ seats: 2, point: "CLUB", leg: "GO" }).success).toBe(true);
    expect(rideSchema.safeParse({ seats: 2, point: "Calle Mayor 1", leg: "GO" }).success).toBe(false);
    expect(rideSchema.safeParse({ seats: 2, point: "CLUB", leg: "GO", address: "Calle Mayor 1" }).success).toBe(false);
  });
});
