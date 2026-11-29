import type { Tone } from '@shared/models/tone';
import { formatDate } from '@shared/util/format';

import type { ActivityAnomaly, ActivityState, TrackedActivity } from './realisation.models';

export const STATE_VIEW: Readonly<Record<ActivityState, { label: string; tone: Tone }>> = {
  A_VENIR: { label: 'Prévue', tone: 'neutral' },
  EN_RETARD: { label: 'En retard', tone: 'red' },
  EN_COURS: { label: 'En cours', tone: 'amber' },
  REALISEE: { label: 'Réalisée', tone: 'green' },
};

export const ANOMALY_LABEL: Readonly<Record<ActivityAnomaly, string>> = {
  SANS_GEO: 'Sans position GPS',
  HORS_SECTEUR: 'Hors du secteur',
  DOUBLON: 'Doublon probable',
  COURTE: 'Durée très courte',
};

const NO_ANOMALY = 'Aucune';

/** « Aucune » ne se dit que d'une activité réalisée : avant, il n'y a rien à contrôler. */
export function anomalyView(activity: TrackedActivity): { label: string; tone: Tone } {
  if (activity.anomaly) {
    return { label: ANOMALY_LABEL[activity.anomaly], tone: 'amber' };
  }
  return { label: activity.state === 'REALISEE' ? NO_ANOMALY : '—', tone: 'neutral' };
}

/** Date prévue (période comprise) ; pour une activité spontanée, le jour où elle a été faite. */
export function dateText(activity: TrackedActivity): string {
  const start = activity.plannedOn ?? activity.doneOn;
  if (!start) {
    return '—';
  }
  const end = activity.plannedEnd;
  return end && end !== start ? `${formatDate(start)} – ${formatDate(end)}` : formatDate(start);
}

/** Précision sous la date : spontanée, ou réalisée un autre jour que le premier prévu. */
export function dateNote(activity: TrackedActivity): string {
  if (activity.spontaneous) {
    return 'Spontanée';
  }
  return activity.doneOn && activity.doneOn !== activity.plannedOn
    ? `Faite le ${formatDate(activity.doneOn)}`
    : '';
}

export function placeText(activity: TrackedActivity): string {
  const parts = [
    activity.lotNumber === undefined ? '' : `Lot ${activity.lotNumber}`,
    activity.sectionName ?? '',
    activity.groupName ? `Groupe ${activity.groupName}` : '',
  ].filter(Boolean);
  return parts.join(' · ') || '—';
}

const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;

/** Ce qui est remonté du mobile pour cette activité, en une ligne. */
export function proofText(activity: TrackedActivity): string {
  if (!activity.realisationId) {
    return '—';
  }
  return (
    [
      activity.hasPosition ? 'GPS' : '',
      activity.photoCount ? plural(activity.photoCount, 'photo') : '',
      activity.presentCount ? plural(activity.presentCount, 'présent') : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'Saisie sans GPS ni photo'
  );
}

export interface TrackingSummary {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toCheck: number;
  readonly spontaneous: number;
}

/** Mêmes comptes que le back pour la synthèse d'équipe : les spontanées sont hors des prévues. */
export function summarizeTracking(activities: readonly TrackedActivity[]): TrackingSummary {
  const planned = activities.filter((a) => !a.spontaneous);
  return {
    planned: planned.length,
    done: planned.filter((a) => a.state === 'REALISEE').length,
    late: planned.filter((a) => a.state === 'EN_RETARD').length,
    toCheck: activities.filter((a) => a.anomaly).length,
    spontaneous: activities.length - planned.length,
  };
}

export const ANOMALY_EXPLANATION: Readonly<Record<ActivityAnomaly, string>> = {
  SANS_GEO: "Aucune position n'a été relevée sur place.",
  HORS_SECTEUR: 'La position relevée est en dehors du secteur attendu.',
  DOUBLON: 'La même activité a été saisie plusieurs fois le même jour sur la même plantation.',
  COURTE: 'La durée saisie est anormalement courte.',
};

export const ALL_MONTHS = 'ALL';

export const MONTH_NAMES = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

/** Année en cours : on ouvre sur le mois courant ; autre année : sur toute l'année. */
export function defaultMonth(year: number, today: string): string {
  return today.startsWith(String(year)) ? today.slice(5, 7) : ALL_MONTHS;
}

/** Une activité appartient au mois de son premier jour prévu (de sa réalisation si elle est spontanée). */
export function inMonthOf(activity: TrackedActivity, month: string): boolean {
  return month === ALL_MONTHS || (activity.plannedOn ?? activity.doneOn)?.slice(5, 7) === month;
}

/** Où en est le rapport de visite ; « — » pour une activité qui n'en a pas (ou pas encore). */
export function reportView(activity: TrackedActivity): { label: string; tone: Tone } {
  switch (activity.reportStatus) {
    case 'DISPONIBLE':
      return activity.reportWithoutVisa
        ? { label: 'Reçu sans visa', tone: 'amber' }
        : { label: 'Reçu', tone: 'green' };
    case 'PDF_ATTENDU':
      return { label: 'PDF attendu', tone: 'amber' };
    case 'AUCUN':
      return { label: 'Pas de rapport', tone: 'neutral' };
    default:
      return { label: '—', tone: 'neutral' };
  }
}
