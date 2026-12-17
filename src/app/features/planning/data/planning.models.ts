import type { Poste } from '../../settings/data/settings.models';

/** Un planning annuel est brouillon, soumis au chef secteur ou validé. Un rejet le remet en brouillon. */
export type PlanStatus = 'BROUILLON' | 'SOUMIS' | 'VALIDE';

/** Une activité prévue : une période, un type d'activité, un lot ou une section, une durée. */
export interface PlanLine {
  readonly id: string;
  /** Premier jour (aaaa-mm-jj), dans l'année du planning. */
  readonly date: string;
  /** Dernier jour, inclus ; le même que `date` pour une activité d'un jour. */
  readonly endDate: string;
  /** Activité du référentiel (Paramètres > Activités) propre au poste. */
  readonly activityId: string;
  /** Lot ou section concerné, en texte libre (« Lot 3 », « Section B »). */
  readonly place: string;
  /** Identifiants du lot et de la section (back réel) ; absents en démonstration et tant que le lieu n'est pas résolu. */
  readonly lotId?: string;
  readonly sectionId?: string;
  /** Nom de la plantation visitée ; renseigné pour les activités de catégorie Visite. */
  readonly plantation?: string;
  /** Identifiant de la plantation visitée (back réel : la visite cite une plantation de SysDE) ; absent en démonstration. */
  readonly plantationId?: string;
  /** Groupe de vulgarisation animé (identifiant du back, ou nom en démonstration) ; l'unité des fréquences « par groupe ». */
  readonly groupId?: string;
  readonly group?: string;
  /**
   * Participants invités, choisis à la planification (toute activité). Le mobile les propose d'emblée dans la
   * liste de présence ; l'agent peut en ajouter d'autres sur place. Absent = personne d'invité.
   */
  readonly invitees?: readonly Invitee[];
}

/** Un participant invité à une activité planifiée (personne de l'opérateur : saigneur, planteur…). */
export interface Invitee {
  readonly id: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly phone?: string;
  readonly village?: string;
}
export type PlanLineInput = Omit<PlanLine, 'id' | 'lotId' | 'sectionId'>;

/** Dernier rejet par le chef secteur ; conservé jusqu'à la nouvelle soumission. */
export interface PlanRejection {
  readonly reason: string;
  /** Date ISO du rejet. */
  readonly date: string;
}

/**
 * État d'une activité soumise seule au chef secteur. Une activité sans entrée est en brouillon.
 * `SOUMIS` et `VALIDE` verrouillent ses dates ; `REJETE` la rend de nouveau modifiable.
 */
export type ActivityStatus = 'SOUMIS' | 'VALIDE' | 'REJETE';

export interface ActivitySubmission {
  readonly activityId: string;
  readonly status: ActivityStatus;
  /** Motif du dernier rejet, conservé jusqu'à la nouvelle soumission. */
  readonly rejection?: PlanRejection;
}

/** Titulaire d'un planning, tel que le back le décrit (`account`) : de quoi l'afficher sans charger la liste des comptes. */
export interface PlanOwner {
  readonly lastName: string;
  readonly firstName: string;
  readonly poste: Poste;
  readonly matricule?: string;
}

/** Planning annuel d'activités d'un compte. */
export interface AnnualPlan {
  readonly id: string;
  readonly userId: string;
  /** Absent en démonstration (le titulaire se retrouve alors dans la liste des comptes). */
  readonly owner?: PlanOwner;
  readonly year: number;
  readonly status: PlanStatus;
  readonly lines: readonly PlanLine[];
  readonly rejection?: PlanRejection;
  /** Activités soumises une par une ; vide si aucune ne l'a été. */
  readonly submissions?: readonly ActivitySubmission[];
  /** Qui a enregistré les dates en dernier : le titulaire ou la secrétaire à sa place. */
  readonly editedBy?: 'SELF' | 'SECRETARY';
  /** Date ISO de ce dernier enregistrement. */
  readonly editedAt?: string;
}

/** Décision du chef secteur sur un planning soumis. */
export type PlanDecision =
  { readonly approve: true } | { readonly approve: false; readonly reason: string };
