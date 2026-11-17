import type { Tone } from '@shared/models/tone';

export type ActivityCategory = 'visite' | 'formation' | 'rencontre';

export const CATEGORY_LABEL: Readonly<Record<ActivityCategory, string>> = {
  visite: 'Visites',
  formation: 'Formations',
  rencontre: 'Rencontres',
};

/** Anomalie détectée sur une activité remontée par le mobile. */
export type Anomaly = 'sans-geo' | 'courte' | 'hors-secteur' | 'doublon';

export const ANOMALY_LABEL: Readonly<Record<Anomaly, string>> = {
  'sans-geo': 'Visite sans géolocalisation',
  courte: 'Durée anormalement courte',
  'hors-secteur': 'Réalisée hors du secteur',
  doublon: 'Doublon probable',
};

/** Activité planifiée d'un collaborateur, avec sa réalisation remontée par le mobile. */
export interface FieldActivity {
  readonly id: string;
  readonly userId: string;
  readonly category: ActivityCategory;
  /** Date prévue au planning (AAAA-MM-JJ). */
  readonly plannedOn: string;
  /** Date de réalisation remontée par le mobile ; absente tant que non réalisée. */
  readonly doneOn?: string;
  readonly anomaly?: Anomaly;
}

export interface Collaborator {
  readonly id: string;
  readonly name: string;
  readonly poste: string;
}

export interface DeviceSync {
  /** Texte libre de la dernière synchronisation, ex. « aujourd'hui 14:12 ». */
  readonly lastSync: string;
  readonly total: number;
  readonly upToDate: number;
  readonly stale: readonly { readonly name: string; readonly days: number }[];
}

export interface SectorReportData {
  /** Date de référence (AAAA-MM-JJ) : une activité non réalisée avant cette date est en retard. */
  readonly today: string;
  readonly collaborators: readonly Collaborator[];
  readonly activities: readonly FieldActivity[];
  readonly sync: DeviceSync;
}

export type Progress = 'a-jour' | 'leger-retard' | 'en-retard';

export const PROGRESS_LABEL: Readonly<Record<Progress, string>> = {
  'a-jour': 'À jour',
  'leger-retard': 'Léger retard',
  'en-retard': 'En retard',
};

export const PROGRESS_TONE: Readonly<Record<Progress, Tone>> = {
  'a-jour': 'green',
  'leger-retard': 'amber',
  'en-retard': 'red',
};
