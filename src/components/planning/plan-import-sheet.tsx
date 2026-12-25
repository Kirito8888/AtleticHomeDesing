"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileUp } from "lucide-react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { useSharedFiles } from "@/lib/share-client";

type MesoPreview = {
  code: string;
  name: string;
  start: string;
  end: string;
  version: string | null;
  days: number;
  weeks: number;
  exercises: number;
  competitions: Array<{ date: string | null; relDay: number | null; title: string; variant: string | null }>;
  variants: Array<{ code: string; label: string }>;
  defaultVariant: string | null;
  currentVariant: string | null;
  warnings: string[];
  previousVersion?: string | null;
  versionChanged?: boolean;
  missingRm?: string[];
  diff: { created: number; changed: number; unchanged: number; removed: number; keptDone: number };
  dayDiff?: DayDiff[];
};
type DayDiff = {
  key: string;
  date: string | null;
  code: string;
  title: string;
  status: "new" | "changed" | "unchanged" | "done" | "removed";
  rows?: Array<{ exercise: string; sets: string; load: string; kg: string | null; ramp: boolean }>;
  kgChanges?: Array<{ exercise: string; before: string; after: string; direction: "up" | "down" | "same" }>;
  throwCap?: { before: number | null; after: number | null };
};
type Preview = { mesos: MesoPreview[]; skipped: Array<{ name: string; reason: string; errors?: string[] }>; totalDays: number; nameWarnings?: string[] };

const STATUS: Record<DayDiff["status"], string> = { new: "Nuevo", changed: "Cambia", unchanged: "Igual", done: "Ya hecho: no se toca", removed: "Se retira" };
const ARROW = { up: "↑ sube", down: "↓ baja", same: "cambia" } as const;

