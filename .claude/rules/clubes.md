---
paths:
  - "src/**/clubs/**"
  - "e2e/*eventos*"
---

# Eventos del club y recordatorios

- Eventos del club (v3.2 P): `OrgEvent` + `OrgEventResponse` (sí/no/quizá por `OrgMember`) y `OrgFee.eventId`; migración de la versión `20270901080000_v3_2_features` (luego la amplía E1; no se regenera sin `snapshot.sh --before 20270901080000_v3_2_features`). **Una atleta ve solo su propia respuesta y su cuota** (ni nombres ni recuentos; Puerta 0.5 = no se abre a otras atletas, menores incluidas); el resumen con nombres es solo del staff ACTIVE de ese club y todo lo de otro club da 404 (`requireOrgRole`). Crear/borrar: staff; **el importe solo lo pone la ADMIN**. «Sí» de una atleta a un evento con importe apunta un `OrgFee` PENDING (sin cobro; candado `pg_advisory_xact_lock`); «No/Quizá» lo quita solo si sigue PENDING. Eventos pasados no admiten respuesta (409). Sin chat, sin cobros, sin IA; `exportAccount` incluye solo las respuestas propias. Recordatorios y `.ics` son el Bloque Q.
- Recordatorios de eventos (v3.2 Q): `lib/clubs/event-reminders*`. Aviso **una vez por evento y atleta ACTIVE sin respuesta** (`NotificationLog.key = event-rsvp:…`), por cola pg-boss `event-reminder`; 72 h–2 h antes, **solo 9–21 h de Madrid**, tope 3 por persona y 24 h y 200 por pasada; **tratamiento limitado (art. 18) = nada**, y se revalida al ejecutar; **las `quietHours` se comprueban antes de gastar la clave** (si no, el «una vez» se perdería). Texto solo club/título/fecha/hora: nunca importe, recuentos, nombres ni salud. Resumen al staff solo con recuentos. Los eventos salen en el `.ics` (feed y `…/events/[eventId]/ics`) sin importe y con `AUTHORSHIP_NOTICE`. Sin migración.
