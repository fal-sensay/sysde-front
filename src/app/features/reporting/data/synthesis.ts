import { progressOf, rateOf, previousMonth, pointsBetween } from './sector-report.calculations';
import type { ReportSector } from './department-report.models';
import type { ReportOperator } from './national-report.models';
import type { Progress } from './sector-report.models';

/** Une ligne de synthèse d'un mois, calculée par le back : un secteur (département) ou un opérateur (national). */
export interface SynthesisRow {
  readonly id: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
}

/** Lignes de synthèse par mois (AAAA-MM). */
export type MonthlySynthesis = Readonly<Record<string, readonly SynthesisRow[]>>;

export interface DepartmentReport {
  readonly today: string;
  readonly sectors: readonly ReportSector[];
  readonly months: MonthlySynthesis;
}

export interface NationalReport {
  readonly today: string;
  readonly operators: readonly ReportOperator[];
  readonly months: MonthlySynthesis;
}

export interface Counts {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
  readonly rate: number;
  readonly progress: Progress;
}

const ZERO: SynthesisRow = { id: '', planned: 0, done: 0, late: 0, toCheck: 0 };

export function countsOf(row: Omit<SynthesisRow, 'id'>): Counts {
  const rate = rateOf(row.planned, row.done);
  return { ...row, rate, progress: progressOf(rate) };
}

/** Rattache à chaque entité (secteur, opérateur) ses chiffres du mois ; zéros si le back n'en renvoie pas. */
export function joinRows<T extends { readonly id: string }>(
  entities: readonly T[],
  rows: readonly SynthesisRow[],
): (T & Counts)[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return entities.map((e) => ({ ...e, ...countsOf(byId.get(e.id) ?? ZERO) }));
}

/** Totaux des lignes d'un périmètre. */
export function totalsOf(rows: readonly Omit<SynthesisRow, 'id'>[]): Counts {
  return countsOf(
    rows.reduce(
      (t, r) => ({
        planned: t.planned + r.planned,
        done: t.done + r.done,
        late: t.late + r.late,
        toCheck: t.toCheck + r.toCheck,
      }),
      { planned: 0, done: 0, late: 0, toCheck: 0 },
    ),
  );
}

/** Évolution du taux du périmètre par rapport au mois précédent, en points ; `null` sans mois précédent exploitable. */
export function deltaOf(
  months: MonthlySynthesis,
  month: string,
  ids: ReadonlySet<string>,
  current: Counts,
): { points: number; previous: string } | null {
  const prev = previousMonth(month);
  const rows = prev ? (months[prev] ?? []).filter((r) => ids.has(r.id)) : [];
  const before = totalsOf(rows);
  return prev && before.planned > 0
    ? { points: pointsBetween(current.rate, before.rate), previous: prev }
    : null;
}
