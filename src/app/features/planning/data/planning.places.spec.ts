import { describe, expect, it } from 'vitest';

import {
  placeModeOf,
  resolvePlace,
  splitPlace,
  type LotRef,
  type SectionRef,
} from './planning.places';

const lots: LotRef[] = [
  { id: 'l1', sectorId: 's', number: 1 },
  { id: 'l2', sectorId: 's', number: 2 },
];
const sections: SectionRef[] = [
  { id: 'a1', lotId: 'l1', name: 'A' },
  { id: 'a2', lotId: 'l2', name: 'A' },
];

describe('placeModeOf', () => {
  it('visite : lot pour le chef secteur, section pour le contrôleur ordinaire, lot puis section pour le moniteur', () => {
    expect(placeModeOf('CS', true)).toBe('lot');
    expect(placeModeOf('CO', true)).toBe('section');
    expect(placeModeOf('MO', true)).toBe('lot-section');
  });

  it('hors visite, ou pour un autre poste : texte libre comme avant', () => {
    for (const poste of ['CS', 'CO', 'MO'] as const) {
      expect(placeModeOf(poste, false)).toBe('free');
    }
    for (const poste of ['CF', 'FS', 'ES', 'SE', 'AD', 'CD', 'SU'] as const) {
      expect(placeModeOf(poste, true)).toBe('free');
    }
  });
});

describe('splitPlace', () => {
  it('lit le lot et la section d’un lieu en texte', () => {
    expect(splitPlace('Lot 3 · Section B')).toEqual({ lotNumber: 3, sectionName: 'B' });
    expect(splitPlace('Lot 12')).toEqual({ lotNumber: 12, sectionName: '' });
    expect(splitPlace('Section Nord')).toEqual({ sectionName: 'Nord' });
    expect(splitPlace('  lot 2 /  Est ')).toEqual({ lotNumber: 2, sectionName: 'Est' });
  });

  it('un lieu produit par les listes (« Lot 2 · A ») se résout vers le bon lot et la bonne section', () => {
    // Deux lots ont chacun une section « A » : le lot dans le texte lève l’ambiguïté.
    const r = resolvePlace('Lot 2 · A', lots, sections);
    expect(r).toEqual({ ok: true, place: { lotId: 'l2', sectionId: 'a2' } });
    expect(splitPlace('Lot 2 · A')).toEqual({ lotNumber: 2, sectionName: 'A' });
  });
});
