export type FigureBody = "male" | "female";
export type FigureModel = "lite" | "full";
export type Rgb = [number, number, number];

/** Datos de la figura que salen del paquete original (ver `scripts/figure/build-figure.mts`). */
export type RigData = {
  files: Record<string, string>;
  /** [y mínima, y máxima, z del centro] en reposo, en metros. */
  bounds: Record<FigureBody, readonly [number, number, number]>;
  palette: { cells: number; cellPixels: number; rows: number; shadeMin: number };
  layers: Array<{ id: string; color: number[] }>;
  /** [id, celda de la paleta, índice de capa] */
  structures: ReadonlyArray<readonly [string, number, number]>;
  /** Músculos tapados por una fascia: se pinta también la fascia o no se vería nada. */
  surface: Record<string, string[] | undefined>;
  /** [celda, la que tapa, las de debajo, modelos] */
  patches: Record<FigureBody, ReadonlyArray<readonly [number, string, readonly string[], string]>>;
};
