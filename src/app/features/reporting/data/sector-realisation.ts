import { daysLate, isToday } from '../../planning/data/realisation.dashboard';
import type { TechnicianTracking, TrackedActivity } from '../../planning/data/realisation.models';

/** Un collaborateur du secteur et ses activités de l'année, tels que le back les suit (`/realisations/suivi`). */
export interface Follow {
  readonly tech: TechnicianTracking;
  readonly activities: readonly TrackedActivity[];
}

export interface Counts {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly remaining: number;
  /** Activités dont la période couvre le jour. */
  readonly today: number;
}

export type CollaboratorStatus = 'A_JOUR' | 'EN_RETARD';

export interface CollaboratorRow {
  readonly id: string;
  readonly name: string;
  readonly matricule: string;
  readonly poste: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Part réalisée, entre 0 et 1. */
  readonly rate: number;
  readonly status: CollaboratorStatus;
}

export const STATUS_LABEL: Readonly<Record<CollaboratorStatus, string>> = {
  A_JOUR: 'À jour',
  EN_RETARD: 'En retard',
};

/** Catégories affichées en cartes, dans l'ordre de la maquette. */
export const CATEGORIES = ['FORMATION', 'VISITE', 'RENCONTRE'] as const;

/** Les activités du planning : les spontanées n'y sont pas. */
const scheduled = (activities: readonly TrackedActivity[]): readonly TrackedActivity[] =>
  activities.filter((a) => !a.spontaneous);

export function countsOf(activities: readonly TrackedActivity[], today: string): Counts {
  const own = scheduled(activities);
  const done = own.filter((a) => a.state === 'REALISEE').length;
  const late = own.filter((a) => a.state === 'EN_RETARD').length;
  return {
    planned: own.length,
    done,
    late,
    remaining: own.length - done - late,
    today: own.filter((a) => isToday(a, today)).length,
  };
}

/** Somme des chiffres de plusieurs collaborateurs. */
export function overview(follows: readonly Follow[], today: string): Counts {
  return countsOf(
    follows.flatMap((f) => f.activities),
    today,
  );
}

export interface CategoryCounts extends Counts {
  readonly code: string;
}

export function byCategory(follows: readonly Follow[], today: string): readonly CategoryCounts[] {
  const all = follows.flatMap((f) => f.activities);
  return CATEGORIES.map((code) => ({
    code,
    ...countsOf(
      all.filter((a) => a.category === code),
      today,
    ),
  }));
}

export function rowOf(
  follow: Follow,
  today: string,
  posteLabel: (code: string) => string,
): CollaboratorRow {
  const c = countsOf(follow.activities, today);
  return {
    id: follow.tech.accountId,
    name: `${follow.tech.lastName} ${follow.tech.firstName}`.trim(),
    matricule: follow.tech.matricule ?? '',
    poste: posteLabel(follow.tech.profile),
    planned: c.planned,
    done: c.done,
    late: c.late,
    rate: c.planned ? c.done / c.planned : 1,
    // « En retard » dès qu'une activité prévue n'est pas faite à temps.
    status: c.late > 0 ? 'EN_RETARD' : 'A_JOUR',
  };
}

/** Les plus en retard (taux le plus bas) d'abord. */
export const byLateness = (a: CollaboratorRow, b: CollaboratorRow): number =>
  a.rate - b.rate || a.name.localeCompare(b.name, 'fr');

/** Nom court d'un onglet du tiroir : « Visite de plantation » devient « Visite », etc. */
const SHORT_LABELS: readonly (readonly [RegExp, string])[] = [
  [/post[- ]?perfectionnement/i, 'Suivi PIS'],
  [/perfectionnement in situ/i, 'PIS'],
  [/groupe de vulgarisation/i, 'GV'],
  [/visite de plantation/i, 'Visite'],
  [/visite de conformit/i, 'Conformité'],
  [/intervention/i, 'Intervention'],
  [/voyage/i, 'Voyage'],
  [/conf[ée]rence/i, 'Conférence'],
  [/formation initiale/i, 'Formation'],
  [/recyclage/i, 'Recyclage'],
];

export function shortLabel(activity: string): string {
  return SHORT_LABELS.find(([pattern]) => pattern.test(activity))?.[1] ?? activity;
}

export interface ActivityTab {
  readonly label: string;
  readonly short: string;
  readonly done: readonly TrackedActivity[];
  readonly late: readonly TrackedActivity[];
}

/** Un onglet par activité du planning ; dans chacun, les réalisées (récentes d'abord) et les en retard (anciennes d'abord). */
export function tabsOf(activities: readonly TrackedActivity[]): readonly ActivityTab[] {
  const own = scheduled(activities);
  const labels = [...new Set(own.map((a) => a.activity))];
  const rank = (a: TrackedActivity): string => a.plannedOn ?? a.doneOn ?? '';
  return labels.map((label) => {
    const items = own.filter((a) => a.activity === label);
    return {
      label,
      short: shortLabel(label),
      done: items
        .filter((a) => a.state === 'REALISEE')
        .sort((a, b) => (b.doneOn ?? rank(b)).localeCompare(a.doneOn ?? rank(a))),
      late: items
        .filter((a) => a.state === 'EN_RETARD')
        .sort((a, b) => rank(a).localeCompare(rank(b))),
    };
  });
}

/** « 11 j de retard » ; vide si l'activité n'est pas en retard. */
export function lateText(activity: TrackedActivity, today: string): string {
  const days = daysLate(activity, today);
  return days > 0 ? `${days} j de retard` : '';
}
