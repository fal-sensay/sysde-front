import type { TechnicianTracking, TrackedActivity } from '../../planning/data/realisation.models';
import { byCategory, countsOf, rowOf, shortLabel, tabsOf, type Follow } from './sector-realisation';

const TODAY = '2026-12-15';

function act(over: Partial<TrackedActivity>): TrackedActivity {
  return {
    spontaneous: false,
    activityId: 'a',
    activity: 'Visite de plantation',
    category: 'VISITE',
    state: 'A_VENIR',
    hasPosition: false,
    photoCount: 0,
    presentCount: 0,
    ...over,
  };
}

const tech: TechnicianTracking = {
  accountId: 'u1',
  matricule: 'SAPH-MO-00001',
  profile: 'MO',
  lastName: 'Yao',
  firstName: 'Konan',
  self: false,
  planned: 0,
  done: 0,
  late: 0,
  toCheck: 0,
  spontaneous: 0,
  lots: [],
};

const activities = [
  act({ state: 'REALISEE', doneOn: '2026-12-10', plannedOn: '2026-12-10' }),
  act({ state: 'REALISEE', doneOn: '2026-12-12', plannedOn: '2026-12-12' }),
  act({ state: 'EN_RETARD', plannedOn: '2026-12-04', plannedEnd: '2026-12-04' }),
  act({ state: 'A_VENIR', plannedOn: '2026-12-15', plannedEnd: '2026-12-15' }),
  act({
    activity: 'Groupe de vulgarisation',
    category: 'RENCONTRE',
    state: 'REALISEE',
    doneOn: '2026-12-01',
  }),
  act({ spontaneous: true, state: 'REALISEE', doneOn: '2026-12-02' }),
];
const follow: Follow = { tech, activities };

describe('sector-realisation', () => {
  it('compte les prévues sans les spontanées : réalisées + en retard + restantes = prévues', () => {
    expect(countsOf(activities, TODAY)).toEqual({
      planned: 5,
      done: 3,
      late: 1,
      remaining: 1,
      today: 1,
    });
  });

  it('répartit par catégorie, même vide', () => {
    const cats = byCategory([follow], TODAY);
    expect(cats.map((c) => [c.code, c.planned])).toEqual([
      ['FORMATION', 0],
      ['VISITE', 4],
      ['RENCONTRE', 1],
    ]);
  });

  it('est « En retard » dès une activité en retard, « À jour » sinon', () => {
    const label = (code: string): string => code;
    expect(rowOf(follow, TODAY, label).status).toBe('EN_RETARD');
    const clean = { tech, activities: activities.filter((a) => a.state !== 'EN_RETARD') };
    expect(rowOf(clean, TODAY, label).status).toBe('A_JOUR');
    expect(rowOf(follow, TODAY, label).rate).toBeCloseTo(0.6);
  });

  it('abrège les noms d’onglet', () => {
    expect(shortLabel('Perfectionnement in situ')).toBe('PIS');
    expect(shortLabel('Suivi post-perfectionnement')).toBe('Suivi PIS');
    expect(shortLabel('Groupe de vulgarisation')).toBe('GV');
    expect(shortLabel('Visite de plantation')).toBe('Visite');
    expect(shortLabel('Recyclage des saigneurs')).toBe('Recyclage');
    expect(shortLabel('Autre activité')).toBe('Autre activité');
  });

  it('range les lignes par onglet : réalisées récentes d’abord, retards anciens d’abord', () => {
    const tabs = tabsOf(activities);
    const visite = tabs.find((t) => t.short === 'Visite')!;
    expect(visite.done.map((a) => a.doneOn)).toEqual(['2026-12-12', '2026-12-10']);
    expect(visite.late).toHaveLength(1);
    expect(tabs.find((t) => t.short === 'GV')?.done).toHaveLength(1);
  });
});
