import type {
  ActivityCategory,
  Anomaly,
  Collaborator,
  FieldActivity,
  Progress,
} from './sector-report.models';

/** Seuils de réalisation : à partir de 90 % « à jour », de 75 % « léger retard ». */
export const UP_TO_DATE_RATE = 0.9;
export const SLIGHT_DELAY_RATE = 0.75;

export const monthOf = (iso: string): string => iso.slice(0, 7);

/** Taux de réalisation de 0 à 1 ; 1 quand rien n'était prévu. */
export function rateOf(planned: number, done: number): number {
  return planned === 0 ? 1 : done / planned;
}

export function progressOf(rate: number): Progress {
  if (rate >= UP_TO_DATE_RATE) return 'a-jour';
  if (rate >= SLIGHT_DELAY_RATE) return 'leger-retard';
  return 'en-retard';
}

/** Activités prévues dans le mois (AAAA-MM). */
export function inMonth(activities: readonly FieldActivity[], month: string): FieldActivity[] {
  return activities.filter((a) => monthOf(a.plannedOn) === month);
}

export const isDone = (a: FieldActivity): boolean => a.doneOn !== undefined;

/** En retard : prévue avant la date de référence et toujours non réalisée. */
export const isLate = (a: FieldActivity, today: string): boolean =>
  !isDone(a) && a.plannedOn < today;

export interface Summary {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
  readonly rate: number;
}

export function summarize(activities: readonly FieldActivity[], today: string): Summary {
  const done = activities.filter(isDone).length;
  return {
    planned: activities.length,
    done,
    late: activities.filter((a) => isLate(a, today)).length,
    toCheck: activities.filter((a) => a.anomaly !== undefined).length,
    rate: rateOf(activities.length, done),
  };
}

export interface CollaboratorRow {
  readonly id: string;
  readonly name: string;
  readonly poste: string;
  readonly planned: number;
  readonly done: number;
  readonly rate: number;
  readonly progress: Progress;
  /** Dernière activité réalisée (AAAA-MM-JJ), absente si aucune. */
  readonly lastDoneOn?: string;
}

/** Une ligne par collaborateur, les plus en retard en premier. */
export function byCollaborator(
  collaborators: readonly Collaborator[],
  activities: readonly FieldActivity[],
  allActivities: readonly FieldActivity[],
): CollaboratorRow[] {
  return collaborators
    .map((c): CollaboratorRow => {
      const mine = activities.filter((a) => a.userId === c.id);
      const done = mine.filter(isDone).length;
      const rate = rateOf(mine.length, done);
      const last = allActivities
        .filter((a) => a.userId === c.id && a.doneOn !== undefined)
        .map((a) => a.doneOn!)
        .sort()
        .at(-1);
      return {
        id: c.id,
        name: c.name,
        poste: c.poste,
        planned: mine.length,
        done,
        rate,
        progress: progressOf(rate),
        ...(last ? { lastDoneOn: last } : {}),
      };
    })
    .sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name, 'fr'));
}

export function byCategory(
  activities: readonly FieldActivity[],
): { category: ActivityCategory; planned: number; done: number; rate: number }[] {
  return (['visite', 'formation', 'rencontre'] as const).map((category) => {
    const list = activities.filter((a) => a.category === category);
    const done = list.filter(isDone).length;
    return { category, planned: list.length, done, rate: rateOf(list.length, done) };
  });
}

/** Prévu et réalisé pour chaque mois de la liste (AAAA-MM). */
export function monthlySeries(
  activities: readonly FieldActivity[],
  months: readonly string[],
): { month: string; planned: number; done: number }[] {
  return months.map((month) => {
    const list = inMonth(activities, month);
    return { month, planned: list.length, done: list.filter(isDone).length };
  });
}

/** Mois précédent d'un mois AAAA-MM, ou `undefined` en janvier (les données sont annuelles). */
export function previousMonth(month: string): string | undefined {
  const m = Number(month.slice(5, 7));
  return m <= 1 ? undefined : `${month.slice(0, 5)}${String(m - 1).padStart(2, '0')}`;
}

export function countAnomaly(activities: readonly FieldActivity[], kind: Anomaly): number {
  return activities.filter((a) => a.anomaly === kind).length;
}

/** Variation du taux en points de pourcentage, arrondie. */
export const pointsBetween = (current: number, previous: number): number =>
  Math.round((current - previous) * 100);
