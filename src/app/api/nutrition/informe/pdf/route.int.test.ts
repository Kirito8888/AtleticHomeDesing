// AT14 · Informe de nutrición en PDF sin navegador: la ruta arma el HTML (solo dieta, aviso de autoría) y lo entrega a
// la impresora, aquí falsa. El PDF real con Chromium se prueba en `e2e:asesor`.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { testStamp } from "@/test/stamp";

let current = { id: "", role: "ATHLETE" as const };
const printed: string[] = [];
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));
vi.mock("@/lib/study/pdf-render", () => ({
  assertPdfCapacity: () => {},
  renderPdf: async (html: string) => (printed.push(html), new TextEncoder().encode("%PDF-fake")),
}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("GET /api/nutrition/informe/pdf (sin navegador)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let r: typeof import("./route");
  let me: string;
  let other: string;
  const t = testStamp();

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    prisma = (await import("@/lib/prisma")).prisma;
    r = await import("./route");
    me = (await prisma.user.create({ data: { email: `inf-${t}@test.dev`, name: "Nombre Que No Sale" } })).id;
    other = (await prisma.user.create({ data: { email: `inf2-${t}@test.dev`, name: "Otra" } })).id;
    const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
    await prisma.macros.create({ data: { userId: me, date: day("2026-12-01"), mealType: "LUNCH", quantityG: 200, kcal: 1234, proteinG: 50, carbsG: 150, fatG: 40 } });
    await prisma.macros.create({ data: { userId: other, date: day("2026-12-01"), mealType: "LUNCH", quantityG: 100, kcal: 4321, proteinG: 10, carbsG: 10, fatG: 10 } });
    await prisma.recoveryMetrics.create({ data: { userId: me, date: day("2026-12-01"), bodyWeightKg: 67.43 } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [me, other] } } });
  });

  it("PDF descargable con el HTML del rango: solo dieta, aviso de autoría y nada ajeno", async () => {
    current = { id: me, role: "ATHLETE" };
    printed.length = 0;
    const res = await r.GET(new NextRequest("http://localhost/api/nutrition/informe/pdf?from=2026-12-01&to=2026-12-07"), undefined as never);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="informe-nutricion-2026-12-01_2026-12-07.pdf"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect(printed).toHaveLength(1);
    const html = printed[0];
    expect(html).toContain(AUTHORSHIP_NOTICE);
    expect(html).toContain("1234 kcal");
    expect(html).toMatch(/Días con registro: <strong>1 de 7<\/strong>/);
    expect(html).not.toContain("4321");
    expect(html).not.toMatch(/67[.,]43|Nombre Que No Sale|inf-\d+@test\.dev|localhost/);
  });
});
