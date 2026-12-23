import { describe, expect, it } from 'vitest';

import type { AnnualPlan } from '../../planning/data/planning.models';
import type { TechnicianTracking } from '../../planning/data/realisation.models';
import { initialsOf, lateRows, reviewRows } from './dashboard.sector';

const plan = (over: Partial<AnnualPlan>): AnnualPlan => ({
  id: 'p',
  userId: 'u',
  owner: { lastName: 'Koné', firstName: 'Awa', poste: 'CF' },
  year: 2026,
  status: 'BROUILLON',
  lines: [],
  ...over,
});

const tech = (over: Partial<TechnicianTracking>): TechnicianTracking => ({
  accountId: 'a',
  profile: 'CF',
  lastName: 'Koné',
  firstName: 'Awa',
  self: false,
  planned: 10,
  done: 4,
  late: 2,
  toCheck: 0,
  spontaneous: 0,
  lots: [],
  ...over,
});

describe('reviewRows', () => {
  it('compte un planning soumis pour un élément et ne garde que ceux qui attendent une décision', () => {
    const rows = reviewRows([
      plan({ id: '1', status: 'SOUMIS', lines: [] }),
      plan({ id: '2', status: 'BROUILLON' }),
      plan({
        id: '3',
        owner: { lastName: 'Bamba', firstName: 'Ali', poste: 'MO' },
        submissions: [
          { activityId: 'a', status: 'SOUMIS' },
          { activityId: 'b', status: 'SOUMIS' },
          { activityId: 'c', status: 'VALIDE' },
        ],
      }),
    ]);
    expect(rows.map((r) => [r.id, r.count])).toEqual([
      ['3', 2],
      ['1', 1],
    ]);
    expect(rows[0]?.detail).toBe('2 activités soumises');
    expect(rows[1]?.detail).toBe('Planning annuel · 0 activité');
  });

  it('retombe sur « Collaborateur » sans titulaire connu', () => {
    const [row] = reviewRows([plan({ owner: undefined, status: 'SOUMIS' })]);
    expect(row?.name).toBe('Collaborateur');
    expect(row?.initials).toBe('?');
  });
});

describe('lateRows', () => {
  it('exclut le chef secteur et ceux sans retard, les plus en retard d’abord', () => {
    const rows = lateRows([
      tech({ accountId: 'me', self: true, late: 9 }),
      tech({ accountId: 'x', late: 0 }),
      tech({ accountId: 'b', lastName: 'Bamba', late: 2 }),
      tech({ accountId: 'c', lastName: 'Diallo', late: 5 }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(['c', 'b']);
  });
});

describe('initialsOf', () => {
  it('prend les initiales du prénom puis du nom', () => {
    expect(initialsOf('Koné', 'Awa')).toBe('AK');
  });
});
