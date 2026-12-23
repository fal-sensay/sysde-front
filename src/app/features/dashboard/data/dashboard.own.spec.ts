import { describe, expect, it } from 'vitest';

import { lateByMonth, ownKpis } from './dashboard.own';

const months = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1,
  planned: i === 0 ? 4 : i === 1 ? 6 : 0,
  done: i === 0 ? 4 : i === 1 ? 3 : 0,
}));

describe('ownKpis', () => {
  it('ne donne rien sans mois', () => {
    expect(ownKpis([], [], 3)).toEqual([]);
  });

  it('suit ses propres activités : taux cumulé, prévues, réalisées, en retard', () => {
    const late = [0, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const kpis = ownKpis(months, late, 1);
    expect(kpis.map((k) => k.label)).toEqual([
      'Taux de réalisation',
      'Activités prévues',
      'Activités réalisées',
      'Activités en retard',
    ]);
    // février : 7 réalisées sur 10 prévues depuis janvier ; 6 prévues, 3 réalisées ce mois, 2 retards cumulés
    expect(kpis[0]!.trend).toEqual([1, 0.7]);
    expect(kpis[1]!.trend).toEqual([4, 6]);
    expect(kpis[2]!.trend).toEqual([4, 3]);
    expect(kpis[3]!.trend).toEqual([0, 2]);
  });

  it('ne cumule les retards que jusqu’au mois en cours', () => {
    const kpis = ownKpis(months, [0, 2, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0], 1);
    expect(kpis[3]!.trend).toEqual([0, 2]);
  });
});

describe('lateByMonth', () => {
  it('compte les retards par mois de date prévue, à défaut de date réalisée', () => {
    const late = lateByMonth({
      lateList: [
        { plannedOn: '2026-02-10' },
        { plannedOn: '2026-02-20' },
        { doneOn: '2026-05-03' },
      ] as never,
    });
    expect(late).toHaveLength(12);
    expect(late[1]).toBe(2);
    expect(late[4]).toBe(1);
  });
});
