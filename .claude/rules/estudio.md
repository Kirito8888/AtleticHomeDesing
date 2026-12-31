---
paths:
  - "src/lib/study/**"
  - "src/lib/ai/flashcards.ts"
  - "src/components/study/**"
  - "src/app/**/study/**"
---

# Estudio: tarjetas (v3.24)

- **FSRS (`lib/study/cards/fsrs.ts`, puro):** `FlashcardReview.stability|difficulty` vacíos = aún en SM-2; se convierte en `memoryOf` al repasar. **Nunca se recalculan fechas en bloque.** «Otra vez» = mañana. Días naturales de Madrid. Cada repaso añade una fila a `FlashcardReviewLog`.
- **Notas (`FlashcardNote`):** una frase con huecos o una imagen con zonas; sus tarjetas llevan `noteId` + `ord` y su `front`/`back` ya montado. Se editan por la nota (`updateNote` conserva el progreso por `ord`), nunca sueltas (409).
- **Imágenes (`FlashcardImage`):** siempre por `storeCardImage` (recodifica sin metadatos, cifra, cuenta en la cuota). Al borrar tarjetas, notas o mazos, `dropUnusedImages`. Las lee la dueña o quien tenga compartido un mazo que las usa.
- **Anki (`lib/study/anki/`):** el fichero es ajeno: topes de `ANKI_LIMITS`, solo lectura, solo tablas reales (nunca vistas) y todo a texto plano; nada importado se pinta como HTML. Siempre borrador (`dryRun`) antes de escribir, y no se pisa ni se duplica lo que ya hay. Al tocar `write.ts`, volver a importarlo en un Anki real (`pip install anki`).
- Pantallas que enseñan tarjetas: `cardView` + `CardFace` (repaso, examen simulado y mazo).
- **Escuchar y mapa mental (v3.25):** `lib/study/speech.ts` y `mind-map.ts` (puros) salen del resumen validado, sin IA ni servidor. Frases de ≤ 220 caracteres (una larga se corta en el móvil); «pausa» = cancelar y recordar la frase; voz del aparato antes que una en línea.
