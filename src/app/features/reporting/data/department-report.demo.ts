import { DEMO_REPORT_TODAY } from './sector-report.demo';
import type { DepartmentReportData, ReportSector } from './department-report.models';
import type { ActivityCategory, Anomaly, FieldActivity } from './sector-report.models';

const YEAR = 2026;
const pad = (n: number): string => String(n).padStart(2, '0');

const SECTORS: readonly ReportSector[] = [
  {
    id: 's1',
    code: 'S01',
    name: 'Aboisso',
    chiefName: 'Brou Clarisse',
    collaborators: 6,
    plans: { validated: 5, submitted: 1, draft: 0 },
  },
  {
    id: 's2',
    code: 'S02',
    name: 'Adzopé',
    chiefName: 'Yao Konan',
    collaborators: 8,
    plans: { validated: 7, submitted: 1, draft: 0 },
  },
  {
    id: 's3',
    code: 'S03',
    name: 'Divo',
    chiefName: 'Tano Mariam',
    collaborators: 7,
    plans: { validated: 5, submitted: 1, draft: 1 },
  },
  {
    id: 's4',
    code: 'S04',
    name: 'Dabou',
    chiefName: 'Kouamé Paul',
    collaborators: 5,
    plans: { validated: 3, submitted: 1, draft: 1 },
  },
];

interface Profile {
  readonly perMonth: number;
  readonly rateOctober: number;
  readonly rateBefore: number;
  readonly anomalies: number;
}

const PROFILES: Readonly<Record<string, Profile>> = {
  s1: { perMonth: 111, rateOctober: 0.81, rateBefore: 0.78, anomalies: 5 },
  s2: { perMonth: 152, rateOctober: 0.91, rateBefore: 0.88, anomalies: 3 },
  s3: { perMonth: 128, rateOctober: 0.7, rateBefore: 0.68, anomalies: 7 },
  s4: { perMonth: 96, rateOctober: 0.77, rateBefore: 0.75, anomalies: 2 },
};
const MIX: readonly ActivityCategory[] = ['visite', 'visite', 'formation', 'rencontre'];
const KINDS: readonly Anomaly[] = ['sans-geo', 'courte', 'hors-secteur', 'doublon'];

function generate(): FieldActivity[] {
  const result: FieldActivity[] = [];
  for (const s of SECTORS) {
    const p = PROFILES[s.id]!;
    for (let month = 1; month <= 10; month++) {
      const count = p.perMonth + (month % 4) - 2;
      const doneCount = Math.round(count * (month === 10 ? p.rateOctober : p.rateBefore));
      const mult = count % 7 === 0 ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const day = 1 + ((i * 7 + month * 3) % 28);
        const plannedOn = `${YEAR}-${pad(month)}-${pad(day)}`;
        const doneOn = `${YEAR}-${pad(month)}-${pad(Math.min(day + (i % 3), 28))}`;
        const done = (i * mult + month) % count < doneCount && doneOn <= DEMO_REPORT_TODAY;
        const anomaly = month === 10 && i < p.anomalies ? KINDS[i % KINDS.length] : undefined;
        result.push({
          id: `${s.id}-${month}-${i}`,
          userId: s.id,
          category: MIX[i % MIX.length]!,
          plannedOn,
          ...(done ? { doneOn } : {}),
          ...(anomaly ? { anomaly } : {}),
        });
      }
    }
  }
  return result;
}

export const DEMO_DEPARTMENT_REPORT: DepartmentReportData = {
  today: DEMO_REPORT_TODAY,
  sectors: SECTORS,
  activities: generate(),
};
