import { describe, expect, it } from 'vitest';

import { byOperator, operatorsOf } from './national-report.calculations';
import { DEMO_NATIONAL_REPORT as D } from './national-report.demo';
import { sumPlans } from './department-report.calculations';
import { inMonth, summarize } from './sector-report.calculations';

describe('national-report calculations', () => {
  const month = inMonth(D.activities, '2026-10');
  const rows = byOperator(D.operators, month, D.today);

  it('trie les opérateurs du plus en retard au moins en retard', () => {
    const rates = rows.map((r) => r.rate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rows[0]!.acronym).toBe('EXAT');
    expect(rows[0]!.progress).toBe('en-retard');
  });

  it('les opérateurs additionnent le total national', () => {
    expect(rows.reduce((n, r) => n + r.planned, 0)).toBe(summarize(month, D.today).planned);
    expect(rows.reduce((n, r) => n + r.toCheck, 0)).toBe(64);
  });

  it('filtre par opérateur', () => {
    expect(operatorsOf(D, 'o2')).toHaveLength(1);
    expect(operatorsOf(D, 'ALL')).toHaveLength(7);
    expect(sumPlans(rows).validated).toBe(131);
  });
});
