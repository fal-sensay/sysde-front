import { describe, expect, it } from 'vitest';

import type { PlanLine } from '../../planning/data/planning.models';
import { daysPerMonth, daysUntil, isFieldPoste } from './field.data';

const line = (id: string, date: string, endDate: string, activityId = 'a'): PlanLine => ({
  id,
  date,
  endDate,
  activityId,
  place: 'Lot 1',
});

describe('dashboard de terrain', () => {
  const lines = [line('1', '2026-02-27', '2026-03-02'), line('2', '2026-05-10', '2026-05-10', 'b')];

  it('répartit les jours sur les mois', () => {
    const months = daysPerMonth(lines, 2026);
    expect(months[1]).toBe(2);
    expect(months[2]).toBe(2);
    expect(months[4]).toBe(1);
    expect(months.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("compte les jours avant le début, 0 si l'activité est commencée", () => {
    expect(daysUntil(lines[1]!, '2026-05-08')).toBe(2);
    expect(daysUntil(lines[0]!, '2026-03-01')).toBe(0);
  });

  it('reconnaît les postes de terrain', () => {
    expect(isFieldPoste('MO')).toBe(true);
    expect(isFieldPoste('SE')).toBe(false);
    expect(isFieldPoste(undefined)).toBe(false);
  });
});
