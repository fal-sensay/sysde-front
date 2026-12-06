import type { AnalysisCell, DepartmentAnalysis } from './department-analysis.models';
import {
  buildAnalysisView,
  buildDepartmentView,
  pointsBetween,
  rateOf,
  splitOf,
  tallyOf,
  toneOf,
} from './department-analysis';

const cell = (
  lot: number | null,
  profile: string,
  category: AnalysisCell['category'],
  planned: number,
  done: number,
  late: number,
): AnalysisCell => ({ lot, profile, category, planned, done, late });

const analysis: DepartmentAnalysis = {
  sectorId: 's1',
  lots: [1, 2, 3],
  cells: [
    cell(1, 'CO', 'VISITE', 10, 9, 1),
    cell(1, 'MO', 'FORMATION', 5, 3, 1),
    cell(2, 'CO', 'VISITE', 10, 6, 2),
    cell(2, 'MO', 'RENCONTRE', 4, 4, 0),
    cell(2, 'ES', 'VISITE', 3, 0, 0),
  ],
};

describe('department-analysis', () => {
  it('additionne tous les secteurs du département et donne un taux par secteur', () => {
    const second: DepartmentAnalysis = {
      sectorId: 's2',
      lots: [7],
      cells: [cell(7, 'CO', 'VISITE', 8, 8, 0), cell(7, 'MO', 'FORMATION', 2, 0, 2)],
    };
    const vide: DepartmentAnalysis = { sectorId: 's3', lots: [], cells: [] };
    const view = buildDepartmentView([
      { id: 's1', label: '01 · DABOU', analysis },
      { id: 's2', label: '02 · GRAND LAHOU', analysis: second },
      { id: 's3', label: '03 · VIDE', analysis: vide },
    ]);
    expect(view.unitKind).toBe('sector');
    expect(view.lot).toBeNull();
    expect(view.total).toEqual({ planned: 42, done: 30, late: 6, remaining: 6 });
    expect(view.units.map((u) => [u.key, u.planned, u.tone])).toEqual([
      ['s1', 32, 'red'],
      ['s2', 10, 'amber'],
      ['s3', 0, 'neutral'],
    ]);
    expect(view.sectorRate).toBeCloseTo(30 / 42, 6);
    expect(view.lots).toEqual([]);
    expect(view.families.map((f) => f.key)).toEqual(['VISITE', 'FORMATION', 'RENCONTRE']);
    for (const row of [...view.families, ...view.posts]) {
      expect(row.split.done + row.split.late + row.split.remaining).toBe(100);
    }
  });

  it('compte prévues, réalisées, en retard et restantes', () => {
    expect(tallyOf(analysis.cells)).toEqual({ planned: 32, done: 22, late: 4, remaining: 6 });
    expect(tallyOf([])).toEqual({ planned: 0, done: 0, late: 0, remaining: 0 });
  });

  it('arrondit les parts pour faire 100', () => {
    expect(splitOf({ planned: 214, done: 171, late: 15, remaining: 28 })).toEqual({
      done: 80,
      late: 7,
      remaining: 13,
    });
    const s = splitOf({ planned: 3, done: 1, late: 1, remaining: 1 });
    expect(s.done + s.late + s.remaining).toBe(100);
    expect(splitOf({ planned: 0, done: 0, late: 0, remaining: 0 })).toEqual({
      done: 0,
      late: 0,
      remaining: 0,
    });
  });

  it('classe les taux comme le back', () => {
    expect([0.95, 0.9, 0.89, 0.75, 0.74, 0, null].map(toneOf)).toEqual([
      'green',
      'green',
      'amber',
      'amber',
      'red',
      'red',
      'neutral',
    ]);
    expect(rateOf({ planned: 0, done: 0 })).toBeNull();
  });

  it('construit la vue du secteur entier : familles dans l’ordre, postes du plus chargé au moins chargé', () => {
    const view = buildAnalysisView(analysis, null);
    expect(view.total.planned).toBe(32);
    expect(view.families.map((f) => f.key)).toEqual(['VISITE', 'FORMATION', 'RENCONTRE']);
    expect(view.families[0]).toMatchObject({ planned: 23, done: 15, late: 3, remaining: 5 });
    expect(view.posts.map((p) => p.label)).toEqual([
      'Contrôleur ordinaire',
      'Moniteur',
      'Équipe spéciale',
    ]);
    for (const row of [...view.families, ...view.posts]) {
      expect(row.split.done + row.split.late + row.split.remaining).toBe(100);
    }
    expect(view.unitKind).toBe('lot');
    expect(view.units.map((l) => [l.key, l.label, l.planned])).toEqual([
      ['1', 'Lot 1', 15],
      ['2', 'Lot 2', 17],
      ['3', 'Lot 3', 0],
    ]);
    expect(view.units[2]).toMatchObject({ rate: null, tone: 'neutral' });
    expect(view.lots).toEqual([1, 2, 3]);
    expect(view.sectorRate).toBeCloseTo(22 / 32, 6);
  });

  it('filtre sur un lot sans changer les taux des lots', () => {
    const view = buildAnalysisView(analysis, 2);
    expect(view.total).toEqual({ planned: 17, done: 10, late: 2, remaining: 5 });
    expect(view.rate).toBeCloseTo(10 / 17, 6);
    expect(view.units).toHaveLength(3);
    expect(view.sectorRate).toBeCloseTo(22 / 32, 6);
    expect(view.posts.map((p) => p.key)).toEqual(['CO', 'MO', 'ES']);
  });

  it('un poste sans activité prévue n’apparaît pas', () => {
    expect(buildAnalysisView(analysis, 1).posts.map((p) => p.key)).toEqual(['CO', 'MO']);
  });

  it('donne l’écart en points', () => {
    expect(pointsBetween(0.74, 0.8)).toBe(-6);
    expect(pointsBetween(0.83, 0.8)).toBe(3);
    expect(pointsBetween(null, 0.8)).toBeNull();
  });
});
