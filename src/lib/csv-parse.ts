// AT13: sin zod, para que los componentes de cliente que lo usan no metan zod en el JS de la página.

/** CSV según RFC 4180 (comillas, comillas dobladas, saltos de línea dentro de comillas, CRLF, BOM). */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** El separador más frecuente en las primeras líneas. */
export function detectDelimiter(text: string): ";" | "," | "\t" {
  const sample = text.split(/\r?\n/).slice(0, 10).join("\n");
  const counts = ([";", ",", "\t"] as const).map((d) => [d, sample.split(d).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}
