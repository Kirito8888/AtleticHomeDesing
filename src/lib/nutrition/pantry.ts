/**
 * v3.25 · Despensa: cruce por nombre entre lo que hace falta comprar y lo que hay en casa. Puro (sin zod: lo importa un
 * componente de cliente). `grams` null = cantidad sin apuntar: **no descuenta**, solo avisa (nunca se quita algo de la
 * compra sin saber que hay suficiente).
 */
export type PantryStock = { name: string; grams: number | null };

/** Clave de cruce: sin mayúsculas, acentos ni espacios repetidos. */
export function pantryKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Gramos de una cantidad de la lista («250 g», «1,5 kg»); cualquier otra cosa («2 bricks», marca…) = null. */
export function gramsOfQty(qty: string | null | undefined): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gramos)\s*$/i.exec(qty ?? "");
  if (!m) return null;
  const n = Number(m[1].replace(",", ".")) * (m[2].toLowerCase() === "kg" ? 1000 : 1);
  return n > 0 ? Math.round(n) : null;
}

/** Resta la despensa a lo que hace falta: `toBuy` con lo que queda por comprar y `covered` con lo que ya hay de sobra. */
export function discountPantry(needs: Array<{ name: string; qty: string | null }>, pantry: PantryStock[]) {
  const stock = new Map(pantry.map((p) => [pantryKey(p.name), p.grams]));
  const toBuy: Array<{ name: string; qty: string | null }> = [];
  const covered: string[] = [];
  let reduced = 0;
  for (const n of needs) {
    const have = stock.get(pantryKey(n.name));
    const need = gramsOfQty(n.qty);
    if (have == null || need == null) toBuy.push(n);
    else if (have >= need) covered.push(n.name);
    else {
      reduced++;
      toBuy.push({ name: n.name, qty: `${Math.round(need - have)} g` });
    }
  }
  return { toBuy, covered, reduced };
}

export type ShoppingAdded = { added: number; covered: string[]; reduced: number };

/** Lo que se dice al crear la lista: cuánto se añade y qué ha quitado la despensa (con nombres, para poder revisarlo). */
export function shoppingSummary(r: ShoppingAdded, what = "añadidos"): string {
  const parts = [`${r.added} ingredientes ${what}`];
  if (r.reduced) parts.push(`${r.reduced} con menos cantidad por la despensa`);
  if (r.covered.length) parts.push(`ya en casa: ${r.covered.slice(0, 6).join(", ")}${r.covered.length > 6 ? "…" : ""}`);
  return parts.join(" · ");
}
