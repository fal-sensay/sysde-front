// Suivi des réalisations (back : `SuiviDtos`). Les champs `null` sont absents du JSON.

export type ActivityState = 'A_VENIR' | 'EN_RETARD' | 'EN_COURS' | 'REALISEE';

export type ActivityAnomaly = 'SANS_GEO' | 'HORS_SECTEUR' | 'DOUBLON' | 'COURTE';

/** Rapport d'une visite de plantation réalisée : aucun, données reçues sans le PDF, ou complet. */
export type ReportStatus = 'AUCUN' | 'PDF_ATTENDU' | 'DISPONIBLE';

export interface Technician {
  readonly accountId: string;
  readonly matricule?: string;
  /** Poste du compte : CS, CF, CO, FS, MO ou ES. */
  readonly profile: string;
  readonly lastName: string;
  readonly firstName: string;
}

/** Une activité à constater : prévue au planning, ou spontanée (sans ligne ni date prévue). */
export interface TrackedActivity {
  readonly lineId?: string;
  /** Ouvre le détail et les photos ; absent tant que rien n'est remonté du mobile. */
  readonly realisationId?: string;
  readonly spontaneous: boolean;
  readonly activityId: string;
  readonly activity: string;
  readonly category: string;
  readonly plannedOn?: string;
  readonly plannedEnd?: string;
  readonly lotNumber?: number;
  readonly sectionName?: string;
  readonly groupName?: string;
  readonly plantationName?: string;
  readonly state: ActivityState;
  readonly doneOn?: string;
  readonly anomaly?: ActivityAnomaly;
  readonly hasPosition: boolean;
  readonly photoCount: number;
  readonly presentCount: number;
  /** Présent seulement pour une activité qui a un rapport (visite de plantation réalisée). */
  readonly reportStatus?: ReportStatus;
  /** Un rapport est arrivé sans le visa du contrôleur. */
  readonly reportWithoutVisa?: boolean;
}

export interface AccountTracking {
  readonly account: Technician;
  readonly year: number;
  readonly activities: readonly TrackedActivity[];
}

export interface TechnicianTracking extends Technician {
  /** La ligne de l'utilisateur connecté (chef secteur). */
  readonly self: boolean;
  /** Activités prévues ; `done` et `late` en sont des parties. */
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Réalisées avec une anomalie, spontanées comprises. */
  readonly toCheck: number;
  readonly spontaneous: number;
  /** Numéros des lots où il est affecté (vide s'il l'est à un secteur entier). */
  readonly lots: readonly number[];
}

export interface AttendanceRecord {
  readonly participantId: string;
  /** Jour (aaaa-mm-jj). */
  readonly day: string;
  readonly present: boolean;
}

export interface EvaluationRecord {
  readonly participantId: string;
  readonly criterion: string;
  readonly level: 'BON' | 'MOYEN' | 'MAUVAIS';
}

export interface AppreciationRecord {
  readonly participantId: string;
  readonly verdict: 'CONFORME' | 'NON_CONFORME';
  readonly comment?: string;
}

export interface Person {
  readonly id: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly village?: string;
}

/** Ce que le mobile a envoyé pour une activité (`GET /realisations/{id}`). Les heures sont en UTC. */
export interface RealisationDetail {
  readonly id: string;
  readonly status: 'EN_COURS' | 'TERMINEE';
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly accuracyM?: number;
  readonly observations?: string;
  readonly report?: string;
  readonly receivedAt: string;
  readonly attendance: readonly AttendanceRecord[];
  readonly evaluations: readonly EvaluationRecord[];
  readonly appreciations: readonly AppreciationRecord[];
  readonly people: readonly Person[];
}

/** Dernière version du rapport (`GET /realisations/{id}/rapport`) : ce que la fiche en montre. */
export interface VisitReport {
  readonly number: string;
  readonly version: number;
  /** Clôture sur la tablette. */
  readonly establishedAt: string;
  readonly receivedAt: string;
  readonly hasPdf: boolean;
  readonly controllerSigned: boolean;
  readonly content: {
    readonly planter: { readonly present: boolean; readonly representativeName?: string };
    readonly controller: { readonly name?: string };
    readonly nextVisitOn?: string;
  };
}

export interface Photo {
  readonly id: string;
  readonly takenAt?: string;
}

export interface Criterion {
  readonly code: string;
  readonly label: string;
}
