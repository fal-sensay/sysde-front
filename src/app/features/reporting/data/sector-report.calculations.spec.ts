import { describe, expect, it } from 'vitest';

import {
  byCategory,
  byCollaborator,
  inMonth,
  monthlySeries,
  pointsBetween,
  previousMonth,
  progressOf,
  rateOf,
  summarize,
} from './sector-report.calculations';
import { DEMO_REPORT_TODAY, DEMO_SECTOR_REPORT } from './sector-report.demo';
import type { FieldActivity } from './sector-report.models';

const act = (id: string, plannedOn: string, doneOn?: string): FieldActivity => ({
  id,
  userId: 'c1',
  category: 'visite',
  plannedOn,
  ...(doneOn ? { doneOn } : {}),
});

describe('sector-report calculations', () => {
  it('calcule le taux, 100 % quand rien n’est prévu', () => {
    expect(rateOf(10, 8)).toBe(0.8);
    expect(rateOf(0, 0)).toBe(1);
  });

  it('classe le statut selon les seuils 90 % et 75 %', () => {
    expect(progressOf(0.9)).toBe('a-jour');
    expect(progressOf(0.89)).toBe('leger-retard');
    expect(progressOf(0.75)).toBe('leger-retard');
    expect(progressOf(0.74)).toBe('en-retard');
  });

  it('compte les retards : non réalisées et prévues avant la date de référence', () => {
    const list = [
      act('a', '2026-10-02', '2026-10-02'),
      act('b', '2026-10-05'),
      act('c', '2026-10-20'),
    ];
    const s = summarize(list, '2026-10-14');
    expect(s).toMatchObject({ planned: 3, done: 1, late: 1 });
  });

  it('trie les collaborateurs du plus en retard au moins en retard', () => {
    const month = inMonth(DEMO_SECTOR_REPORT.activities, '2026-10');
    const rows = byCollaborator(
      DEMO_SECTOR_REPORT.collaborators,
      month,
      DEMO_SECTOR_REPORT.activities,
    );
    const rates = rows.map((r) => r.rate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rows[0]!.progress).toBe('en-retard');
  });

  it('additionne les catégories et les mois de la démonstration', () => {
    const month = inMonth(DEMO_SECTOR_REPORT.activities, '2026-10');
    const total = byCategory(month).reduce((n, c) => n + c.planned, 0);
    expect(total).toBe(month.length);
    const series = monthlySeries(DEMO_SECTOR_REPORT.activities, ['2026-09', '2026-10']);
    expect(series[1]!.planned).toBe(month.length);
  });

  it('démonstration : environ 80 % réalisé, des retards et des anomalies en octobre', () => {
    const s = summarize(inMonth(DEMO_SECTOR_REPORT.activities, '2026-10'), DEMO_REPORT_TODAY);
    expect(s.rate).toBeGreaterThan(0.75);
    expect(s.rate).toBeLessThan(0.9);
    expect(s.late).toBeGreaterThan(0);
    expect(s.toCheck).toBe(5);
  });

  it('mois précédent et variation en points', () => {
    expect(previousMonth('2026-10')).toBe('2026-09');
    expect(previousMonth('2026-01')).toBeUndefined();
    expect(pointsBetween(0.82, 0.78)).toBe(4);
  });
});
