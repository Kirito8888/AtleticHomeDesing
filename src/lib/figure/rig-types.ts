export type FigureBody = "male" | "female";
export type FigureModel = "lite" | "full";
/** Movimientos del modelo que usa algún ejercicio (`motions.ts`). */
export type MotionId = "crunch" | "chin_up" | "push_up" | "jumping_jack" | "pike_push_up" | "squat";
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
  motions: Record<
    MotionId,
    {
      files: Record<FigureBody, string>;
      /** [x, y mínima, y máxima, z, radio] de lo que ocupa, en metros. */
      box: Record<FigureBody, readonly number[]>;
      /** Barra de dominadas: [x, y, z, 1 si va en horizontal, radio, largo]. */
      bars?: Record<FigureBody, ReadonlyArray<readonly number[]>>;
    }
  >;
  /** [celda, la que tapa, las de debajo, modelos] */
  patches: Record<FigureBody, ReadonlyArray<readonly [number, string, readonly string[], string]>>;
};
