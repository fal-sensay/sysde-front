import { describe, expect, it } from 'vitest';

import type { ActivityState, TrackedActivity } from './realisation.models';
import {
  buildDashboard,
  daysLate,
  dueText,
  groupByCategory,
  isToday,
  matchesKpi,
  percentSplit,
} from './realisation.dashboard';

const TODAY = '2026-12-03';

function activity(
  state: ActivityState,
  plannedOn: string,
  rest: Partial<TrackedActivity> = {},
): TrackedActivity {
  return {
    lineId: `${state}-${plannedOn}`,
    spontaneous: false,
    activityId: 'a1',
    activity: 'Visite de plantation',
    category: 'VISITE',
    plannedOn,
    plannedEnd: plannedOn,
    state,
    hasPosition: true,
    photoCount: 0,
    presentCount: 0,
    ...rest,
  };
}

describe('percentSplit', () => {
  it('fait toujours 100', () => {
    expect(percentSplit(141, 7, 20)).toEqual({ done: 84, late: 4, remaining: 12 });
    expect(percentSplit(1, 1, 1)).toEqual({ done: 34, late: 33, remaining: 33 });
  });

  it('reste à zéro sans activité', () => {
    expect(percentSplit(0, 0, 0)).toEqual({ done: 0, late: 0, remaining: 0 });
  });
});

describe('jours de retard et échéance', () => {
  it('compte depuis la fin de la période', () => {
    expect(daysLate(activity('EN_RETARD', '2026-11-12'), TODAY)).toBe(21);
    expect(daysLate(activity('EN_RETARD', '2026-11-30', { plannedEnd: '2026-12-01' }), TODAY)).toBe(
      2,
    );
  });

  it('dit dans combien de temps une activité arrive', () => {
    expect(dueText(activity('A_VENIR', '2026-12-03'), TODAY)).toBe('Aujourd’hui');
    expect(dueText(activity('A_VENIR', '2026-12-04'), TODAY)).toBe('Demain');
    expect(dueText(activity('A_VENIR', '2026-12-07'), TODAY)).toBe('4 jours');
    expect(dueText(activity('EN_COURS', '2026-12-01', { plannedEnd: '2026-12-05' }), TODAY)).toBe(
      'En cours',
    );
  });
});

describe('buildDashboard', () => {
  const list: readonly TrackedActivity[] = [
    activity('REALISEE', '2026-03-04', { doneOn: '2026-03-04' }),
    activity('REALISEE', '2026-12-03', { doneOn: '2026-12-03' }),
    activity('EN_RETARD', '2026-11-12'),
    activity('EN_RETARD', '2026-11-27'),
    activity('EN_COURS', '2026-12-03'),
    activity('A_VENIR', '2026-12-10'),
    activity('A_VENIR', '2026-12-04', { activity: 'Contrôle de conformité' }),
    activity('REALISEE', '2026-12-02', { spontaneous: true, doneOn: '2026-12-02' }),
  ];
  const d = buildDashboard(list, TODAY);

  it('compte les prévues sans les spontanées', () => {
    expect(d.planned).toBe(7);
    expect(d.spontaneous).toBe(1);
    expect(d.done + d.late + d.remaining).toBe(d.planned);
    expect([d.done, d.late, d.remaining]).toEqual([2, 2, 3]);
    expect(d.percent.done + d.percent.late + d.percent.remaining).toBe(100);
  });

  it('isole les tâches du jour, en retard et restantes dans le bon ordre', () => {
    expect(d.today.map((a) => a.state)).toEqual(['REALISEE', 'EN_COURS']);
    expect(d.lateList.map((a) => a.plannedOn)).toEqual(['2026-11-12', '2026-11-27']);
    expect(d.remainingList.map((a) => a.plannedOn)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-10',
    ]);
    expect(d.doneList.map((a) => a.doneOn)).toEqual(['2026-12-03', '2026-03-04']);
  });

  it('ventile par activité et par mois', () => {
    expect(d.byActivity.map((a) => [a.label, a.planned])).toEqual([
      ['Contrôle de conformité', 1],
      ['Visite de plantation', 6],
    ]);
    expect(d.byActivity[1]?.donePercent).toBe(33);
    expect(d.months).toHaveLength(12);
    expect(d.months[11]).toEqual({ month: 12, planned: 4, done: 1 });
    expect(d.months[2]).toEqual({ month: 3, planned: 1, done: 1 });
  });
});

describe('regroupement par catégorie', () => {
  const list: readonly TrackedActivity[] = [
    activity('REALISEE', '2026-11-10'),
    activity('EN_RETARD', '2026-11-20'),
    activity('A_VENIR', TODAY),
    activity('A_VENIR', '2026-12-20', { activity: 'Contrôle de saignée' }),
    activity('REALISEE', '2026-06-02', {
      activity: 'Formation des saigneurs',
      category: 'FORMATION',
    }),
    activity('REALISEE', '2026-06-05', { spontaneous: true, lineId: undefined }),
  ];

  it('reconnaît une activité du jour sur sa période', () => {
    expect(isToday(activity('A_VENIR', TODAY), TODAY)).toBe(true);
    expect(isToday(activity('A_VENIR', '2026-12-01', { plannedEnd: '2026-12-05' }), TODAY)).toBe(
      true,
    );
    expect(isToday(activity('A_VENIR', '2026-12-04'), TODAY)).toBe(false);
  });

  it('applique le filtre de l’indicateur', () => {
    expect(matchesKpi(activity('EN_RETARD', '2026-11-20'), 'late', TODAY)).toBe(true);
    expect(matchesKpi(activity('REALISEE', '2026-11-20'), 'late', TODAY)).toBe(false);
    expect(matchesKpi(activity('REALISEE', '2026-11-20'), 'done', TODAY)).toBe(true);
    expect(matchesKpi(activity('A_VENIR', TODAY), 'today', TODAY)).toBe(true);
    expect(matchesKpi(activity('A_VENIR', '2026-12-20'), 'all', TODAY)).toBe(true);
  });

  it('rend toujours les trois catégories, avec des totaux indépendants du filtre', () => {
    const all = groupByCategory(list, 'all', TODAY);
    expect(all.map((c) => c.code)).toEqual(['FORMATION', 'VISITE', 'RENCONTRE']);
    const visit = all.find((c) => c.code === 'VISITE');
    expect(visit).toMatchObject({ planned: 4, done: 1, late: 1, today: 1 });
    expect(all.find((c) => c.code === 'RENCONTRE')).toMatchObject({ planned: 0, activities: [] });

    const late = groupByCategory(list, 'late', TODAY);
    const lateVisit = late.find((c) => c.code === 'VISITE');
    expect(lateVisit?.planned).toBe(4);
    expect(lateVisit?.activities.map((a) => [a.label, a.matching])).toEqual([
      ['Visite de plantation', 1],
    ]);
    expect(late.find((c) => c.code === 'FORMATION')?.activities).toEqual([]);
  });

  it('classe les occurrences par date et ignore les spontanées', () => {
    const visit = groupByCategory(list, 'all', TODAY).find((c) => c.code === 'VISITE');
    const group = visit?.activities.find((a) => a.label === 'Visite de plantation');
    expect(group?.items.map((a) => a.plannedOn)).toEqual(['2026-11-10', '2026-11-20', TODAY]);
    expect(visit?.planned).toBe(4);
  });
});
