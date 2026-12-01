import { readFileSync } from "node:fs";

import type { CiqualFiles } from "./ciqual";
import type { UsdaFiles } from "./usda";

const dir = new URL("./__fixtures__/", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, dir), "utf8");

/** Fixtures sintéticos (formato oficial, cifras inventadas). */
export const ciqualFixture = (): CiqualFiles => ({ alim: read("ciqual/alim_2020_fixture.xml"), constants: read("ciqual/const_fixture.xml"), compo: read("ciqual/compo_2020_fixture.xml") });
export const usdaFixture = (): UsdaFiles => ({ food: read("usda/food.csv"), nutrient: read("usda/nutrient.csv"), foodNutrient: read("usda/food_nutrient.csv") });
export const FIXTURE_DIRS = { ciqual: new URL("ciqual/", dir), usda: new URL("usda/", dir) };
