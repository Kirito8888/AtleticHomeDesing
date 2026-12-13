# Formato del JSON de reglas (`atlenza-rules`, versión 1)

Lo genera **Ajustes → Mis reglas → Exportar** y lo lee **Importar**. Es tu copia personal de las reglas de aviso:
guárdalo en la carpeta `private/` de tu copia del repositorio (`private/*.json` está en `.gitignore`).
**El servidor nunca lee `private/`**: el fichero se sube desde Ajustes. El repositorio es público: no subas nunca tu JSON real.

## Estructura
```json
{ "format": "atlenza-rules", "version": 1, "rules": [ { "key": "…", "kind": "…", "enabled": false, "params": { }, "message": null } ] }
```
- `format` y `version` son obligatorios y exactos. **Otra versión se rechaza entera** con «Versión del fichero no admitida».
- `notice` y `exportedAt` los añade la exportación; al importar se ignoran. **Cualquier otra clave de primer nivel se rechaza.**
- Máximo 100 reglas y 64 000 caracteres.
- Cada regla: `key` (`[A-Za-z0-9][A-Za-z0-9_-]{0,47}`, única en el fichero), `kind` (tipo del catálogo), `enabled` (sí/no),
  `params` (los del tipo, **todos obligatorios y sin claves de más**) y `message` (texto propio ≤ 500, o `null`).
- Una regla con tipo desconocido, parámetro desconocido, valor fuera de rango o clave repetida va a **«inválidas»**: se muestra
  el motivo y se **salta** al aceptar. Las demás sí se importan.

## Importar
Vista previa con *nuevas*, *cambiadas*, *sin cambios* e *inválidas*; no se escribe nada hasta **Aceptar**, y el servidor recalcula
las diferencias al aceptar. **Importar nunca borra** las reglas que no estén en el fichero. Las reglas de un tipo no tienen valor por
defecto: una regla sin activar no avisa.

## Tipos y rangos de `params`
| `kind` | `params` |
|---|---|
| `pain-check` | `field` (`squeezePain`\|`heelPain`), `max` entero 0–10, `repeat` sí/no, `label` opcional (≤ 40) |
| `symptom-check` | `field` (`elbowSymptoms`), `label` opcional |
| `feeling-pain` | `max` entero 0–10 |
| `weight-gain` | `kg` 0–5 |
| `weight-change` | `kg` 0–10 |
| `weight-min` | `kg` 30–250 |
| `fat-change` | `pts` 0–20 |
| `hrv-drop` | `pct` 0–30 |
| `throw-cap`, `sprint-cap`, `jump-cap` | `ratio` 1–3 |
| `throw-cap-session` | `max` entero 1–1000 (solo se evalúa con «qué cuenta» configurado) |
| `throw-cap-week` | `max` entero 1–5000 (semana lunes-domingo, día de Madrid; solo con «qué cuenta») |
| `throw-gap` | `hours` entero 0–168 |
| `km-ramp` | `pct` 1–100, `minKm` 0–100 |
| `monotony` | `max` 1–5 |
| `sleep-debt` | `targetH` 5–12, `maxH` 1–30 |
| `video-check` | `focus` (`elbow`\|`head`), `pct` 0–100 |
| `measure-adjust` | `metric` (`waist`\|`skinfolds`\|`weight`), `when` (`up`\|`down`), `change` 0,1–50, `weeks` entero 1–12, `kcal` entero −150…150 sin 0 (no avisa: propone un borrador de kcal que solo cambia con «Aceptar») |
| `rir-deviation` | `rir` 0,5–5, `sessions` 1–10, `direction` (`harder`\|`easier`\|`both`) |

## Ejemplo (sintético: valores inventados, no son una recomendación)
```json
{
  "format": "atlenza-rules",
  "version": 1,
  "rules": [
    { "key": "zona-a", "kind": "pain-check", "enabled": false, "params": { "field": "squeezePain", "max": 4, "repeat": false, "label": "Zona A" }, "message": "Mensaje de ejemplo" },
    { "key": "separacion", "kind": "throw-gap", "enabled": true, "params": { "hours": 10 }, "message": null }
  ]
}
```
