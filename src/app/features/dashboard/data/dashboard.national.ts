import type { MonthCount, ShareOfThree } from '../../planning/data/realisation.dashboard';
import { percentSplit } from '../../planning/data/realisation.dashboard';
import { rateOf, toneOf } from '../../reporting/data/department-analysis';
import type { NationalReport } from '../../reporting/data/synthesis';
import type { SectorProgramRow } from './dashboard.sector';

/** Le programme de l'année de tous les opérateurs (ou d'un seul), lu dans la synthèse nationale du Reporting. */
export interface NationalView {
  /** Prévues et réalisées de janvier à décembre (zéro pour les mois à venir). */
  readonly months: readonly MonthCount[];
  /** Activités en retard de chaque mois (janvier à décembre). */
  readonly late: readonly number[];
  /** Programme de l'année à ce jour : prévues, et part réalisées / en retard / restantes (somme 100). */
  readonly progress: { readonly planned: number; readonly percent: ShareOfThree };
  /** Un opérateur par ligne, les plus en retard d'abord. */
  readonly operators: readonly SectorProgramRow[];
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * Vue de l'administrateur : activités par mois, avancement du programme et taux par opérateur. `operatorId` limite
 * les chiffres à un opérateur ; sans lui, tous.
 */
export function nationalView(report: NationalReport, operatorId: string | null): NationalView {
  const year = report.today.slice(0, 4);
  const keep = (id: string): boolean => operatorId === null || id === operatorId;
  const monthRows = (m: number) =>
    (report.months[`${year}-${pad(m)}`] ?? []).filter((r) => keep(r.id));

  const months: MonthCount[] = [];
  const late: number[] = [];
  for (let m = 1; m <= 12; m++) {
    const rows = monthRows(m);
    months.push({
      month: m,
      planned: rows.reduce((sum, r) => sum + r.planned, 0),
      done: rows.reduce((sum, r) => sum + r.done, 0),
    });
    late.push(rows.reduce((sum, r) => sum + r.late, 0));
  }

  const planned = months.reduce((sum, m) => sum + m.planned, 0);
  const done = months.reduce((sum, m) => sum + m.done, 0);
  const lateTotal = late.reduce((sum, n) => sum + n, 0);
  const remaining = Math.max(0, planned - done - lateTotal);

  const operators = report.operators
    .filter((o) => keep(o.id))
    .map((o): SectorProgramRow => {
      let p = 0;
      let d = 0;
      let l = 0;
      for (let m = 1; m <= 12; m++) {
        const row = (report.months[`${year}-${pad(m)}`] ?? []).find((r) => r.id === o.id);
        p += row?.planned ?? 0;
        d += row?.done ?? 0;
        l += row?.late ?? 0;
      }
      const rate = rateOf({ planned: p, done: d });
      return { id: o.id, name: o.acronym, planned: p, done: d, late: l, rate, tone: toneOf(rate) };
    })
    .sort(
      (a, b) =>
        (a.rate ?? Infinity) - (b.rate ?? Infinity) ||
        b.late - a.late ||
        a.name.localeCompare(b.name, 'fr'),
    );

  return {
    months,
    late,
    progress: { planned, percent: percentSplit(done, lateTotal, remaining) },
    operators,
  };
}
