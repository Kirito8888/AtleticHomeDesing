# Migración técnica de v3.16.1 a v3.17.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.17.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.16.x; desde una anterior, lee también las guías intermedias.

**Con migración:** `20280801080000_v3_17_features` (solo añade las columnas `releaseS` y `captureFps` a `ThrowVideo`). Sin variables, dependencias ni cambios de condiciones.

## 1. Actualizar

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

## 2. Probar en el iPhone

1. Ten dos vídeos guardados: uno a 60 fps y otro a cámara lenta de 240 fps (súbelo desde **Archivos**, como en la guía de la v3.16). Graba en los dos algo con un instante claro, como soltar una pelota.
2. En Atlenza: Entreno → **Comparar vídeos de lanzamientos**. Elige los dos.
3. En cada uno, lleva la barra al fotograma de la suelta. Comprueba los fps: 60 en uno y 240 en el otro. Pulsa **Marcar la suelta aquí**.
4. A 0 ms, los dos deben estar soltando. Pulsa **+1** varias veces: el de 240 cambia en cada toque y el de 60, cada cuatro.
5. Elige **0,25×** y **Reproducir**. Mira si van juntos hasta el final. Pausa y comprueba que siguen en el mismo momento.
6. Apunta si aparece «Este móvil no puede reproducir los dos a la vez». Con ese aviso deben seguir alineados, aunque a saltos.
7. Repite a **1×**. Es lo que más exige.
8. Pulsa **Ampliar** en uno, alterna A/B y vuelve con **Ver los dos**.
9. Repite el paso 3 con el vídeo de 240 elegido desde **Fotos** (llega convertido): pon 240 como fps de grabación y comprueba que sigue yendo a la par.
10. Con otra cuenta, `/training/videos` no enseña tus vídeos.

Si algo falla, apunta el modelo, la versión de iOS, los fps de cada vídeo y el texto que sale.

## 3. Volver atrás

La versión anterior funciona con las columnas nuevas; las sueltas marcadas se conservan.
