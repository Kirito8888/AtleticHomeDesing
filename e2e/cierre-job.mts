// v3.8 AT6 · ayudante del E2E: lanza UNA pasada del aviso de dolor tras la sesión con una hora simulada (el planificador
// real corre cada 5 min). Uso: tsx --conditions react-server e2e/cierre-job.mts <ISO>
const { runSessionPainFollowUp } = await import("../src/lib/recovery/session-pain-followup");
const { prisma } = await import("../src/lib/prisma");
const n = await runSessionPainFollowUp(new Date(process.argv[2]), (async () => ({ ok: true as const })) as never);
console.log(`enviados=${n}`);
await prisma.$disconnect();
