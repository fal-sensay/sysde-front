import { daysBetween } from '@shared/util/dates';

import type { TrackedActivity } from './realisation.models';

export interface ShareOfThree {
  readonly done: number;
  readonly late: number;
  readonly remaining: number;
}

export interface ActivityBreakdown {
  readonly label: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly remaining: number;
  /** Part réalisée, en pour cent entier. */
  readonly donePercent: number;
}

export interface MonthCount {
  /** 1 à 12. */
  readonly month: number;
  readonly planned: number;
  readonly done: number;
}

export interface TrackingDashboard {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Prévues aujourd'hui ou plus tard, pas encore faites (en cours comprises). */
  readonly remaining: number;
  readonly spontaneous: number;
  readonly percent: ShareOfThree;
  /** Activités dont la période couvre le jour. */
  readonly today: readonly TrackedActivity[];
  /** Les plus anciennes d'abord. */
  readonly lateList: readonly TrackedActivity[];
  /** Les plus proches d'abord. */
  readonly remainingList: readonly TrackedActivity[];
  /** Les plus récentes d'abord. */
  readonly doneList: readonly TrackedActivity[];
  readonly byActivity: readonly ActivityBreakdown[];
  readonly months: readonly MonthCount[];
}

const startOf = (a: TrackedActivity): string => a.plannedOn ?? a.doneOn ?? '';

/**
 * Pourcentages entiers dont la somme fait 100 (plus fort reste) : « 84 + 4 + 12 », jamais « 84 + 4 + 11 ».
 * Sans aucune activité, tout est à zéro.
 */
export function percentSplit(done: number, late: number, remaining: number): ShareOfThree {
  const total = done + late + remaining;
  if (total === 0) {
    return { done: 0, late: 0, remaining: 0 };
  }
  const exact = [done, late, remaining].map((n) => (n * 100) / total);
  const floors = exact.map(Math.floor);
  let missing = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (missing <= 0) {
      break;
    }
    floors[index] = (floors[index] ?? 0) + 1;
    missing -= 1;
  }
  return { done: floors[0] ?? 0, late: floors[1] ?? 0, remaining: floors[2] ?? 0 };
}

/** Jours de retard d'une activité non faite : depuis la fin de sa période. */
export function daysLate(activity: TrackedActivity, today: string): number {
  const end = activity.plannedEnd ?? activity.plannedOn;
  return end && end < today ? daysBetween(end, today) - 1 : 0;
}

/** « Aujourd'hui », « Demain », « 4 jours » ; « En cours » si la période a commencé. */
export function dueText(activity: TrackedActivity, today: string): string {
  const start = activity.plannedOn;
  if (!start) {
    return '—';
  }
  if (start < today) {
    return 'En cours';
  }
  const days = daysBetween(today, start) - 1;
  if (days === 0) {
    return 'Aujourd’hui';
  }
  return days === 1 ? 'Demain' : `${days} jours`;
}

/**
 * Tableau de bord d'un technicien à partir de ses activités. Les comptes sont ceux du planning : les
 * spontanées n'entrent pas dans les prévues. Réalisées + en retard + restantes = prévues.
 */
export function buildDashboard(
  activities: readonly TrackedActivity[],
  today: string,
): TrackingDashboard {
  const planned = activities.filter((a) => !a.spontaneous);
  const done = planned.filter((a) => a.state === 'REALISEE');
  const late = planned.filter((a) => a.state === 'EN_RETARD');
  const remaining = planned.filter((a) => a.state === 'A_VENIR' || a.state === 'EN_COURS');

  const labels = [...new Set(planned.map((a) => a.activity))].sort((a, b) =>
    a.localeCompare(b, 'fr'),
  );
  const byActivity = labels.map((label) => {
    const own = planned.filter((a) => a.activity === label);
    const ownDone = own.filter((a) => a.state === 'REALISEE').length;
    return {
      label,
      planned: own.length,
      done: ownDone,
      late: own.filter((a) => a.state === 'EN_RETARD').length,
      remaining: own.filter((a) => a.state === 'A_VENIR' || a.state === 'EN_COURS').length,
      donePercent: own.length ? Math.round((ownDone * 100) / own.length) : 0,
    };
  });

  const months = Array.from({ length: 12 }, (_, i) => {
    const key = String(i + 1).padStart(2, '0');
    const inMonth = planned.filter((a) => startOf(a).slice(5, 7) === key);
    return {
      month: i + 1,
      planned: inMonth.length,
      done: inMonth.filter((a) => a.state === 'REALISEE').length,
    };
  });

  return {
    planned: planned.length,
    done: done.length,
    late: late.length,
    remaining: remaining.length,
    spontaneous: activities.length - planned.length,
    percent: percentSplit(done.length, late.length, remaining.length),
    today: planned.filter((a) => isToday(a, today)),
    lateList: [...late].sort((a, b) => startOf(a).localeCompare(startOf(b))),
    remainingList: [...remaining].sort((a, b) => startOf(a).localeCompare(startOf(b))),
    doneList: [...done].sort((a, b) =>
      (b.doneOn ?? startOf(b)).localeCompare(a.doneOn ?? startOf(a)),
    ),
    byActivity,
    months,
  };
}

