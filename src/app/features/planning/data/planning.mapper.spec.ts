import { describe, expect, it } from 'vitest';

import { backActivityId, toPlan, type AnnualPlanDto } from './planning.mapper';
import { resolvePlace, type LotRef, type SectionRef } from './planning.places';

describe('toPlan', () => {
  const dto: AnnualPlanDto = {
    id: 'p1',
    account: { id: 'c1', profile: 'MO' },
    year: 2026,
    status: 'BROUILLON',
    lines: [
      {
        id: 'l1',
        date: '2026-03-02',
        activityId: 'a1',
        lotId: 'lot1',
        lotNumber: 3,
        sectionId: 's1',
        sectionName: 'B',
        plantationRef: 'PL-9',
        plantationName: 'Plantation 9',
      },
    ],
    rejection: { reason: 'Dates', date: '2026-02-01T10:00:00Z' },
    submissions: [{ activityId: 'a1', status: 'REJETE' }],
  };

  it('convertit le compte, l’activité par poste, le lieu et la plantation', () => {
    const plan = toPlan(dto);
    expect(plan.userId).toBe('c1');
    expect(plan.lines[0]).toMatchObject({
      activityId: 'a1:MO',
      endDate: '2026-03-02',
      place: 'Lot 3 · B',
      lotId: 'lot1',
      plantationId: 'PL-9',
      plantation: 'Plantation 9',
    });
    expect(plan.submissions?.[0]?.activityId).toBe('a1:MO');
    expect(plan.rejection?.reason).toBe('Dates');
  });

  it('reprend les invités de chaque ligne, sans les champs vides', () => {
    const plan = toPlan({
      ...dto,
      lines: [
        {
          ...dto.lines[0]!,
          invitees: [
            {
              id: 'p1',
              lastName: 'KOUAME',
              firstName: 'Jean',
              phone: '07-48-12-35',
              village: 'Siporex',
            },
            { id: 'p2', lastName: 'TRAORE', firstName: 'Issa' },
          ],
        },
        { ...dto.lines[0]!, id: 'l2', invitees: [] },
      ],
    });
    expect(plan.lines[0]?.invitees).toEqual([
      { id: 'p1', lastName: 'KOUAME', firstName: 'Jean', phone: '07-48-12-35', village: 'Siporex' },
      { id: 'p2', lastName: 'TRAORE', firstName: 'Issa' },
    ]);
    expect(plan.lines[1]?.invitees).toBeUndefined();
  });

  it('accepte un planning jamais enregistré (sans identifiant)', () => {
    expect(toPlan({ ...dto, id: undefined, lines: [] }).id).toBe('');
  });

  it('retire le poste de l’identifiant d’activité', () => {
    expect(backActivityId('a1:MO')).toBe('a1');
    expect(backActivityId('a1')).toBe('a1');
  });
});

describe('resolvePlace', () => {
  const lots: LotRef[] = [
    { id: 'lot1', sectorId: 's', number: 1 },
    { id: 'lot3', sectorId: 's', number: 3 },
  ];
  const sections: SectionRef[] = [
    { id: 'sa', lotId: 'lot1', name: 'Alpha' },
    { id: 'sb', lotId: 'lot3', name: 'Éta' },
    { id: 'sc', lotId: 'lot1', name: 'Commune' },
    { id: 'sd', lotId: 'lot3', name: 'Commune' },
  ];

  it('résout un lot', () => {
    expect(resolvePlace('Lot 3', lots, sections)).toEqual({ ok: true, place: { lotId: 'lot3' } });
  });

  it('résout un lot et sa section, casse et accents ignorés', () => {
    expect(resolvePlace('lot 3 · eta', lots, sections)).toEqual({
      ok: true,
      place: { lotId: 'lot3', sectionId: 'sb' },
    });
    expect(resolvePlace('Lot 3 / Section Éta', lots, sections).ok).toBe(true);
  });

  it('résout une section seule quand elle est unique', () => {
    expect(resolvePlace('Alpha', lots, sections)).toEqual({
      ok: true,
      place: { lotId: 'lot1', sectionId: 'sa' },
    });
  });

  it('refuse un lot ou une section inconnus, ou ambigus', () => {
    expect(resolvePlace('Lot 9', lots, sections)).toMatchObject({ ok: false });
    expect(resolvePlace('Lot 1 · Zeta', lots, sections)).toMatchObject({
      ok: false,
      message: expect.stringContaining('« Zeta »'),
    });
    expect(resolvePlace('Commune', lots, sections)).toMatchObject({
      ok: false,
      message: expect.stringContaining('plusieurs lots'),
    });
    expect(resolvePlace('Quelque part', lots, sections).ok).toBe(false);
  });
});
