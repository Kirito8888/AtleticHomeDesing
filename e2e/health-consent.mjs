// v3.15 · Quien se registra desde la pantalla no ha dado el consentimiento de salud, y sin él el servidor no guarda nada de salud (403).
// Las suites que no prueban eso lo dan aquí, como lo haría la persona. El recorrido con la ventana se prueba en `salud.mts`.
export async function giveHealthConsent(page, base) {
  const url = base + "/api/account/health-consent";
  const { version } = await (await page.request.get(url)).json();
  const r = await page.request.post(url, { data: { accept: true, version } });
  if (!r.ok()) throw new Error(`consentimiento de salud: ${r.status()}`);
}
