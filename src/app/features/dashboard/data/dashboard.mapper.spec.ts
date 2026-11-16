import { toDashboardData, type DashboardDto } from './dashboard.mapper';

const DTO: DashboardDto = {
  today: '2026-11-16',
  months: [
    { month: '2026-10', planned: 10, done: 9, rate: 0.9 },
    { month: '2026-11', planned: 8, done: 3, rate: 0.375 },
  ],
  visits: { planned: 8, done: 3, late: 2 },
  deadlines: [
    {
      id: 'k1',
      title: 'Fin du contrat CT-1',
      operator: 'SAPH',
      date: '2026-12-31',
      kind: 'CONTRAT',
    },
  ],
  sectors: [{ code: '01', name: 'Aboisso' }],
  unavailable: ['PRODUCTION', 'PLANTEURS', 'HECTARES', 'RAPPORTS'],
};

describe('toDashboardData', () => {
  it('traduit les visites : le « reporté » devient « en retard », « planifiées » = ce qui reste à faire', () => {
    const data = toDashboardData(DTO);
    expect(data.visits).toEqual({ done: 3, planned: 3, postponed: 2 }); // 8 prévues − 3 faites − 2 en retard
    expect(data.visitRate).toEqual([0.9, 0.375]);
    expect(data.visitMonths).toEqual([
      { month: '2026-10', planned: 10, done: 9 },
      { month: '2026-11', planned: 8, done: 3 },
    ]);
  });

  it('ne fournit ni production, ni planteurs, ni hectares, et le dit', () => {
    const data = toDashboardData(DTO);
    expect(data.monthly).toEqual([]);
    expect(data.planters).toEqual([]);
    expect(data.hectares).toEqual([]);
    expect(data.unavailable).toContain('PRODUCTION');
  });

  it('convertit les échéances et conserve les secteurs', () => {
    const data = toDashboardData(DTO);
    expect(data.deadlines).toEqual([
      {
        id: 'k1',
        title: 'Fin du contrat CT-1',
        operator: 'SAPH',
        date: '2026-12-31',
        kind: 'contrat',
      },
    ]);
    expect(data.sectors).toEqual([{ code: '01', name: 'Aboisso' }]);
  });

  it('gère un mois sans prévu (taux absent) et un total prévu inférieur aux réalisées', () => {
    const data = toDashboardData({
      ...DTO,
      months: [{ month: '2026-11', planned: 0, done: 0, rate: null }],
      visits: { planned: 0, done: 0, late: 0 },
      sectors: null,
    });
    expect(data.visitRate).toEqual([0]);
    expect(data.visits.planned).toBe(0);
    expect('sectors' in data).toBe(false);
  });
});
