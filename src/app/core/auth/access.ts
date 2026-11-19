/** Postes qui disposent du menu Planning (la secrétaire l'a en lecture seule). */
export const PLANNING_POSTES: readonly string[] = ['CS', 'CF', 'CO', 'FS', 'MO', 'ES', 'SE'];

/** Postes de terrain : leur dashboard suit leur planning et leurs objectifs annuels. */
export const FIELD_POSTES: readonly string[] = ['CF', 'CO', 'FS', 'MO', 'ES'];

export type DashboardKind = 'field' | 'secretary' | 'standard';

/** Dashboard du collaborateur : terrain (CF, CO, FS, MO, ES), secrétaire (SE) ou standard. */
export function dashboardKind(user: { administrator: boolean; poste?: string }): DashboardKind {
  if (user.administrator || user.poste === undefined) {
    return 'standard';
  }
  if (FIELD_POSTES.includes(user.poste)) {
    return 'field';
  }
  return user.poste === 'SE' ? 'secretary' : 'standard';
}

/** Postes qui ont le menu Tâches (gestion des comptes), avec les administrateurs : chef de département et chef secteur. */
export const TASKS_POSTES: readonly string[] = ['CD', 'CS'];

/**
 * Le menu Tâches est réservé aux administrateurs et aux postes de `TASKS_POSTES`. Liste d'accès, pas liste d'exclusion : un
 * poste inconnu ou absent n'y a jamais accès (rien ne s'ouvre par défaut).
 */
export function canTask(user: { administrator: boolean; poste?: string }): boolean {
  return user.administrator || (user.poste !== undefined && TASKS_POSTES.includes(user.poste));
}

/** Le menu Planning est réservé à certains postes ; les administrateurs n'en font pas partie. */
export function canPlan(user: { administrator: boolean; poste?: string }): boolean {
  return !user.administrator && user.poste !== undefined && PLANNING_POSTES.includes(user.poste);
}
