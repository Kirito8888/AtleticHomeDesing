/** v3.15 · Pide el consentimiento de salud desde cualquier envío. Una sola petición a la vez; sin la ventana montada, `false`. */
type Listener = (open: boolean) => void;
let listener: Listener | null = null;
let current: { promise: Promise<boolean>; resolve: (ok: boolean) => void } | null = null;

export const onHealthConsentAsked = (l: Listener) => {
  listener = l;
  return () => {
    if (listener === l) listener = null;
  };
};

export function askHealthConsent(): Promise<boolean> {
  if (current) return current.promise;
  if (!listener) return Promise.resolve(false);
  let resolve!: (ok: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  current = { promise, resolve };
  listener(true);
  return promise;
}

export function settleHealthConsent(ok: boolean) {
  const c = current;
  current = null;
  listener?.(false);
  c?.resolve(ok);
}

/** ¿Es la respuesta que pide el consentimiento? (cuerpo ya leído) */
export const wantsHealthConsent = (status: number, body: unknown) => status === 403 && (body as { details?: { code?: string } } | null)?.details?.code === "health_consent";
