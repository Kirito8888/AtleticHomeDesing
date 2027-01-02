"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";

import { BodyFigure } from "@/components/figure/body-figure";
import { MuscleSilhouette } from "@/components/form/body-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { muscleIds, rgbCss, ROLE_RGB, unitOf } from "@/lib/figure/muscles";
import { EQUIPMENT_LABEL, isEquipment } from "@/lib/training/exercise-equipment";
import { equipmentOf, type ExerciseOption, type MovementPattern, PATTERN_LABEL, primaryUnits, searchExercises } from "@/lib/training/exercise-search";
import { MUSCLE_UNIT_LABEL, MUSCLE_UNITS, type MuscleUnit } from "@/lib/training/muscle-units";
import { cn } from "@/lib/utils";

import type { Exercises } from "./use-exercises";

const QUICK = 8;
const STEP = 20;
const byLabel = <K extends string>(labels: Record<K, string>) => (Object.entries(labels) as Array<[K, string]>).sort((a, b) => a[1].localeCompare(b[1], "es"));
const EQUIPMENT = byLabel(EQUIPMENT_LABEL);
const PATTERNS = byLabel(PATTERN_LABEL);

const about = (e: ExerciseOption) =>
  [
    e.recent != null ? "Reciente" : e.mine ? "Propio" : "",
    primaryUnits(e).slice(0, 2).map((u) => MUSCLE_UNIT_LABEL[u]).join(", "),
    equipmentOf(e).filter(isEquipment).slice(0, 2).map((x) => EQUIPMENT_LABEL[x]).join(", "),
  ].filter(Boolean).join(" · ");

