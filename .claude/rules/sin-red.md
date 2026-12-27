---
paths:
  - "src/lib/offline/**"
  - "src/components/offline/**"
  - "src/app/offline/**"
  - "public/sw.js"
  - "e2e/*sinred*"
---

# Entreno y registros sin red

- Entreno sin red (v3.2 J): la bandeja (`lib/offline/outbox.ts`, reglas en `outbox-core.ts`) guarda POST y PATCH con **dueña**: nunca enviar lo de otra cuenta; las series no tienen clave propia (idempotentes por `clientId` de la sesión o por PATCH de sustitución completa); **tomas de comida y agua llevan `clientKey` (uuid creado antes del primer envío, único por usuaria en `Macros`/`HydrationLog`; `sendOrQueue(…, {idempotent:true})`)** y los hábitos se reenvían como estado final (`done`), sin clave. Borradores del formulario de sesión ≤ 24 h; «Salir» borra bandeja y borradores, `/login` por sesión caducada no. `recomputeDailyLoads` va con candado por usuaria (no quitarlo).
