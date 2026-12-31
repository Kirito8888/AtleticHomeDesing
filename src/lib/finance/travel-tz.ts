// v3.27 · Plan de viaje con cambio de huso. Puro (lo importa el cliente). Es una guía de horarios, no una pauta médica.
// Ritmos orientativos de adaptación (CDC, Yellow Book, «Jet Lag Disorder»): ~1 h al día hacia el este y ~1,5 h hacia el oeste.

export type TravelConfig = {
  fromTz: string;
  toTz: string;
  /** día de llegada (la ida es la del viaje) */
  arriveOn: string;
  /** horas habituales de acostarse y levantarse */
  bed: string;
  wake: string;
  /** minutos que se adelantan o retrasan cada día antes de salir */
  stepMin: number;
  daysBefore: number;
};

export const EAST_MIN_PER_DAY = 60;
export const WEST_MIN_PER_DAY = 90;
const MAX_ROWS_AFTER = 14;

/** Minutos que la zona va por delante de UTC ese día (con horario de verano). */
export function tzOffsetMin(timeZone: string, date: string): number {
  const at = new Date(`${date}T12:00:00Z`);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(at)
      .map((x) => [x.type, Number(x.value)]),
  );
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at.getTime()) / 60000);
}

export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Diferencia por el camino corto: positivo = hacia el este (hay que acostarse antes). */
export function shiftMin(fromTz: string, toTz: string, date: string): number {
  let d = tzOffsetMin(toTz, date) - tzOffsetMin(fromTz, date);
  if (d > 720) d -= 1440;
  if (d <= -720) d += 1440;
  return d;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const toClock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export type TravelRow = { date: string; where: "origen" | "destino"; bed: string; wake: string; remainingMin: number };

export function travelPlan(cfg: TravelConfig, departOn: string, eventOn: string | null) {
  const shift = shiftMin(cfg.fromTz, cfg.toTz, cfg.arriveOn);
  const sign = Math.sign(shift);
  const total = Math.abs(shift);
  const bed = toMin(cfg.bed);
  const wake = toMin(cfg.wake);
  const rows: TravelRow[] = [];
  const before = total ? Math.min(cfg.daysBefore, Math.ceil(total / cfg.stepMin)) : 0;
  let done = 0;
  for (let k = 1; k <= before; k++) {
    done = Math.min(total, k * cfg.stepMin);
    // En casa: hacia el este se adelanta, hacia el oeste se retrasa
    rows.push({ date: addDays(departOn, k - 1 - before), where: "origen", bed: toClock(bed - sign * done), wake: toClock(wake - sign * done), remainingMin: total - done });
  }
  const rate = shift > 0 ? EAST_MIN_PER_DAY : WEST_MIN_PER_DAY;
  let left = total - done;
  let adjustedOn: string | null = null;
  for (let i = 0; total && i < MAX_ROWS_AFTER; i++) {
    const date = addDays(cfg.arriveOn, i);
    // En destino, en hora de allí: al cuerpo aún le faltan `left` minutos (hacia el este pide acostarse más tarde)
    rows.push({ date, where: "destino", bed: toClock(bed + sign * left), wake: toClock(wake + sign * left), remainingMin: left });
    if (!left) {
      adjustedOn = date;
      break;
    }
    left = Math.max(0, left - rate);
  }
  const atEvent = eventOn && eventOn >= cfg.arriveOn && total ? Math.max(0, total - done - rate * Math.round((Date.parse(eventOn) - Date.parse(cfg.arriveOn)) / 86_400_000)) : null;
  return { shiftMin: shift, rows, adjustedOn, atEventMin: atEvent };
}
