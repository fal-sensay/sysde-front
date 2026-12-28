import { describe, expect, it } from 'vitest';

import type { ReportOperator } from './national-report.models';
import {
  familiesOf,
  inScope,
  operatorLines,
  postesOf,
  type OperatorCell,
} from './national-analysis';

const cell = (
  operatorId: string,
  profile: string,
  category: OperatorCell['category'],
  planned: number,
  done: number,
  late: number,
): OperatorCell => ({ operatorId, profile, category, planned, done, late });

const operator = (id: string, acronym: string): ReportOperator => ({
  id,
  acronym,
  name: acronym,
  sectors: 2,
  collaborators: 10,
  plans: { validated: 0, submitted: 0, draft: 0 },
});

const cells: readonly OperatorCell[] = [
  cell('a', 'MO', 'VISITE', 10, 9, 1),
  cell('a', 'CO', 'VISITE', 10, 5, 3),
  cell('a', 'CF', 'FORMATION', 4, 4, 0),
  cell('b', 'MO', 'RENCONTRE', 20, 10, 5),
];

describe('analyse nationale', () => {
  it('limite aux opérateur et poste choisis', () => {
    expect(inScope(cells, null, null)).toHaveLength(4);
    expect(inScope(cells, 'a', null)).toHaveLength(3);
    expect(inScope(cells, null, 'MO')).toHaveLength(2);
    expect(inScope(cells, 'a', 'MO')).toHaveLength(1);
  });

  it('totalise chaque famille dans l’ordre Formation, Visite, Rencontre', () => {
    const rows = familiesOf(cells);
    expect(rows.map((r) => r.family)).toEqual(['FORMATION', 'VISITE', 'RENCONTRE']);
    expect(rows[1]?.tally).toEqual({ planned: 20, done: 14, late: 4, remaining: 2 });
    expect(rows[1]?.split).toEqual({ done: 70, late: 20, remaining: 10 });
  });

  it('classe les postes du plus gros programme au plus petit', () => {
    expect(postesOf(cells).map((p) => [p.profile, p.tally.planned])).toEqual([
      ['MO', 30],
      ['CO', 10],
      ['CF', 4],
    ]);
    expect(postesOf(cells)[0]?.label).toBe('Moniteur');
  });

  it('classe les opérateurs, les plus en retard d’abord, sans activité en dernier', () => {
    const lines = operatorLines(cells, [
      operator('c', 'CCP'),
      operator('a', 'SAPH'),
      operator('b', 'SOGB'),
    ]);
    expect(lines.map((l) => l.acronym)).toEqual(['SOGB', 'SAPH', 'CCP']);
    expect(lines[0]).toMatchObject({ planned: 20, done: 10, late: 5, rate: 0.5, tone: 'red' });
    expect(lines[1]).toMatchObject({ planned: 24, done: 18, late: 4, rate: 0.75, tone: 'amber' });
    expect(lines[2]).toMatchObject({ planned: 0, rate: 0, tone: 'neutral' });
  });
});
