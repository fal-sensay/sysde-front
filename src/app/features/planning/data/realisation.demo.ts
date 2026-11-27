import { addDays, todayIso } from '@shared/util/dates';

import type { User } from '../../settings/data/settings.models';
import type {
  Criterion,
  Photo,
  RealisationDetail,
  Technician,
  TrackedActivity,
} from './realisation.models';
import { summarizeTracking, type TrackingSummary } from './realisation.rules';

export function demoTechnician(user: User): Technician {
  return {
    accountId: user.id,
    ...(user.matricule ? { matricule: user.matricule } : {}),
    profile: user.poste,
    lastName: user.lastName,
    firstName: user.firstName,
  };
}

const DEMO_ACTIVITY: Readonly<Record<string, readonly [string, string]>> = {
  CS: ['Conférence', 'RENCONTRE'],
  CF: ['Contrôle de saignée', 'VISITE'],
  CO: ['Visite de plantation', 'VISITE'],
  FS: ['Formation initiale', 'FORMATION'],
  MO: ['Perfectionnement', 'FORMATION'],
  ES: ['Intervention spéciale', 'VISITE'],
};

/**
 * Données de démonstration, relatives à aujourd'hui : une activité réalisée, une à vérifier, une en
 * retard et une prévue. Rien après le jour courant n'est réalisé ; les dates hors de l'année sont écartées.
 */
export function demoActivities(
  user: User,
  year: number,
  today = todayIso(new Date()),
): readonly TrackedActivity[] {
  const [activity, category] = DEMO_ACTIVITY[user.poste] ?? ['Visite de plantation', 'VISITE'];
  const make = (
    n: number,
    offset: number,
    rest: Partial<TrackedActivity> & Pick<TrackedActivity, 'state'>,
  ): TrackedActivity => {
    const date = addDays(today, offset);
    const done = rest.state === 'REALISEE';
    return {
      lineId: `demo-${user.id}-${n}`,
      ...(done ? { realisationId: `demo-r-${user.id}-${n}`, doneOn: date } : {}),
      spontaneous: false,
      activityId: `demo-${user.poste}`,
      activity,
      category,
      plannedOn: date,
      plannedEnd: date,
      lotNumber: user.lot ?? 1,
      plantationName: category === 'VISITE' ? `Plantation 0${n}` : undefined,
      hasPosition: done,
      photoCount: 0,
      presentCount: 0,
      ...rest,
    };
  };
  return [
    make(1, -20, { state: 'REALISEE', photoCount: 3, presentCount: 8 }),
    make(2, -12, { state: 'REALISEE', hasPosition: false, anomaly: 'SANS_GEO', photoCount: 1 }),
    make(3, -5, { state: 'EN_RETARD' }),
    make(4, 9, { state: 'A_VENIR' }),
  ].filter((a) => a.plannedOn?.startsWith(String(year)));
}

export function demoSummary(user: User, year: number): TrackingSummary {
  return summarizeTracking(demoActivities(user, year));
}

export const DEMO_CRITERIA: readonly Criterion[] = [{ code: 'PROFONDEUR', label: 'Profondeur' }];

/** La deuxième activité de démonstration est celle sans position. */
export function demoDetail(realisationId: string): RealisationDetail {
  const located = !realisationId.endsWith('-2');
  const day = addDays(todayIso(new Date()), located ? -20 : -12);
  return {
    id: realisationId,
    status: 'TERMINEE',
    startedAt: `${day}T08:10:00Z`,
    endedAt: `${day}T09:25:00Z`,
    receivedAt: `${day}T17:40:00Z`,
    ...(located ? { latitude: 5.345678, longitude: -4.012345, accuracyM: 8 } : {}),
    observations: 'Donnée de démonstration : parcelle entretenue, saignée à surveiller.',
    attendance: located ? [{ participantId: 'p1', day, present: true }] : [],
    evaluations: located ? [{ participantId: 'p1', criterion: 'PROFONDEUR', level: 'BON' }] : [],
    appreciations: located ? [{ participantId: 'p1', verdict: 'CONFORME' }] : [],
    people: located ? [{ id: 'p1', lastName: 'KOFFI', firstName: 'Yao', village: 'Ayamé' }] : [],
  };
}

export function demoPhotos(realisationId: string): readonly Photo[] {
  return Array.from({ length: realisationId.endsWith('-2') ? 1 : 3 }, (_, i) => ({
    id: `${realisationId}-photo-${i + 1}`,
  }));
}

/** Image de remplacement, étiquetée comme telle. */
export function demoPhoto(photoId: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#dff3e6"/><text x="160" y="125" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#0f6b47">Photo de démonstration ${photoId.slice(-1)}</text></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}
