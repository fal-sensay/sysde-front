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
    today: planned.filter(
      (a) => !!a.plannedOn && a.plannedOn <= today && today <= (a.plannedEnd ?? a.plannedOn),
    ),
    lateList: [...late].sort((a, b) => startOf(a).localeCompare(startOf(b))),
    remainingList: [...remaining].sort((a, b) => startOf(a).localeCompare(startOf(b))),
    doneList: [...done].sort((a, b) =>
      (b.doneOn ?? startOf(b)).localeCompare(a.doneOn ?? startOf(a)),
    ),
    byActivity,
    months,
  };
}
