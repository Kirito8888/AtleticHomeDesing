import { Download } from "lucide-react";

import type { BackupFile, BackupList } from "@/lib/admin/backup-files";
import { formatDate, formatDateTime, formatNum } from "@/lib/format";

const size = (b: number) => (b >= 1024 ** 3 ? `${formatNum(b / 1024 ** 3)} GB` : b >= 1024 ** 2 ? `${formatNum(b / 1024 ** 2)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const KIND = { db: "Base de datos", uploads: "Ficheros subidos" } as const;
const when = (f: BackupFile) => `${formatDate(f.stamp.slice(0, 10))}, ${f.stamp.slice(11)}`;

function FileLink({ f }: { f: BackupFile }) {
  return (
    <a
      href={`/api/admin/backups/${encodeURIComponent(f.name)}`}
      download={f.name}
      aria-label={`${KIND[f.kind]} ${size(f.bytes)}, descargar la copia del ${when(f)}${f.monthly ? " (mensual)" : ""}`}
      className="inline-flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 font-medium hover:bg-accent"
    >
      <span className="inline-flex items-center gap-2">
        <Download className="size-4 shrink-0" aria-hidden /> {KIND[f.kind]}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">{size(f.bytes)}</span>
    </a>
  );
}

/** v3.14 · Descargar las copias cifradas para guardarlas fuera del servidor. */
export function BackupsCard({ list }: { list: BackupList }) {
  if (!list.readable)
    return (
      <p data-testid="backups-unreadable" className="text-sm">
        La app no puede leer la carpeta de copias. Activa el servicio de copias y actualiza con <code>./scripts/update.sh</code> (manual § 8).
      </p>
    );
  if (!list.files.length)
    return (
      <p data-testid="backups-empty" className="text-sm">
        No hay copias que descargar. Si el servicio de copias está activo, la primera sale al arrancarlo.
      </p>
    );
  const groups = [...Map.groupBy(list.files, (f) => `${f.stamp}${f.monthly ? "m" : ""}`).values()];
  const [last, ...older] = groups;
  return (
    <div className="grid gap-3 text-sm">
      <p>
        Descarga <strong>los dos ficheros</strong> de la misma fecha y súbelos a tu nube. Si solo existen en este servidor, un fallo del disco se lleva los datos y las copias a la vez.
      </p>
      <section aria-label="Última copia" data-testid="backups-last" className="grid gap-2">
        <h3 className="font-medium">Última: {when(last[0])}</h3>
        <div className="grid gap-2 sm:grid-cols-2">{last.map((f) => <FileLink key={f.name} f={f} />)}</div>
      </section>
      {older.length ? (
        <details data-testid="backups-older" className="rounded-md border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Anteriores ({older.length})</summary>
          <ul className="grid gap-3 pb-3">
            {older.map((g) => (
              <li key={g[0].name} className="grid gap-1">
                <span className="text-xs text-muted-foreground">
                  {when(g[0])}
                  {g[0].monthly ? " · mensual" : ""}
                </span>
                <div className="grid gap-2 sm:grid-cols-2">{g.map((f) => <FileLink key={f.name} f={f} />)}</div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p data-testid="backups-last-download">{list.lastDownloadAt ? `Última descarga desde aquí: ${formatDateTime(list.lastDownloadAt)}.` : "Aún no has descargado ninguna desde aquí."}</p>
      <div className="rounded-md border border-amber-600/60 p-3">
        <p className="font-medium">Una copia sola no basta para recuperarlo todo. Guarda también, en otro sitio y nunca junto a las copias:</p>
        <ul className="mt-1 list-disc pl-5">
          <li>tu clave privada de age: sin ella no se pueden abrir;</li>
          <li>
            el fichero <code>.env.production</code>: sin sus claves, los datos de salud cifrados no se pueden leer.
          </li>
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">Las que subas a mano no se borran solas: borra las viejas cada cierto tiempo, y antes si alguien ha borrado su cuenta.</p>
    </div>
  );
}
