# Migración técnica de v3.25.0 a v3.26.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290501080000_v3_26_features`. Solo añade: las tablas `OrgAttendance`, `OrgNotice`, `OrgRide` y `OrgRideSeat`, dos tipos y las columnas `OrgEvent.capacity|seriesId` y `OrgEventResponse.yesAt`. No cambia ningún dato guardado. Sin variables ni dependencias nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Condiciones:** `TERMS_VERSION` pasa a `2027-01-02`; cada cuenta las acepta al entrar (la política explica la asistencia, la lista de espera, los avisos y el coche compartido).

**Coche compartido:** solo lo usan las atletas con fecha de nacimiento de 18 años o más (Ajustes → perfil) y el staff del club.

**Volver atrás:** v3.25 funciona con las tablas y columnas nuevas y las ignora (el aforo deja de aplicarse).
