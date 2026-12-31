# Migración técnica de v3.13.x a v3.14.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.14.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.13.0 o v3.13.1; desde una anterior, lee también las guías intermedias.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor.

**Sin migración de base de datos.** Última: `20280601080000_v3_13_features`. **Dependencias nuevas:** ninguna. **`TERMS_VERSION` sin cambios.**
**Cambia `docker-compose.yml`:** la web monta la carpeta de copias (`BACKUP_DIR`, por defecto `./backups`) en **solo lectura**. **Cambia el servicio de copias:** deja los ficheros cifrados legibles para el usuario de la web (grupo 1001, permisos 640) y escribe cada copia con otro nombre hasta que está completa.

## 1. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

`update.sh` reconstruye también el servicio de copias si está en marcha; al arrancar hace una copia nueva y arregla los permisos de las que ya había.

## 2. Comprobar

- **Administración → Copias de seguridad** enseña la última copia con dos ficheros (base de datos y ficheros subidos).
- Descarga los dos y comprueba en tu ordenador que tu clave los abre:

```bash
age -d -i lifeos-backup.key -o db.dump db-AAAA-MM-DD_HHMM.dump.age
```

- Si dice que no puede leer la carpeta, el servicio de copias no está activo o es el antiguo:

```bash
docker compose --env-file .env.production --profile backup up -d --build backup
```

## 3. Qué guardar fuera del servidor

1. Los dos ficheros de la misma fecha.
2. Tu clave privada de age. Sin ella no se abren.
3. El fichero `.env.production`. Sin sus claves, los datos de salud cifrados no se recuperan aunque la base de datos se restaure.

Los puntos 2 y 3, **nunca en el mismo sitio que las copias**.

## 4. Volver atrás

La versión anterior funciona sin cambios. Los permisos nuevos de las copias no la afectan.
