/** Onglets du menu Planning. */
export interface PlanningTabDef {
  readonly path: string;
  readonly label: string;
}

export const PLANNING_TAB_DEFS: readonly PlanningTabDef[] = [
  { path: 'elaboration', label: 'Élaboration' },
  { path: 'validation', label: 'Validation' },
  { path: 'realisation', label: 'Réalisation' },
  { path: 'equipe', label: 'Équipe' },
];

/**
 * Élaboration et Réalisation pour les postes qui planifient, avec Validation entre les deux pour le
 * chef secteur ; la secrétaire a Équipe (où elle arrive) puis Réalisation.
 */
export function planningTabsFor(profile: {
  readonly sectorHead: boolean;
  readonly secretary?: boolean;
}): readonly PlanningTabDef[] {
  const paths = profile.secretary
    ? ['equipe', 'realisation']
    : ['elaboration', ...(profile.sectorHead ? ['validation'] : []), 'realisation'];
  return paths.map((path) => PLANNING_TAB_DEFS.find((tab) => tab.path === path)!);
}
