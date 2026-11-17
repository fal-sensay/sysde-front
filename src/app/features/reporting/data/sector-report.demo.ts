import type {
  ActivityCategory,
  Anomaly,
  Collaborator,
  FieldActivity,
  SectorReportData,
} from './sector-report.models';

const YEAR = 2026;

/** Date de référence de la démonstration. */
export const DEMO_REPORT_TODAY = `${YEAR}-10-27`;

export const DEMO_REPORT_COLLABORATORS: readonly Collaborator[] = [
  { id: 'c1', name: 'Kra Estelle', poste: 'CF' },
  { id: 'c2', name: 'Diomandé Issouf', poste: 'CO' },
  { id: 'c3', name: 'Aka Jean', poste: 'FS' },
  { id: 'c4', name: 'Ouédraogo Brice', poste: 'MO' },
  { id: 'c5', name: 'Sanogo Fanta', poste: 'ES' },
  { id: 'c6', name: 'Brou Clarisse', poste: 'CS' },
];

interface Profile {
  /** Activités prévues par mois. */
  readonly perMonth: number;
  /** Taux de réalisation d'octobre et des mois précédents. */
  readonly rateOctober: number;
  readonly rateBefore: number;
  readonly mix: readonly ActivityCategory[];
}

const PROFILES: Readonly<Record<string, Profile>> = {
  c1: { perMonth: 22, rateOctober: 0.95, rateBefore: 0.9, mix: ['visite', 'visite', 'formation'] },
  c2: { perMonth: 20, rateOctober: 0.9, rateBefore: 0.82, mix: ['visite', 'visite', 'rencontre'] },
  c3: {
    perMonth: 24,
    rateOctober: 0.71,
    rateBefore: 0.74,
    mix: ['visite', 'visite', 'visite', 'rencontre'],
  },
  c4: {
    perMonth: 18,
    rateOctober: 0.78,
    rateBefore: 0.76,
    mix: ['visite', 'formation', 'rencontre'],
  },
  c5: {
    perMonth: 16,
    rateOctober: 0.69,
    rateBefore: 0.7,
    mix: ['formation', 'visite', 'rencontre'],
  },
  c6: {
    perMonth: 17,
    rateOctober: 0.88,
    rateBefore: 0.8,
    mix: ['formation', 'rencontre', 'visite'],
  },
};

/** Anomalies de démonstration, par numéro d'activité d'octobre. */
const OCTOBER_ANOMALIES: Readonly<Record<string, Anomaly>> = {
  'c1-0': 'sans-geo',
  'c2-1': 'courte',
  'c3-0': 'sans-geo',
  'c3-2': 'hors-secteur',
  'c4-1': 'doublon',
};

const pad = (n: number): string => String(n).padStart(2, '0');

function generate(): FieldActivity[] {
  const result: FieldActivity[] = [];
  for (const c of DEMO_REPORT_COLLABORATORS) {
    const p = PROFILES[c.id]!;
    for (let month = 1; month <= 10; month++) {
      const rate = month === 10 ? p.rateOctober : p.rateBefore;
      // Charge variable d'un mois à l'autre.
      const count = p.perMonth + ((month * 5) % 5) - 2 + (month % 3);
      const doneCount = Math.round(count * rate);
      const mult = count % 7 === 0 ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const day = 1 + ((i * 7 + month * 3) % 28);
        const plannedOn = `${YEAR}-${pad(month)}-${pad(day)}`;
        // Permutation : les activités non réalisées sont réparties sur tout le mois.
        const planned = (i * mult + month) % count < doneCount && plannedOn <= DEMO_REPORT_TODAY;
        const doneDay = Math.min(day + (i % 3), 28);
        const doneOn = `${YEAR}-${pad(month)}-${pad(doneDay)}`;
        const done = planned && doneOn <= DEMO_REPORT_TODAY;
        const anomaly = month === 10 ? OCTOBER_ANOMALIES[`${c.id}-${i}`] : undefined;
        result.push({
          id: `${c.id}-${month}-${i}`,
          userId: c.id,
          category: p.mix[i % p.mix.length]!,
          plannedOn,
          ...(done ? { doneOn } : {}),
          ...(anomaly ? { anomaly } : {}),
        });
      }
    }
  }
  return result;
}

export const DEMO_SECTOR_REPORT: SectorReportData = {
  today: DEMO_REPORT_TODAY,
  collaborators: DEMO_REPORT_COLLABORATORS,
  activities: generate(),
  sync: {
    lastSync: "aujourd'hui 14:12",
    total: 6,
    upToDate: 5,
    stale: [{ name: 'Sanogo Fanta', days: 4 }],
  },
};
