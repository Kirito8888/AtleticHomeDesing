"use client";

import { useEffect, useMemo, useState } from "react";

import type { FigureBody } from "@/lib/figure/rig-types";
import { type ExerciseOption, mergeCatalog, type PickerContext } from "@/lib/training/exercise-search";

const URL_ = "/api/training/exercises/catalog";
/** Caché propia (public/sw.js no la borra al actualizarse): solo el catálogo común, sin nada de la cuenta. */
const CACHE = "atlenza-exercises";

type Catalog = { version: string; items: ExerciseOption[] };
let memory: Promise<Catalog> | null = null;
let memoryVersion = "";

async function stored(): Promise<Catalog | null> {
  try {
    const hit = await (await caches.open(CACHE)).match(URL_);
    return hit ? ((await hit.json()) as Catalog) : null;
  } catch {
    return null; // sin Cache Storage (modo privado)
  }
}

async function load(version: string): Promise<Catalog> {
  const old = await stored();
  if (old?.version === version) return old;
  try {
    const res = await fetch(URL_, { credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    const copy = res.clone();
    const fresh = (await res.json()) as Catalog;
    await caches.open(CACHE).then((c) => c.put(URL_, copy)).catch(() => undefined);
    return fresh;
  } catch (e) {
    if (old) return old; // sin red: la versión anterior vale, las claves no cambian
    throw e;
  }
}

function catalog(version: string): Promise<Catalog> {
  if (!memory || memoryVersion !== version) {
    memoryVersion = version;
    const p = load(version);
    memory = p;
    p.catch(() => {
      if (memory === p) memory = null; // se reintenta al volver a abrir un selector
    });
  }
  return memory;
}

export type Exercises = { all: ExerciseOption[]; status: "loading" | "ready" | "failed"; figure: FigureBody };

/** Los de la página al momento y el resto en cuanto llega el catálogo (una vez por versión; después, también sin red). */
export function useExercises({ known, version, figure }: PickerContext): Exercises {
  const [items, setItems] = useState<ExerciseOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    catalog(version).then(
      (c) => live && (setItems(c.items), setFailed(false)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [version, attempt]);
  useEffect(() => {
    if (!failed) return;
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);
  const all = useMemo(() => (items ? mergeCatalog(known, items) : known), [known, items]);
  return { all, status: items ? "ready" : failed ? "failed" : "loading", figure };
}
