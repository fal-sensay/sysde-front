import type { Tone } from '@shared/models/tone';

import type {
  ActivityCategory,
  FrequencyPeriod,
  FrequencyUnit,
  OperatorType,
  PlanningPoste,
  Poste,
} from './settings.models';

export const OPERATOR_TYPE_LABEL: Readonly<Record<OperatorType, string>> = {
  ORGANISME: 'Organisme (administrateur)',
  TECHNIQUE: 'Opérateur technique',
};

export const POSTE_LABEL: Readonly<Record<Poste, string>> = {
  CD: 'Chef de département',
  CS: 'Chef secteur',
  CF: 'Contrôleur de saignée',
  CO: 'Contrôleur ordinaire',
  FS: 'Formateur',
  MO: 'Moniteur',
  ES: 'Équipe spéciale',
  SE: 'Secrétaire',
  SU: 'Superviseur',
  AD: 'Administrateur',
};

/**
 * Postes d'un compte « utilisateur » selon le type d'organisation : directeur et superviseur
 * pour les organismes (APROMAC, FIRCA). Les opérateurs techniques ont leur propre hiérarchie,
 * gérée dans les onglets Chef département, Chef secteur et Collaborateur.
 */
export const POSTES_BY_OPERATOR_TYPE: Readonly<Record<OperatorType, readonly Poste[]>> = {
  ORGANISME: ['AD', 'SU'],
  TECHNIQUE: ['CD'],
};

export const ACTIVE_TONE: Readonly<Record<'true' | 'false', Tone>> = {
  true: 'green',
  false: 'neutral',
};

/** Postes des collaborateurs d'un opérateur technique, placés sous un chef secteur. */
export const COLLABORATOR_POSTES: readonly Poste[] = ['CF', 'CO', 'FS', 'MO', 'ES', 'SE'];

/** Postes du planning, dans l'ordre d'affichage. */
export const PLANNING_POSTE_LIST: readonly PlanningPoste[] = ['CS', 'CF', 'CO', 'FS', 'MO', 'ES'];

export const ACTIVITY_CATEGORIES: readonly {
  readonly code: ActivityCategory;
  readonly label: string;
}[] = [
  { code: 'FORMATION', label: 'Formation' },
  { code: 'VISITE', label: 'Visite' },
  { code: 'RENCONTRE', label: 'Rencontre' },
];

export const ACTIVITY_CATEGORY_LABEL: Readonly<Record<ActivityCategory, string>> =
  Object.fromEntries(ACTIVITY_CATEGORIES.map((c) => [c.code, c.label])) as Record<
    ActivityCategory,
    string
  >;

/** Période d'une fréquence : libellé du sélecteur et mot employé dans « 1 par mois ». */
export const FREQUENCY_PERIODS: readonly {
  readonly code: FrequencyPeriod;
  readonly label: string;
  readonly word: string;
  /** Nombre de périodes dans une année. */
  readonly perYear: number;
}[] = [
  { code: 'YEAR', label: 'Par an', word: 'an', perYear: 1 },
  { code: 'SEMESTER', label: 'Par semestre', word: 'semestre', perYear: 2 },
  { code: 'QUARTER', label: 'Par trimestre', word: 'trimestre', perYear: 4 },
  { code: 'MONTH', label: 'Par mois', word: 'mois', perYear: 12 },
];

/** Ce sur quoi la fréquence s'applique : chaque plantation, chaque saigneur… */
export const FREQUENCY_UNITS: readonly { readonly code: FrequencyUnit; readonly label: string }[] =
  [
    { code: 'LOT', label: 'Lot' },
    { code: 'PLANTATION', label: 'Plantation' },
    { code: 'SAIGNEUR', label: 'Saigneur' },
    { code: 'MONITEUR', label: 'Moniteur' },
    { code: 'GROUPE', label: 'Groupe' },
  ];