/** v3.9 AT9 · Días del bloque con su estado, los kg calculados con tu RM actual y los kg que suben o bajan. */
function DayDiffList({ days }: { days: DayDiff[] }) {
  const shown = days.filter((d) => d.status !== "unchanged");
  const same = days.length - shown.length;
  if (!shown.length) return <p className="mt-1.5 text-xs text-muted-foreground">Ningún día cambia.</p>;
  return (
    <details className="mt-1.5 text-xs" open={shown.length <= 12} data-testid="plan-day-diff">
      <summary className="cursor-pointer">Días que cambian ({shown.length}){same ? ` · ${same} iguales` : ""}</summary>
      <ul className="mt-1 grid gap-1.5">
        {shown.map((d) => (
          <li key={d.key} className="rounded border p-1.5" data-status={d.status}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">
                {d.date ? formatDate(d.date) : d.code} · {d.title}
              </span>
              <Badge variant={d.status === "new" || d.status === "changed" ? "secondary" : "outline"}>{STATUS[d.status]}</Badge>
            </div>
            {d.throwCap ? (
              <p className="mt-1" data-throw-cap>
                Tope de lanzamientos: {d.throwCap.before ?? "sin tope"} → <strong>{d.throwCap.after ?? "sin tope"}</strong>
              </p>
            ) : null}
            {d.kgChanges?.length ? (
              <ul className="mt-1" aria-label="kg que cambian">
                {d.kgChanges.map((c) => (
                  <li key={c.exercise} data-kg-change={c.direction}>
                    <strong>{ARROW[c.direction]}</strong> {c.exercise}: {c.before} → {c.after}
                  </li>
                ))}
              </ul>
            ) : null}
            {d.rows?.length ? (
              <ul className="mt-1 text-muted-foreground">
                {d.rows.map((r, i) => (
                  <li key={i}>
                    {r.ramp ? "↳ " : ""}
                    {r.exercise}
                    {r.sets ? ` · ${r.sets}` : ""}
                    {r.load ? ` · ${r.load}` : ""}
                    {r.kg && r.kg !== r.load ? <strong className="text-foreground"> = {r.kg}</strong> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
type Result = { mesos: string[]; days: number; sessionsCreated: number; sessionsUpdated: number; keptDone: number; events: number };

const MAX_BYTES = 30 * 1024 * 1024;

/** Planificación → Importar: sube el zip (o los PDF «día a día»), revisa y confirma. */
export function PlanImportSheet({ athleteId, label = "Importar plan" }: { athleteId?: string; label?: string } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  // v3.11 E4 · nombre real que no debe salir en el plan de una ficha: solo viaja en la vista previa, no se guarda
  const [realName, setRealName] = useState("");
  const [checkedName, setCheckedName] = useState("");
  // v1.8 · llegado desde «Compartir»
  useSharedFiles("plan", (shared) => {
    setOpen(true);
    void analyse(shared);
  });

  function form() {
    const f = new FormData();
    for (const file of files) f.append("files", file);
    if (athleteId) f.append("athleteId", athleteId);
    return f;
  }

  async function analyse(list: File[]) {
    setFiles(list);
    setPreview(null);
    if (!list.length) return;
    if (list.reduce((a, f) => a + f.size, 0) > MAX_BYTES) {
      toast.error("El plan supera 30 MB");
      return;
    }
    setBusy("preview");
    try {
      const f = new FormData();
      for (const file of list) f.append("files", file);
      if (athleteId) f.append("athleteId", athleteId);
      if (athleteId && realName.trim()) f.append("checkName", realName.trim());
      setCheckedName(realName.trim());
      setPreview(await api<Preview>("/api/planning/import", { form: f }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function commit() {
    setBusy("commit");
    try {
      const r = await api<Result>("/api/planning/import?commit=1", { form: form() });
      toast.success(
        `Plan importado: ${r.days} días en ${r.mesos.length} bloques · ${r.sessionsCreated} sesiones nuevas${r.sessionsUpdated ? `, ${r.sessionsUpdated} actualizadas` : ""}${r.keptDone ? ` · ${r.keptDone} ya hechas sin tocar` : ""}.`,
      );
      setOpen(false);
      setPreview(null);
      setFiles([]);
      setRealName("");
      setCheckedName("");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const changes = preview?.mesos.reduce((a, m) => a + m.diff.created + m.diff.changed + m.diff.removed + (m.versionChanged ? 1 : 0), 0) ?? 0;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {athleteId ? (
          <Button variant="outline" className="h-11" data-testid="ficha-import">
            <FileUp /> {label}
          </Button>
        ) : (
          <Button size="sm" variant="outline" aria-label="Importar plan">
            <FileUp /> <span className="hidden sm:inline">{label}</span>
          </Button>
        )}
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Importar planificación</SheetTitle>
          <SheetDescription>
            Sube el zip del plan, sus PDF «día a día», un Word (.docx) de mesociclo o un plan en JSON (formato «atlenza-plan»). El fichero no se guarda: solo se queda el plan ya ordenado por días (el nombre de la cabecera de un Word no se importa). Puedes volver a subir una versión nueva
            del plan: se actualiza lo pendiente y no se toca lo que ya hiciste.
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-4">
          {athleteId ? (
            <Field label="Nombre real de la atleta (opcional)" htmlFor="plan-real-name">
              <Input id="plan-real-name" value={realName} maxLength={80} autoComplete="off" onChange={(e) => setRealName(e.target.value)} aria-describedby="plan-real-name-help" />
              {files.length && realName.trim() !== checkedName ? (
                <Button type="button" variant="outline" className="h-11 justify-self-start" disabled={busy !== null} onClick={() => void analyse(files)}>
                  Buscar en el plan
                </Button>
              ) : null}
              <p id="plan-real-name-help" className="text-xs text-muted-foreground">Solo sirve para avisarte si sale en el plan. No se guarda: la ficha lleva únicamente el alias.</p>
            </Field>
          ) : null}
          <Field label="Plan (.zip, .pdf, Word .docx o .json)" htmlFor="plan-file">
            <Input id="plan-file" type="file" multiple accept=".zip,.pdf,.docx,.json,application/json,application/zip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => void analyse([...(e.target.files ?? [])])} />
          </Field>
          {busy === "preview" ? <p className="text-sm text-muted-foreground">Leyendo el plan… (unos segundos)</p> : null}

          {preview ? (
            <div className="grid gap-3" aria-label="Vista previa del plan">
              <p className="text-sm">
                <strong>{preview.totalDays}</strong> días en <strong>{preview.mesos.length}</strong> bloques.
              </p>
              {preview.nameWarnings?.length ? (
                <div role="status" data-testid="plan-name-warnings" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-sm">
                  <p className="font-medium">⚠ Puede llevar el nombre real</p>
                  <ul className="mt-1 list-disc pl-4">
                    {preview.nameWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <ul className="grid gap-2">
                {preview.mesos.map((m) => (
                  <li key={m.code} className="rounded-md border p-2.5 text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">
                        {m.code} · {m.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDate(m.start)}–{formatDate(m.end)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {m.days} días · {m.weeks} semanas · {m.exercises} ejercicios
                      {m.versionChanged ? (
                        <>
                          {" "}
                          · versión <strong>{m.previousVersion ?? "sin número"} → {m.version ?? "sin número"}</strong>
                        </>
                      ) : m.version ? (
                        ` · versión ${m.version}`
                      ) : (
                        ""
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {m.diff.created ? <Badge variant="secondary">{m.diff.created} nuevos</Badge> : null}
                      {m.diff.changed ? <Badge variant="secondary">{m.diff.changed} cambian</Badge> : null}
                      {m.diff.removed ? <Badge variant="secondary">{m.diff.removed} se retiran</Badge> : null}
                      {m.diff.unchanged ? <Badge variant="outline">{m.diff.unchanged} iguales</Badge> : null}
                      {m.diff.keptDone ? <Badge variant="outline">{m.diff.keptDone} ya hechos: no se tocan</Badge> : null}
                    </div>
                    {m.variants.length ? (
                      <p className="mt-1.5 text-xs">
                        Versiones: {m.variants.map((v) => v.label).join(" / ")}. Activa:{" "}
                        <strong>{m.variants.find((v) => v.code === (m.currentVariant ?? m.defaultVariant))?.label}</strong> (la cambias luego en «Versiones del plan»).
                      </p>
                    ) : null}
                    {m.competitions.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        🏆{" "}
                        {[...new Set(m.competitions.map((c) => (c.date ? `${formatDate(c.date)} ${c.title}` : c.title)))].slice(0, 4).join(" · ")}
                      </p>
                    ) : null}
                    {m.missingRm?.length ? (
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                        Sin RM en tu tabla (sus kg no se calculan): {m.missingRm.join(", ")}.
                      </p>
                    ) : null}
                    {m.dayDiff ? <DayDiffList days={m.dayDiff} /> : null}
                    {m.warnings.length ? (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-amber-700 dark:text-amber-400">{m.warnings.length} avisos</summary>
                        <ul className="mt-1 list-disc pl-4">
                          {m.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
              {preview.skipped.length ? (
                <details className="text-xs text-muted-foreground" open={!preview.mesos.length} data-testid="plan-skipped">
                  <summary className="cursor-pointer">{preview.skipped.length} ficheros no se importan</summary>
                  <ul className="mt-1 list-disc pl-4">
                    {preview.skipped.map((s) => (
                      <li key={s.name}>
                        {s.name}: {s.reason}
                        {s.errors?.length ? (
                          <ul className="mt-0.5 list-[circle] pl-4 text-foreground">
                            {s.errors.map((e) => (
                              <li key={e}>
                                <code className="break-all">{e}</code>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <Button type="button" disabled={busy !== null || !preview.mesos.length || !changes} onClick={() => void commit()}>
                {busy === "commit" ? "Importando…" : changes ? `Importar ${preview.totalDays} días` : "Nada nuevo que importar"}
              </Button>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
