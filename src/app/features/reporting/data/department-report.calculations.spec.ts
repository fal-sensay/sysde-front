import { describe, expect, it } from 'vitest';

import { bySector, sectorsOf, sumPlans } from './department-report.calculations';
import { DEMO_DEPARTMENT_REPORT as D } from './department-report.demo';
import { inMonth, summarize } from './sector-report.calculations';

describe('department-report calculations', () => {
  const month = inMonth(D.activities, '2026-10');
  const rows = bySector(D.sectors, month, D.today);

  it('trie les secteurs du plus en retard au moins en retard', () => {
    const rates = rows.map((r) => r.rate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rows[0]!.code).toBe('S03');
    expect(rows[0]!.progress).toBe('en-retard');
  });

  it('les secteurs additionnent le total du département', () => {
    expect(rows.reduce((n, r) => n + r.planned, 0)).toBe(summarize(month, D.today).planned);
    expect(rows.reduce((n, r) => n + r.toCheck, 0)).toBe(17);
  });

  it('additionne les plannings de tous les secteurs', () => {
    expect(sumPlans(rows)).toEqual({ validated: 20, submitted: 4, draft: 2 });
  });

  it('filtre par secteur', () => {
    expect(sectorsOf(D, 's2')).toHaveLength(1);
    expect(sectorsOf(D, 'ALL')).toHaveLength(4);
  });
});
