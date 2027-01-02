// Catálogo global de ejercicios (userId = null). Idempotente: se lanza en cada despliegue.
import { config } from "dotenv";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import { importCatalog } from "./catalog/import";

config({ path: [".env.local", ".env"], quiet: true });

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

importCatalog(prisma)
  .then((r) => {
    console.log(`Ejercicios globales: ${r.base + r.created} creados, ${r.updated} actualizados, ${r.unchanged} sin cambios`);
    if (r.skipped.length) console.warn(`Sin añadir, porque ya hay otro global con ese nombre: ${r.skipped.join(", ")}`);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
