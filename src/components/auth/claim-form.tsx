"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { claimAction, previewClaimAction } from "@/app/reclamar/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/constants";
import { formatDate } from "@/lib/format";
import { CLAIM_SCOPES, type ClaimPreview } from "@/lib/managed/claim";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const check = "mt-0.5 size-5 shrink-0";
const row = "flex min-h-11 items-start gap-2 py-2";

/** v3.13 E10 · La atleta crea su cuenta, decide qué hacer con el histórico y qué ve su entrenadora. */
export function ClaimForm({ texts }: { texts: { recoveryConsent: string; nutritionConsent: string } }) {
  const token = useRef("");
  const [preview, setPreview] = useState<ClaimPreview | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scopes, setScopes] = useState<string[]>(CLAIM_SCOPES.filter((s) => !s.health).map((s) => s.value));
  const [consents, setConsents] = useState({ recoveryConsent: false, nutritionConsent: false });
  const [history, setHistory] = useState<"keep" | "erase">("keep");
  const [pending, start] = useTransition();

  useEffect(() => {
    // El token no se queda en la barra ni en el historial. En desarrollo el efecto corre dos veces: no se pierde el ya leído.
    token.current ||= window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname);
    previewClaimAction(token.current)
      .then((r) => (r.preview ? setPreview(r.preview) : setInvalid(r.error ?? "El enlace no es válido.")))
      .catch(() => setInvalid("No se pudo comprobar el enlace. Vuelve a abrirlo cuando tengas conexión."));
  }, []);

  if (invalid)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Enlace no válido</CardTitle>
          <CardDescription data-testid="claim-invalid" role="alert">{invalid}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          <Link href="/login" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">Ya tengo cuenta: entrar</Link>
        </CardContent>
      </Card>
    );
  if (!preview) return <p role="status" className="text-center text-sm text-muted-foreground">Comprobando el enlace…</p>;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // sin `action`: React vaciaría los campos tras un error
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    setError(null);
    start(async () => {
      const r = await claimAction({ token: token.current, name: text("name"), email: text("email"), password: text("password"), birthDate: text("birthDate"), history, scopes, canPlan: f.get("canPlan") === "on", ...consents, terms: f.get("terms") === "on" });
      if (r?.error) setError(r.error);
    });
  };
  return (
    <Card data-testid="claim-form">
      <CardHeader>
        <CardTitle>
          <h1>Crea tu cuenta</h1>
        </CardTitle>
        <CardDescription>
          {preview.coach} lleva tu planificación en Atlenza y te invita a tener tu propia cuenta. El enlace sirve una vez y caduca el {formatDate(preview.expiresAt)}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" onSubmit={submit} className="grid gap-6 text-sm">
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-base font-semibold">1. Lo que ya hay sobre ti</legend>
            <p data-testid="claim-counts" className="text-muted-foreground">
              {count(preview.sessions, "sesión", "sesiones")}, {count(preview.plans, "plan", "planes")}, {count(preview.marks, "marca", "marcas")} y {count(preview.tests, "test", "tests")}.
            </p>
            <label className={row}>
              <input type="radio" name="history" className={check} checked={history === "keep"} onChange={() => setHistory("keep")} />
              <span>Quedármelo en mi cuenta. Podré verlo, descargarlo y borrarlo cuando quiera.</span>
            </label>
            <label className={row}>
              <input type="radio" name="history" className={check} checked={history === "erase"} onChange={() => setHistory("erase")} />
              <span>Borrarlo todo y empezar de cero. No se puede deshacer, y mi entrenadora también lo pierde.</span>
            </label>
            <p className="text-xs text-muted-foreground">En los dos casos, tu entrenadora conserva las cuotas que haya apuntado (concepto, importe y fecha), con el alias que te puso.</p>
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-2 text-base font-semibold">2. Tus datos</legend>
            <div className="grid gap-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" autoComplete="name" required maxLength={100} className="h-11" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required className="h-11" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input id="password" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required aria-describedby="password-help" className="h-11" />
              <p id="password-help" className="text-xs text-muted-foreground">Mínimo {MIN_PASSWORD_LENGTH} caracteres.</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="birthDate">Fecha de nacimiento</Label>
              <Input id="birthDate" name="birthDate" type="date" autoComplete="bday" required aria-describedby="birth-help" className="h-11" />
              <p id="birth-help" className="text-xs text-muted-foreground">Hay que haber cumplido 14 años. Se guarda en tu perfil; tu entrenadora no la ve.</p>
            </div>
          </fieldset>

          <fieldset className="grid gap-1">
            <legend className="mb-1 text-base font-semibold">3. Qué verá {preview.coach}</legend>
            <p className="text-muted-foreground">Verá tu nombre y tu email, y lo que marques. Lo cambias o lo quitas cuando quieras en Ajustes.</p>
            {CLAIM_SCOPES.map((s) => {
              const on = scopes.includes(s.value);
              return (
                <div key={s.value}>
                  <label className={row}>
                    <input
                      type="checkbox"
                      className={check}
                      checked={on}
                      onChange={(e) => {
                        setScopes(e.target.checked ? [...scopes, s.value] : scopes.filter((x) => x !== s.value));
                        if (s.health) setConsents((c) => ({ ...c, [s.health!]: false })); // volver a marcar exige volver a consentir
                      }}
                    />
                    <span>{s.label}</span>
                  </label>
                  {s.health && on ? (
                    <div className="mb-2 ml-7 grid gap-1 rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">{texts[s.health]}</p>
                      <label className={row}>
                        <input type="checkbox" className={check} required checked={consents[s.health]} data-testid={s.health} onChange={(e) => setConsents((c) => ({ ...c, [s.health!]: e.target.checked }))} />
                        <span>Doy mi consentimiento para esto.</span>
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}
            <label className={row}>
              <input type="checkbox" name="canPlan" className={check} />
              <span>Puede planificar mis sesiones. Si no lo marcas, no podrá mandarte planes nuevos.</span>
            </label>
          </fieldset>

          <div>
            <label className={row}>
              <input type="checkbox" name="terms" className={check} required />
              <span>Acepto las condiciones de uso y la política de privacidad.</span>
            </label>
            <p className="ml-7 flex flex-wrap gap-x-4">
              <Link href="/legal/condiciones" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-2">Leer las condiciones</Link>
              <Link href="/legal/privacidad" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-2">Leer la política</Link>
            </p>
          </div>
          {error ? <p role="alert" data-testid="claim-error" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" className="h-12" disabled={pending} variant={history === "erase" ? "destructive" : "default"}>
            {pending ? "Creando…" : history === "erase" ? "Borrar el histórico y crear mi cuenta" : "Crear mi cuenta"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