/** Indicateur choisi au tableau de bord : filtre les activités affichées par catégorie. */
export type KpiFilter = 'all' | 'today' | 'late' | 'done';

/** Ordre et libellé des catégories d'activité du planning. */
export const CATEGORY_ORDER = ['FORMATION', 'VISITE', 'RENCONTRE'] as const;

/** Une activité du planning (ex. « Visite de plantation ») avec toutes ses séances, visites ou rencontres. */
export interface ActivityGroup {
  readonly label: string;
  readonly category: string;
  /** Toutes les occurrences prévues, dans l'ordre des dates. */
  readonly items: readonly TrackedActivity[];
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly today: number;
  /** Nombre d'occurrences qui passent le filtre en cours. */
  readonly matching: number;
}

export interface CategoryGroup {
  readonly code: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly today: number;
  /** Seulement les activités qui ont au moins une occurrence dans le filtre. */
  readonly activities: readonly ActivityGroup[];
}

/** Une activité est « du jour » quand sa période couvre la date. */
export function isToday(activity: TrackedActivity, today: string): boolean {
  return (
    !!activity.plannedOn &&
    activity.plannedOn <= today &&
    today <= (activity.plannedEnd ?? activity.plannedOn)
  );
}

export function matchesKpi(activity: TrackedActivity, filter: KpiFilter, today: string): boolean {
  switch (filter) {
    case 'today':
      return isToday(activity, today);
    case 'late':
      return activity.state === 'EN_RETARD';
    case 'done':
      return activity.state === 'REALISEE';
    default:
      return true;
  }
}

/**
 * Activités du planning classées par catégorie, puis par activité. Les totaux d'en-tête de catégorie ne dépendent pas
 * du filtre ; la liste des activités, si. Les spontanées n'y figurent pas (elles ne sont pas au planning).
 * Les trois catégories connues sont toujours rendues, même vides, puis les autres éventuelles.
 */
export function groupByCategory(
  activities: readonly TrackedActivity[],
  filter: KpiFilter,
  today: string,
): readonly CategoryGroup[] {
  const planned = activities.filter((a) => !a.spontaneous);
  const codes = [
    ...CATEGORY_ORDER,
    ...[...new Set(planned.map((a) => a.category))].filter(
      (c) => !(CATEGORY_ORDER as readonly string[]).includes(c),
    ),
  ];
  return codes.map((code) => {
    const own = planned.filter((a) => a.category === code);
    const labels = [...new Set(own.map((a) => a.activity))].sort((a, b) =>
      a.localeCompare(b, 'fr'),
    );
    const groups = labels.map((label): ActivityGroup => {
      const items = own
        .filter((a) => a.activity === label)
        .sort((a, b) => startOf(a).localeCompare(startOf(b)));
      return {
        label,
        category: code,
        items,
        planned: items.length,
        done: items.filter((a) => a.state === 'REALISEE').length,
        late: items.filter((a) => a.state === 'EN_RETARD').length,
        today: items.filter((a) => isToday(a, today)).length,
        matching: items.filter((a) => matchesKpi(a, filter, today)).length,
      };
    });
    return {
      code,
      planned: own.length,
      done: own.filter((a) => a.state === 'REALISEE').length,
      late: own.filter((a) => a.state === 'EN_RETARD').length,
      today: own.filter((a) => isToday(a, today)).length,
      activities: groups.filter((g) => g.matching > 0),
    };
  });
}
