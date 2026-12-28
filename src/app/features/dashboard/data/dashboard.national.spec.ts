import { describe, expect, it } from 'vitest';

import type { ReportOperator } from '../../reporting/data/national-report.models';
import type { NationalReport, SynthesisRow } from '../../reporting/data/synthesis';
import { nationalView } from './dashboard.national';

const operator = (id: string, acronym: string): ReportOperator => ({
  id,
  acronym,
  name: acronym,
  sectors: 1,
  collaborators: 1,
  plans: { validated: 0, submitted: 0, draft: 0 },
});
const row = (id: string, planned: number, done: number, late: number): SynthesisRow => ({
  id,
  planned,
  done,
  late,
  toCheck: 0,
});

const report: NationalReport = {
  today: '2026-02-15',
  operators: [operator('a', 'SAPH'), operator('b', 'SOGB')],
  months: {
    '2026-01': [row('a', 10, 9, 1), row('b', 10, 5, 3)],
    '2026-02': [row('a', 20, 10, 2), row('b', 0, 0, 0)],
  },
};

describe('vue nationale du dashboard', () => {
  it('additionne les opérateurs mois par mois, zéro pour les mois à venir', () => {
    const view = nationalView(report, null);
    expect(view.months[0]).toEqual({ month: 1, planned: 20, done: 14 });
    expect(view.months[1]).toEqual({ month: 2, planned: 20, done: 10 });
    expect(view.months[5]).toEqual({ month: 6, planned: 0, done: 0 });
    expect(view.late.slice(0, 3)).toEqual([4, 2, 0]);
    expect(view.months).toHaveLength(12);
  });

  it("répartit l'avancement du programme en pourcentages de somme 100", () => {
    const view = nationalView(report, null);
    expect(view.progress.planned).toBe(40);
    // 24 réalisées, 6 en retard, 10 restantes sur 40
    expect(view.progress.percent).toEqual({ done: 60, late: 15, remaining: 25 });
  });

  it('classe les opérateurs, les plus en retard d’abord', () => {
    const rows = nationalView(report, null).operators;
    expect(rows.map((r) => r.name)).toEqual(['SOGB', 'SAPH']);
    expect(rows[0]).toMatchObject({ planned: 10, done: 5, late: 3, rate: 0.5, tone: 'red' });
    expect(rows[1]).toMatchObject({ planned: 30, done: 19, late: 3 });
  });

  it('limite les chiffres à l’opérateur choisi', () => {
    const view = nationalView(report, 'b');
    expect(view.progress.planned).toBe(10);
    expect(view.operators.map((r) => r.name)).toEqual(['SOGB']);
    expect(view.months[1]?.planned).toBe(0);
  });
});
