"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, Camera, ChefHat, Droplets, Dumbbell, Mic, PackagePlus, Plus, ScanBarcode, Scale, Search, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";

import { AddFoodSheet } from "@/components/nutrition/add-food-sheet";
import { FoodDescribe, FoodPhoto } from "@/components/nutrition/food-ai";
import type { MealTemplateSummary } from "@/components/nutrition/meal-shortcuts";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useZoneRefresh } from "@/components/zone-refresh";
import type { RecentFood } from "@/lib/nutrition/recent-foods-rank";
import { sendOrQueue } from "@/lib/offline/outbox";

type Add = { open: boolean; n: number; mode: "search" | "scan"; tab?: "menus" | "recents" | "search" };

/**
 * v3.4 NC2 · Un único «+»: todas las formas de añadir que existen. Ayuno entrará aquí con NC7.
 * Las que son otra página son enlaces; las demás abren su hoja o actúan en el momento.
 */
export function AddMenu({ date, menus, recents }: { date: string; menus: MealTemplateSummary[]; recents: RecentFood[] }) {
  const refresh = useZoneRefresh();
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [describe, setDescribe] = useState(false);
  const [add, setAdd] = useState<Add>({ open: false, n: 0, mode: "search" });
  const item = "min-h-11 justify-start";
  const openAdd = (a: Omit<Add, "open" | "n">) => {
    setOpen(false);
    setAdd((prev) => ({ open: true, n: prev.n + 1, ...a }));
  };
  async function water() {
    try {
      const r = await sendOrQueue("/api/nutrition/water", { date, ml: 250 }, "Agua +250 ml", "POST", { idempotent: true });
      toast.success(r === "queued" ? "Sin conexión: el agua se apuntará al volver la cobertura" : "+250 ml de agua");
      setOpen(false);
      if (r === "sent") refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <>
      <Button size="sm" className="min-h-11 md:min-h-9" aria-label="Añadir" data-testid="add-menu" onClick={() => setOpen(true)}>
        <Plus /> Añadir
      </Button>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) {
            setPhoto(false);
            setDescribe(false);
          }
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Añadir</SheetTitle>
            <SheetDescription>Elige qué quieres anotar.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-2">
            <Button variant="outline" className={item} onClick={() => openAdd({ mode: "search" })}>
              <Search /> Alimento
            </Button>
            <Button variant="outline" className={item} onClick={() => openAdd({ mode: "scan", tab: "search" })}>
              <ScanBarcode /> Escanear código
            </Button>
            <Button variant="outline" className={item} aria-expanded={photo} onClick={() => setPhoto(!photo)}>
              <Camera /> Foto del plato
            </Button>
            {photo ? <FoodPhoto date={date} /> : null}
            <Button variant="outline" className={item} aria-expanded={describe} onClick={() => setDescribe(!describe)}>
              <Mic /> Describir (voz o texto)
            </Button>
            {describe ? <FoodDescribe date={date} /> : null}
            <Button variant="outline" className={item} onClick={() => openAdd({ mode: "search", tab: "menus" })}>
              <UtensilsCrossed /> Menús guardados
            </Button>
            <Button asChild variant="outline" className={item}>
              <Link href="/nutrition/recipes">
                <ChefHat /> Receta
              </Link>
            </Button>
            <Button asChild variant="outline" className={item}>
              <Link href="/nutrition/micros#propios">
                <PackagePlus /> Crear alimento
              </Link>
            </Button>
            <Button variant="outline" className={item} onClick={water}>
              <Droplets /> Agua +250 ml
            </Button>
            <Button asChild variant="outline" className={item}>
              <Link href="/training/new">
                <Dumbbell /> Ejercicio
              </Link>
            </Button>
            <Button asChild variant="outline" className={item}>
              <Link href="/nutrition/composition">
                <Scale /> Medidas y composición
              </Link>
            </Button>
            <Button asChild variant="outline" className={item}>
              <Link href="/nutrition/biometria">
                <Activity /> Biometría propia
              </Link>
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <AddFoodSheet key={add.n} date={date} menus={menus} recents={recents} open={add.open} onOpenChange={(o) => setAdd((a) => ({ ...a, open: o }))} initialMode={add.mode} initialTab={add.tab} />
    </>
  );
}