function Results({ items, onPick, href }: { items: ExerciseOption[]; onPick?: (e: ExerciseOption) => void; href?: (id: string) => string }) {
  const id = useId();
  // El detalle va fuera del botón (su nombre accesible es solo el ejercicio); el ::after hace que toda la fila se pueda tocar
  const row = "flex min-h-11 w-full items-center gap-2 px-2 pt-1.5 text-left text-sm after:absolute after:inset-0";
  return (
    <ul className="grid gap-1">
      {items.map((e, i) => {
        const info = about(e);
        const described = info ? `${id}-${i}` : undefined;
        return (
          <li key={e.id} className="relative rounded hover:bg-accent">
            {href ? (
              <Link href={href(e.id)} prefetch={false} className={row} aria-describedby={described}>
                {e.name}
              </Link>
            ) : (
              <button type="button" className={row} aria-describedby={described} onClick={() => onPick?.(e)}>
                <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">{e.name}</span>
              </button>
            )}
            {info ? (
              <p id={described} className={cn("-mt-1.5 px-2 pb-1.5 text-xs text-muted-foreground", !href && "pl-8")}>
                {info}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function CatalogStatus({ status }: { status: Exercises["status"] }) {
  if (status === "ready") return null;
  return (
    <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
      {status === "loading" ? "Cargando el catálogo…" : "No se ha podido bajar el catálogo: solo salen los tuyos y los que ya has usado."}
    </p>
  );
}

/** Búsqueda completa: texto, músculo (lista o tocando la figura), equipo y movimiento. Con `href` los resultados son enlaces. */
export function ExerciseBrowser({ exercises, onPick, href, start = "" }: { exercises: Exercises; onPick?: (e: ExerciseOption) => void; href?: (id: string) => string; start?: string }) {
  const id = useId();
  const [q, setQ] = useState(start);
  const [muscle, setMuscle] = useState<MuscleUnit | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [pattern, setPattern] = useState<MovementPattern | null>(null);
  const [shown, setShown] = useState(STEP);
  const [figure, setFigure] = useState(false);
  const found = useMemo(() => searchExercises(exercises.all, { q, muscle, equipment, pattern }), [exercises.all, q, muscle, equipment, pattern]);
  const filtered = Boolean(muscle || equipment || pattern);
  const paint = useMemo(() => (muscle ? muscleIds(muscle).map((m) => [m, ROLE_RGB.primary] as const) : []), [muscle]);
  const label = muscle ? `Figura del cuerpo. Elegido: ${MUSCLE_UNIT_LABEL[muscle]}` : "Figura del cuerpo para elegir un músculo";
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setShown(STEP);
  };
  return (
    <div className="grid gap-3" data-testid="exercise-browser">
      <Input aria-label="Buscar en el catálogo" placeholder="Nombre o alias (p. ej. jalón, lat pulldown)" value={q} onChange={(e) => change(setQ)(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <label htmlFor={`${id}-m`} className="col-span-2 grid gap-1 text-xs text-muted-foreground">
          Músculo principal
          <Select id={`${id}-m`} className="text-foreground" value={muscle ?? ""} onChange={(e) => change(setMuscle)((e.target.value || null) as MuscleUnit | null)}>
            <option value="">Todos</option>
            {MUSCLE_UNITS.map((u) => (
              <option key={u} value={u}>
                {MUSCLE_UNIT_LABEL[u]}
              </option>
            ))}
          </Select>
        </label>
        <label htmlFor={`${id}-e`} className="grid min-w-0 gap-1 text-xs text-muted-foreground">
          Equipo
          <Select id={`${id}-e`} className="text-foreground" value={equipment ?? ""} onChange={(e) => change(setEquipment)(e.target.value || null)}>
            <option value="">Todo</option>
            {EQUIPMENT.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </Select>
        </label>
        <label htmlFor={`${id}-p`} className="grid min-w-0 gap-1 text-xs text-muted-foreground">
          Movimiento
          <Select id={`${id}-p`} className="text-foreground" value={pattern ?? ""} onChange={(e) => change(setPattern)((e.target.value || null) as MovementPattern | null)}>
            <option value="">Todos</option>
            {PATTERNS.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <details onToggle={(e) => e.target === e.currentTarget && setFigure(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Elegir el músculo en la figura</summary>
        {figure ? (
          <BodyFigure
            body={exercises.figure}
            paint={paint}
            label={label}
            hint="Toca un músculo para ver sus ejercicios."
            describe={(s) => {
              const u = unitOf(s);
              return u ? `Ejercicios de ${MUSCLE_UNIT_LABEL[u].toLowerCase()}` : "Ahí no hay un músculo que filtrar";
            }}
            onPick={(s) => {
              const u = unitOf(s);
              if (u) change(setMuscle)(u);
            }}
            fallback={<MuscleSilhouette colors={muscle ? { [muscle]: rgbCss(ROLE_RGB.primary) } : {}} label={label} />}
          />
        ) : null}
      </details>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted-foreground" data-testid="exercise-count">
          {found.length ? `${found.length} ${found.length === 1 ? "ejercicio" : "ejercicios"}` : "Ningún ejercicio con eso. Prueba con menos filtros o crea uno propio en la Biblioteca."}
        </p>
        {filtered ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            onClick={() => {
              setMuscle(null);
              setEquipment(null);
              setPattern(null);
              setShown(STEP);
            }}
          >
            Quitar filtros
          </Button>
        ) : null}
      </div>
      <CatalogStatus status={exercises.status} />
      <Results items={found.slice(0, shown)} onPick={onPick} href={href} />
      {found.length > shown ? (
        <Button type="button" variant="outline" className="max-md:h-11" onClick={() => setShown((n) => n + STEP)}>
          Ver más
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Selector de ejercicio: escribir y elegir, o «Filtros» para la búsqueda completa. Sin texto enseña los recientes y los
 * propios. Con `value` el campo es texto libre (RM y plan): lo elegido rellena el nombre y la lista flota sin mover nada.
 */
export function ExercisePicker({ exercises, onPick, value, onValue, id, label = "Buscar ejercicio", placeholder = "Buscar ejercicio (p. ej. sentadilla, pullover…)", required, disabled }: {
  exercises: Exercises;
  onPick?: (e: ExerciseOption) => void;
  value?: string;
  onValue?: (v: string) => void;
  id?: string;
  label?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const free = value !== undefined;
  const box = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState("");
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const q = value ?? own;
  const write = free ? onValue! : setOwn;
  const found = useMemo(() => (open ? searchExercises(exercises.all, { q }).filter((e) => q.trim() || e.recent != null || e.mine).slice(0, QUICK) : []), [open, exercises.all, q]);

  useEffect(() => {
    if (!open || !free) return;
    const out = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("focusin", out);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("focusin", out);
    };
  }, [open, free]);

  function pick(e: ExerciseOption) {
    write(free ? e.name : "");
    setOpen(false);
    setSheet(false);
    onPick?.(e);
  }
  const none = open && q.trim() && !found.length;
  const list =
    open && (found.length || (none && !free) || exercises.status === "failed") ? (
      <div className={cn("grid gap-1 rounded-md border p-1", free && "absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto bg-popover shadow-md")} data-testid="exercise-matches">
        {found.length ? <Results items={found} onPick={pick} /> : none ? <p className="px-2 py-1 text-xs text-muted-foreground">Sin coincidencias. Prueba con «Filtros» o crea el tuyo en la Biblioteca de ejercicios.</p> : null}
        <CatalogStatus status={exercises.status} />
      </div>
    ) : null;
  return (
    <div ref={box} className="relative grid min-w-0 flex-1 gap-2">
      <div className="flex gap-2">
        <Input
          id={id}
          aria-label={id ? undefined : label}
          placeholder={placeholder}
          autoComplete="off"
          value={q}
          required={required}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            write(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            else if (e.key === "Enter" && !free) e.preventDefault(); // no enviar el formulario de la sesión
          }}
        />
        <Button type="button" variant="outline" className="shrink-0 max-md:h-11" disabled={disabled} aria-label={label === "Buscar ejercicio" ? "Filtros" : `Filtros: ${label}`} onClick={() => setSheet(true)}>
          <SlidersHorizontal /> <span className={cn(free && "sr-only")}>Filtros</span>
        </Button>
      </div>
      {list}
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent className="h-[92dvh] sm:h-auto">
          <SheetHeader>
            <SheetTitle>Elegir ejercicio</SheetTitle>
            <SheetDescription className="sr-only">Busca por nombre, músculo, equipo o movimiento.</SheetDescription>
          </SheetHeader>
          {sheet ? <ExerciseBrowser exercises={exercises} onPick={pick} start={free ? "" : own} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
