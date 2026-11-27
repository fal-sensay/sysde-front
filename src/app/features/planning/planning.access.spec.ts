import { describe, expect, it } from 'vitest';

import { planningTabsFor } from './planning.access';

describe('planningTabsFor', () => {
  it("donne l'onglet Validation au seul chef secteur", () => {
    expect(planningTabsFor({ sectorHead: true }).map((t) => t.path)).toEqual([
      'elaboration',
      'validation',
      'realisation',
    ]);
    expect(planningTabsFor({ sectorHead: false }).map((t) => t.path)).toEqual([
      'elaboration',
      'realisation',
    ]);
  });

  it('donne à la secrétaire Équipe, où elle arrive, puis Réalisation', () => {
    expect(planningTabsFor({ sectorHead: false, secretary: true }).map((t) => t.path)).toEqual([
      'equipe',
      'realisation',
    ]);
  });
});
