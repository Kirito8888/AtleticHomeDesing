import { CommutePanel } from "@/components/nutrition/commute-panel";
import { EnergyPanel } from "@/components/nutrition/energy-panel";
import { ExpenditurePanel } from "@/components/nutrition/expenditure-panel";
import { AppleEnergyPanel } from "@/components/health/apple-energy-panel";
import { MeasureAdjustCard } from "@/components/nutrition/measure-adjust-card";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { appleEnergyForDays } from "@/lib/nutrition/energy-apple";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { weekdayOf } from "@/lib/nutrition/macro-rules";
import { energyOverview } from "@/lib/nutrition/energy-service";
import { expenditureFor } from "@/lib/nutrition/expenditure-service";
import { measureAdjustView } from "@/lib/nutrition/measure-adjust-service";
import { getPrefs } from "@/lib/rules/prefs-service";

export const metadata = { title: "Gasto energético · Atlenza" };

/**
 * v3.2 M (V3-N01) + Bloque NE: gasto estimado con tu comida y tu peso (calibración) y, encima, tu basal, la semana
 * con sus macros y las sesiones. Determinista, sin IA y solo para ti.
 */
export default async function ExpenditurePage() {
  const user = await pageUser();
  const [view, energy, prefs, adjust] = await Promise.all([expenditureFor(user.id), energyOverview(user.id), getPrefs(user.id), measureAdjustView(user.id)]);
  // El contraste no depende de que el modelo esté listo: semana de lunes a domingo aunque falte el basal
  const todayIso = toIsoDay(today());
  const monday = energy.week?.from ?? toIsoDay(addDays(today(), -(weekdayOf(todayIso) - 1)));
  const appleDays = await appleEnergyForDays(user.id, Array.from({ length: 7 }, (_, i) => toIsoDay(addDays(dateOnly(monday), i))));
  return (
    <>
      <PageHeader
        title="Gasto energético"
        description="Tu basal, lo que gastas cada día y cómo repartir los macros. Sin IA y solo para ti: ni la entrenadora ni la IA ven tu peso."
      />
      <div className="grid gap-4">
        <EnergyPanel energy={energy} prefs={{ energyModel: prefs.energyModel, macroMode: prefs.macroMode, macroPct: prefs.macroPct, macroGkg: prefs.macroGkg, macroPlan: prefs.macroPlan, macroFloors: prefs.macroFloors }} />
        <CommutePanel model={prefs.energyModel} />
        <AppleEnergyPanel days={appleDays} />
        <ExpenditurePanel view={view} />
        <MeasureAdjustCard view={adjust} />
      </div>
    </>
  );
}
