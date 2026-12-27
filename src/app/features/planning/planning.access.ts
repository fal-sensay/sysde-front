/** Onglets du menu Planning. */
export interface PlanningTabDef {
  readonly path: string;
  readonly label: string;
}

export const PLANNING_TAB_DEFS: readonly PlanningTabDef[] = [
  { path: 'elaboration', label: 'Élaboration' },
  { path: 'validation', label: 'Validation' },
  { path: 'equipe', label: 'Équipe' },
];

/** Élaboration pour les postes qui planifient, avec Validation pour le chef secteur ; la secrétaire n'a qu'Équipe. */
export function planningTabsFor(profile: {
  readonly sectorHead: boolean;
  readonly secretary?: boolean;
}): readonly PlanningTabDef[] {
  const paths = profile.secretary
    ? ['equipe']
    : ['elaboration', ...(profile.sectorHead ? ['validation'] : [])];
  return paths.map((path) => PLANNING_TAB_DEFS.find((tab) => tab.path === path)!);
}
