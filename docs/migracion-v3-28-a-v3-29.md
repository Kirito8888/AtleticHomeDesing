# Migración técnica de v3.28.1 a v3.29.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290801080000_v3_29_features`. Solo añade columnas a `Exercise` (clave del catálogo, equipo, dificultad, alias y músculos detallados), su índice único y un tipo. No cambia ningún dato guardado. Sin variables nuevas y `TERMS_VERSION` sin cambios. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Al arrancar, el `seed` importa el catálogo** (849 ejercicios, unos segundos la primera vez; después, menos de 2). Los ejercicios que ya había conservan id, nombre e historial; 20 de ellos ganan instrucciones, equipo y alias. Los propios no se tocan.

**Espacio:** la imagen web crece unos 13 MB por la figura. Cada móvil baja unos 0,6 MB la primera vez que la ve (2,5 MB más si la amplía) y los guarda.

**Proxy:** nada que cambiar. La figura sale de `/figure/`, pública y con caché larga: no lleva ningún dato de nadie.

**Volver atrás:** v3.28 funciona con las columnas nuevas y las ignora. Los ejercicios del catálogo se quedan: en v3.28 saldrán todos en la lista desplegable, que no tiene buscador. Lo registrado con ellos no se pierde.
