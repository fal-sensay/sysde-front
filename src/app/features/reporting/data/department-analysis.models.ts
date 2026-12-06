/** Famille d'activité : la catégorie des activités du planning. */
export type ActivityFamily = 'VISITE' | 'FORMATION' | 'RENCONTRE';

/**
 * Un groupe d'activités prévues d'un secteur pour un mois (`GET /reporting/departement/analyse`) : un lot, un poste, une famille.
 * Restantes = `planned − done − late`. Les activités spontanées n'y figurent pas.
 */
export interface AnalysisCell {
  /** `null` pour une ligne sans lot. */
  readonly lot: number | null;
  readonly profile: string;
  readonly category: ActivityFamily;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
}

export interface DepartmentAnalysis {
  readonly sectorId: string;
  /** Tous les lots du secteur, même sans activité. */
  readonly lots: readonly number[];
  readonly cells: readonly AnalysisCell[];
}
