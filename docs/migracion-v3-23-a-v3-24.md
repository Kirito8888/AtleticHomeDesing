# Migración técnica de v3.23.0 a v3.24.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290301080000_v3_24_features`. Añade las tablas `FlashcardNote`, `FlashcardImage` y `FlashcardReviewLog`, el tipo `FlashcardNoteKind`, cuatro columnas en `Flashcard` (`noteId`, `ord`, `frontImageId`, `backImageId`) y dos en `FlashcardReview` (`stability`, `difficulty`). No cambia ningún dato guardado. Sin variables nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Repasos:** ninguna fecha cambia al actualizar. Cada tarjeta pasa de SM-2 a FSRS la primera vez que se repasa.

**Imágenes de tarjetas:** se guardan cifradas en `UPLOAD_DIR/<usuario>/cards`, dentro de las copias de siempre, y se recifran con la rotación de claves.

**Anki** usa el SQLite y el zstd que trae Node 22.15 o posterior (la imagen oficial ya lo cumple).

**Volver atrás:** v3.23 funciona con las tablas nuevas y conserva las fechas, pero enseña las tarjetas de imagen sin su imagen y vuelve a calcular con SM-2.
