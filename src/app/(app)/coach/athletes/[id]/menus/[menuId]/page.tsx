import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AllergyBanner } from "@/components/nutrition/allergy-banner";
import { MenuEditor } from "@/components/nutrition/menu-editor";
import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";
import { proAllergies } from "@/lib/nutrition/allergy-pro";
import { draftWarnings } from "@/lib/nutrition/allergy-service";
import { getMenuForAuthor, menuClientName, menuEditorRecipes, resolveMenuClient } from "@/lib/nutrition/menu-service";

export const metadata = { title: "Menú · Atlenza" };

/** v3.6 NC13 · Editor de un menú (o `nuevo`): días × comidas con recetas y alimentos. El de otra profesional → 404. */
export default async function MenuEditorPage({ params }: { params: Promise<{ id: string; menuId: string }> }) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const { id, menuId } = await params;
  let data;
  try {
    const [name, recipes] = await Promise.all([menuClientName(user, id), menuEditorRecipes(user)]);
    const menu = menuId === "nuevo" ? null : await getMenuForAuthor(user, menuId);
    if (menu && menu.clientId !== id) notFound();
    const managed = (await resolveMenuClient(user, id, "read")).managed;
    // v3.6 NC14 · alergias que la clienta comparte (nunca de una ficha: sin salud); sin consentimiento, nada
    const allergies = managed ? ({ shared: false } as const) : await proAllergies(user, id);
    const tags = allergies.shared ? allergies.items.map((i) => i.tag) : [];
    const warnings = menu?.draft && tags.length ? await draftWarnings(user.id, tags, menu.draft) : {};
    data = { name, recipes, menu, managed, allergies, warnings };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    if (e instanceof ApiError && e.status === 403) redirect(`/coach/athletes/${id}/menus`);
    throw e;
  }
  const { name, recipes, menu, managed, allergies, warnings } = data;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/coach/athletes/${id}/menus`} className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← Menús de {name}
        </Link>
      </p>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{menu ? menu.name : "Nuevo menú"}</h1>
      <div className="max-w-2xl">
        {!managed ? <AllergyBanner allergies={allergies} /> : null}
        <MenuEditor warnings={warnings} clientId={id} menuId={menu?.id ?? null} initial={menu?.draft} names={menu?.names} status={menu?.status ?? "DRAFT"} managed={managed} recipes={recipes} />
      </div>
    </>
  );
}
