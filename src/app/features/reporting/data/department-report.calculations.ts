import { progressOf, rateOf, isDone, isLate } from './sector-report.calculations';
import type { DepartmentReportData, ReportSector } from './department-report.models';
import type { FieldActivity, Progress } from './sector-report.models';

export interface SectorRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly chiefName: string;
  readonly collaborators: number;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
  readonly rate: number;
  readonly progress: Progress;
  readonly plans: ReportSector['plans'];
}

/** Une ligne par secteur, les plus en retard en premier. */
export function bySector(
  sectors: readonly ReportSector[],
  monthActivities: readonly FieldActivity[],
  today: string,
): SectorRow[] {
  return sectors
    .map((s): SectorRow => {
      const mine = monthActivities.filter((a) => a.userId === s.id);
      const done = mine.filter(isDone).length;
      const rate = rateOf(mine.length, done);
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        chiefName: s.chiefName,
        collaborators: s.collaborators,
        planned: mine.length,
        done,
        late: mine.filter((a) => isLate(a, today)).length,
        toCheck: mine.filter((a) => a.anomaly !== undefined).length,
        rate,
        progress: progressOf(rate),
        plans: s.plans,
      };
    })
    .sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name, 'fr'));
}

export function sumPlans(rows: readonly { readonly plans: ReportSector['plans'] }[]): {
  validated: number;
  submitted: number;
  draft: number;
} {
  return rows.reduce(
    (t, r) => ({
      validated: t.validated + r.plans.validated,
      submitted: t.submitted + r.plans.submitted,
      draft: t.draft + r.plans.draft,
    }),
    { validated: 0, submitted: 0, draft: 0 },
  );
}

export const sectorsOf = (data: DepartmentReportData, filter: string): readonly ReportSector[] =>
  data.sectors.filter((s) => filter === 'ALL' || s.id === filter);
