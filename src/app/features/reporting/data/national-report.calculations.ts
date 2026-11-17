import { isDone, isLate, progressOf, rateOf } from './sector-report.calculations';
import type { NationalReportData, ReportOperator } from './national-report.models';
import type { FieldActivity, Progress } from './sector-report.models';

export interface OperatorRow {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly sectors: number;
  readonly collaborators: number;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
  readonly rate: number;
  readonly progress: Progress;
  readonly monthlyReport?: ReportOperator['monthlyReport'];
  readonly plans: ReportOperator['plans'];
}

/** Une ligne par opérateur, les plus en retard en premier. */
export function byOperator(
  operators: readonly ReportOperator[],
  monthActivities: readonly FieldActivity[],
  today: string,
): OperatorRow[] {
  return operators
    .map((o): OperatorRow => {
      const mine = monthActivities.filter((a) => a.userId === o.id);
      const done = mine.filter(isDone).length;
      const rate = rateOf(mine.length, done);
      return {
        id: o.id,
        acronym: o.acronym,
        name: o.name,
        sectors: o.sectors,
        collaborators: o.collaborators,
        planned: mine.length,
        done,
        late: mine.filter((a) => isLate(a, today)).length,
        toCheck: mine.filter((a) => a.anomaly !== undefined).length,
        rate,
        progress: progressOf(rate),
        ...(o.monthlyReport ? { monthlyReport: o.monthlyReport } : {}),
        plans: o.plans,
      };
    })
    .sort((a, b) => a.rate - b.rate || a.acronym.localeCompare(b.acronym, 'fr'));
}

export const operatorsOf = (data: NationalReportData, filter: string): readonly ReportOperator[] =>
  data.operators.filter((o) => filter === 'ALL' || o.id === filter);
