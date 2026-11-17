import { DEMO_REPORT_TODAY } from './sector-report.demo';
import type {
  MonthlyReportStatus,
  NationalReportData,
  ReportOperator,
} from './national-report.models';
import type { ActivityCategory, Anomaly, FieldActivity } from './sector-report.models';

const YEAR = 2026;
const pad = (n: number): string => String(n).padStart(2, '0');

const op = (
  id: string,
  acronym: string,
  name: string,
  sectors: number,
  collaborators: number,
  monthlyReport: MonthlyReportStatus,
  validated: number,
  submitted: number,
  draft: number,
): ReportOperator => ({
  id,
  acronym,
  name,
  sectors,
  collaborators,
  monthlyReport,
  plans: { validated, submitted, draft },
});

const OPERATORS: readonly ReportOperator[] = [
  op('o1', 'SAPH', 'Société africaine de plantations d’hévéas', 6, 41, 'transmis', 34, 5, 2),
  op('o2', 'SOGB', 'Société des caoutchoucs de Grand-Béréby', 5, 33, 'transmis', 29, 3, 1),
  op('o3', 'TRCI', 'Tropical Rubber Côte d’Ivoire', 4, 27, 'en-cours', 22, 4, 1),
  op('o4', 'EXAT', 'Exploitation agricole Téhui', 3, 21, 'en-retard', 14, 4, 3),
  op('o5', 'CCP', 'Compagnie des caoutchoucs du Pakidié', 3, 18, 'transmis', 16, 2, 0),
  op('o6', 'IDH', 'L’Ivoirienne d’hévéa', 2, 14, 'en-cours', 11, 2, 1),
  op('o7', 'CHC', 'Compagnie hévéicole de Cavally', 2, 9, 'en-retard', 5, 2, 2),
];

interface Profile {
  readonly perMonth: number;
  readonly rateOctober: number;
  readonly rateBefore: number;
  readonly anomalies: number;
}

const PROFILES: Readonly<Record<string, Profile>> = {
  o1: { perMonth: 612, rateOctober: 0.88, rateBefore: 0.86, anomalies: 18 },
  o2: { perMonth: 478, rateOctober: 0.95, rateBefore: 0.93, anomalies: 9 },
  o3: { perMonth: 390, rateOctober: 0.78, rateBefore: 0.76, anomalies: 12 },
  o4: { perMonth: 302, rateOctober: 0.65, rateBefore: 0.68, anomalies: 14 },
  o5: { perMonth: 244, rateOctober: 0.93, rateBefore: 0.9, anomalies: 4 },
  o6: { perMonth: 188, rateOctober: 0.75, rateBefore: 0.72, anomalies: 4 },
  o7: { perMonth: 120, rateOctober: 0.68, rateBefore: 0.7, anomalies: 3 },
};
const MIX: readonly ActivityCategory[] = ['visite', 'visite', 'formation', 'rencontre'];
const KINDS: readonly Anomaly[] = ['sans-geo', 'courte', 'hors-secteur', 'doublon'];

function generate(): FieldActivity[] {
  const result: FieldActivity[] = [];
  for (const o of OPERATORS) {
    const p = PROFILES[o.id]!;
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
          id: `${o.id}-${month}-${i}`,
          userId: o.id,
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

export const DEMO_NATIONAL_REPORT: NationalReportData = {
  today: DEMO_REPORT_TODAY,
  operators: OPERATORS,
  activities: generate(),
};
