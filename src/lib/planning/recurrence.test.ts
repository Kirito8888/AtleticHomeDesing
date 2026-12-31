import { describe, expect, it } from "vitest";

import { nextDue, repeatLabel } from "./recurrence";

describe("v3.22 · tareas que se repiten", () => {
  it("siguiente hueco posterior a la fecha y a hoy, sin acumular atrasados", () => {
    expect(nextDue("2026-10-05", "DAY", 1, null, "2026-10-05")).toBe("2026-10-06");
    expect(nextDue("2026-10-05", "WEEK", 1, null, "2026-10-01")).toBe("2026-10-12");
    expect(nextDue("2026-10-05", "WEEK", 1, null, "2026-10-27")).toBe("2026-11-02");
    expect(nextDue("2026-10-05", "WEEK", 2, null, "2026-10-05")).toBe("2026-10-19");
  });
  it("cada mes conserva el día original", () => {
    expect(nextDue("2027-01-31", "MONTH", 1, 31, "2027-01-31")).toBe("2027-02-28");
    expect(nextDue("2027-02-28", "MONTH", 1, 31, "2027-02-28")).toBe("2027-03-31");
  });
  it("etiquetas", () => {
    expect(repeatLabel("WEEK", 1)).toBe("Cada semana");
    expect(repeatLabel("MONTH", 3)).toBe("Cada 3 meses");
  });
});
