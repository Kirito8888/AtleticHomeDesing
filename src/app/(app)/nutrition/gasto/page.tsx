import { CommutePanel } from "@/components/nutrition/commute-panel";
import { EnergyPanel } from "@/components/nutrition/energy-panel";
import { ExpenditurePanel } from "@/components/nutrition/expenditure-panel";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { energyOverview } from "@/lib/nutrition/energy-service";
import { expenditureFor } from "@/lib/nutrition/expenditure-service";
import { getPrefs } from "@/lib/rules/prefs-service";

export const metadata = { title: "Gasto energético · Atlenza" };

/**
 * v3.2 M (V3-N01) + Bloque NE: gasto estimado con tu comida y tu peso (calibración) y, encima, tu basal, la semana
 * con sus macros y las sesiones. Determinista, sin IA y solo para ti.
 */
export default async function ExpenditurePage() {
  const user = await pageUser();
  const [view, energy, prefs] = await Promise.all([expenditureFor(user.id), energyOverview(user.id), getPrefs(user.id)]);
  return (
    <>
      <PageHeader
        title="Gasto energético"
        description="Tu basal, lo que gastas cada día y cómo repartir los macros. Sin IA y solo para ti: ni la entrenadora ni la IA ven tu peso."
      />
      <div className="grid gap-4">
        <EnergyPanel energy={energy} prefs={{ energyModel: prefs.energyModel, macroMode: prefs.macroMode, macroPct: prefs.macroPct, macroGkg: prefs.macroGkg, macroPlan: prefs.macroPlan, macroFloors: prefs.macroFloors }} />
        <CommutePanel model={prefs.energyModel} />
        <ExpenditurePanel view={view} />
      </div>
    </>
  );
}
