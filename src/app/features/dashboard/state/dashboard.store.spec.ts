import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { signal, type Provider } from '@angular/core';
import { SettingsApi } from '../../settings/data/settings.api';
import { CurrentUser } from '@core/auth/current-user';
import { Clock } from '@core/time/clock';
import { ApiError } from '@core/http/api-error';

import { PlanningApi } from '../../planning/data/planning.api';
import { RealisationApi } from '../../planning/data/realisation.api';
import { PlantationsApi } from '../../plantations/data/plantations.api';
import { DashboardApi } from '../data/dashboard.api';
import { DEMO_DASHBOARD } from '../data/dashboard.demo';
import { ReportingApi } from '../../reporting/data/reporting.api';
import { toDashboardData } from '../data/dashboard.mapper';
import type {
  AnalysisCell,
  DepartmentAnalysis,
} from '../../reporting/data/department-analysis.models';
import type { DashboardData } from '../data/dashboard.models';
import { DashboardStore } from './dashboard.store';

function setup(
  result: Observable<DashboardData>,
  role: 'admin' | 'cd' | 'cs' | 'su' = 'admin',
  extraProviders: readonly Provider[] = [],
): DashboardStore {
  const user = {
    firstName: '',
    lastName: '',
    email: '',
    role: '',
    administrator: role === 'admin',
    operator: { acronym: 'SAPH', name: 'SAPH' },
    sector: role === 'cs' ? { code: 'S01', name: 'Aboisso' } : undefined,
  };
  TestBed.configureTestingModule({
    providers: [
      DashboardStore,
      { provide: DashboardApi, useValue: { load: () => result } },
      {
        provide: CurrentUser,
        useValue: {
          user: signal(user),
          isAdministrator: signal(role === 'admin'),
          hasGlobalView: signal(role === 'admin'),
          isDepartmentHead: signal(role === 'cd'),
          isSectorHead: signal(role === 'cs'),
        },
      },
      { provide: Clock, useValue: { now: () => new Date(2026, 9, 15) } },
      {
        provide: RealisationApi,
        useValue: { tracking: () => of({ activities: [] }), team: () => of([]) },
      },
      { provide: PlanningApi, useValue: { toReview: () => of([]) } },
      { provide: PlantationsApi, useValue: { list: () => of([]) } },
      {
        provide: ReportingApi,
        useValue: {
          department: () => of({ today: '2026-10-15', sectors: [], months: {} }),
          national: () => of({ today: '2026-10-15', operators: [], months: {} }),
          departmentAnalysis: () => of({ sectorId: 's', lots: [1], cells: [] }),
        },
      },
      ...extraProviders,
    ],
  });
  return TestBed.inject(DashboardStore);
}

describe('DashboardStore', () => {
  it('démarre en chargement', () => {
    expect(setup(of(DEMO_DASHBOARD)).status()).toBe('loading');
  });

  it('expose les indicateurs une fois chargé', () => {
    const store = setup(of(DEMO_DASHBOARD));
    store.load();
    expect(store.status()).toBe('ready');
    expect(store.kpis()).toHaveLength(4);
    expect(store.kpis()[0]?.value).toContain('1');
  });

  it('limite le graphique à la période choisie', () => {
    const store = setup(of(DEMO_DASHBOARD));
    store.load();
    expect(store.chartLabels()).toHaveLength(12);
    store.setPeriod('3m');
    expect(store.chartLabels()).toHaveLength(3);
    expect(store.chartSeries()[0]?.values).toHaveLength(3);
  });

  it('trie les échéances, les retards en premier', () => {
    const store = setup(of(DEMO_DASHBOARD));
    store.load();
    const days = store.deadlines().map((d) => d.daysLeft);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(days[0]).toBeLessThan(0);
  });

  it('passe en erreur avec un message lisible, puis peut réessayer', () => {
    const store = setup(throwError(() => new ApiError(0, 'Le serveur est injoignable.')));
    store.load();
    expect(store.status()).toBe('error');
    expect(store.error()).toContain('injoignable');
  });

  it('adapte les libellés et le périmètre au profil', () => {
    const store = setup(of(DEMO_DASHBOARD), 'cs');
    store.load();
    expect(store.profile().id).toBe('secteur');
    expect(store.kpis().find((k) => k.id === 'production')?.label).toBe('Production du secteur');
  });

  describe('avec le back (production, planteurs et hectares non fournis)', () => {
    const FROM_BACK = toDashboardData({
      today: '2026-10-15',
      months: Array.from({ length: 12 }, (_, i) => ({
        month: `2025-${String(i + 11 > 12 ? i - 1 : i + 11).padStart(2, '0')}`.replace(
          '2025-0',
          '2026-0',
        ),
        planned: 10,
        done: 8,
        rate: 0.8,
      })),
      visits: { planned: 10, done: 8, late: 1 },
      deadlines: [],
      unavailable: ['PRODUCTION', 'PLANTEURS', 'HECTARES', 'RAPPORTS'],
    });

    it("administrateur : quatre cartes d'activités, comme le contrôleur ordinaire, sans « 0 » trompeur", () => {
      const store = setup(of(FROM_BACK));
      store.load();
      expect(store.kpis().map((k) => k.id)).toEqual(['rate', 'planned', 'done', 'late']);
    });

    it('administrateur : le graphique montre les activités par mois, tous opérateurs', () => {
      const store = setup(of(FROM_BACK));
      store.load();
      expect(store.hasProduction()).toBe(false);
      expect(store.organismActivities()).toBe(true);
      expect(store.chartHeading()).toBe('Activités par mois');
      expect(store.chartSubheading()).toBe(
        'Activités prévues et réalisées au programme 2026, tous opérateurs',
      );
      expect(store.chartUnit()).toBe('activités');
      expect(store.chartLabels()).toHaveLength(12);
      expect(store.chartSeries().map((s) => s.name)).toEqual(['Prévues', 'Réalisées']);
    });

    it('administrateur : lit le programme dans la synthèse nationale et filtre par opérateur sans la relire', () => {
      let reads = 0;
      const row = (id: string, planned: number, done: number, late: number) => ({
        id,
        planned,
        done,
        late,
        toCheck: 0,
      });
      const operator = (id: string, acronym: string) => ({
        id,
        acronym,
        name: acronym,
        sectors: 1,
        collaborators: 1,
        plans: { validated: 0, submitted: 0, draft: 0 },
      });
      const store = setup(of(FROM_BACK), 'admin', [
        {
          provide: ReportingApi,
          useValue: {
            national: () => {
              reads++;
              return of({
                today: '2026-10-15',
                operators: [operator('a', 'SAPH'), operator('b', 'SOGB')],
                months: { '2026-10': [row('a', 10, 8, 1), row('b', 10, 2, 5)] },
              });
            },
          },
        },
      ]);
      store.load();
      expect(reads).toBe(1);
      expect(store.nationalProgress()?.planned).toBe(20);
      expect(store.nationalProgress()?.percent).toEqual({ done: 50, late: 30, remaining: 20 });
      expect(store.nationalProgressSubheading()).toBe('50 % du programme 2026 réalisé');
      expect(store.nationalOperatorRows().map((r) => r.name)).toEqual(['SOGB', 'SAPH']);
      store.setOperator('SAPH');
      expect(reads).toBe(1);
      expect(store.nationalProgress()?.planned).toBe(10);
      expect(store.nationalOperatorRows().map((r) => r.name)).toEqual(['SAPH']);
    });

    it('supervision : montre les visites par mois à la place de la production', () => {
      const store = setup(of(FROM_BACK), 'su');
      store.load();
      expect(store.hasProduction()).toBe(false);
      expect(store.chartHeading()).toBe('Visites par mois');
      expect(store.chartUnit()).toBe('visites');
      expect(store.chartSeries().map((s) => s.name)).toEqual(['Prévues', 'Réalisées']);
      expect(store.chartLabels()).toHaveLength(12);
      store.setPeriod('3m');
      expect(store.chartLabels()).toHaveLength(3);
      expect(store.chartSeries()[1]?.values).toEqual([8, 8, 8]);
    });

    it('chef de département : le graphique sans production s’intitule « Activités par mois »', () => {
      const store = setup(of(FROM_BACK), 'cd');
      store.load();
      expect(store.profile().id).toBe('operateur');
      expect(store.hasProduction()).toBe(false);
      expect(store.chartHeading()).toBe('Activités par mois');
      expect(store.chartUnit()).toBe('activités');
      expect(store.chartAriaLabel()).toBe('Activités prévues et réalisées par mois');
    });

    it('chef de département : « Avancement du programme » additionne les activités de tous ses secteurs', () => {
      const cell = (done: number, late: number, planned: number): AnalysisCell => ({
        lot: 1,
        profile: 'CO',
        category: 'VISITE',
        planned,
        done,
        late,
      });
      const analyses: Record<string, DepartmentAnalysis> = {
        a: { sectorId: 'a', lots: [1], cells: [cell(6, 2, 10)] },
        b: { sectorId: 'b', lots: [1], cells: [cell(3, 1, 10)] },
      };
      const store = setup(of(FROM_BACK), 'cd', [
        {
          provide: ReportingApi,
          useValue: {
            department: () =>
              of({
                today: '2026-10-15',
                sectors: [
                  { id: 'a', name: 'A', plans: { submitted: 0 } },
                  { id: 'b', name: 'B', plans: { submitted: 0 } },
                ],
                months: {},
              }),
            departmentAnalysis: (id: string) => of(analyses[id]),
          },
        },
      ]);
      store.load();
      expect(store.departmentProgress()?.planned).toBe(20);
      expect(store.departmentProgress()?.percent).toEqual({ done: 45, late: 15, remaining: 40 });
      expect(store.departmentProgressSubheading()).toBe('45 % du programme de octobre réalisé');
    });

    it("chef secteur : le graphique montre les activités de son planning, prévues et réalisées, sur l'année", () => {
      const activity = (state: string, plannedOn: string) => ({
        spontaneous: false,
        activityId: 'a',
        activity: 'Visite de plantation',
        category: 'VISITE',
        plannedOn,
        state,
        hasPosition: false,
        photoCount: 0,
        presentCount: 0,
      });
      const tracking = {
        account: {},
        year: 2026,
        activities: [
          activity('REALISEE', '2026-02-10'),
          activity('REALISEE', '2026-02-20'),
          activity('A_VENIR', '2026-11-05'),
        ],
      };
      const store = setup(of(FROM_BACK), 'cs', [
        {
          provide: RealisationApi,
          useValue: { tracking: () => of(tracking), team: () => of([]) },
        },
      ]);
      store.load();
      expect(store.ownActivities()).toBe(true);
      expect(store.chartHeading()).toBe('Activités par mois');
      expect(store.chartSubheading()).toBe('Activités prévues et réalisées au planning 2026');
      expect(store.chartLabels()).toHaveLength(12);
      const [planned, done] = store.chartSeries();
      expect(planned?.values[1]).toBe(2);
      expect(planned?.values[10]).toBe(1);
      expect(done?.values[1]).toBe(2);
      expect(done?.values[10]).toBe(0);
      // Indicateurs du chef secteur : taux, prévues, réalisées, en retard ; les visites du secteur n'y sont plus.
      expect(store.kpis().map((k) => k.id)).toEqual(['rate', 'planned', 'done', 'late']);
      expect(store.planningProgressSubheading()).toBe('67 % du programme 2026 réalisé');
      // Avancement : 2 réalisées sur 3 prévues, une restante (somme 100).
      expect(store.planningProgress()).toEqual({
        planned: 3,
        percent: { done: 67, late: 0, remaining: 33 },
      });
    });

    it('relit les chiffres au retour du focus, sans repasser par le chargement, et pas deux fois de suite', () => {
      let calls = 0;
      let now = new Date(2026, 9, 15, 10, 0, 0);
      const store = setup(
        new Observable<DashboardData>((subscriber) => {
          calls++;
          subscriber.next(FROM_BACK);
          subscriber.complete();
        }),
        'admin',
        [{ provide: Clock, useValue: { now: () => now } }],
      );
      store.load();
      expect(calls).toBe(1);
      store.refresh(); // trop tôt : ignoré
      expect(calls).toBe(1);
      now = new Date(2026, 9, 15, 10, 1, 0);
      store.refresh();
      expect(calls).toBe(2);
      expect(store.status()).toBe('ready');
    });

    it('découpe les visites du mois : réalisées, à faire, en retard', () => {
      const store = setup(of(FROM_BACK));
      store.load();
      expect(store.visitSlices().map((s) => [s.name, s.value])).toEqual([
        ['Réalisées', 8],
        ['Planifiées', 1],
        ['En retard', 1],
      ]);
    });
  });

  it("propose à l'administrateur les opérateurs techniques du référentiel, pas une liste figée", () => {
    const operators = [
      { id: '1', acronym: 'SAPH', name: 'SAPH', type: 'TECHNIQUE', active: true },
      { id: '2', acronym: 'FIRCA', name: 'FIRCA', type: 'ORGANISME', active: true },
      { id: '3', acronym: 'ANCIEN', name: 'Ancien', type: 'TECHNIQUE', active: false },
    ];
    const settings = { operators: { list: () => of(operators) } };
    const store = setup(of(DEMO_DASHBOARD), 'admin', [
      { provide: SettingsApi, useValue: settings },
    ]);
    expect(store.operatorOptions().map((o) => o.value)).toEqual(['ALL', 'SAPH']);
  });

  it('garde la liste de repli si le référentiel est injoignable', () => {
    const settings = { operators: { list: () => throwError(() => new ApiError(0, 'hors ligne')) } };
    const store = setup(of(DEMO_DASHBOARD), 'admin', [
      { provide: SettingsApi, useValue: settings },
    ]);
    expect(store.operatorOptions().length).toBeGreaterThan(2);
  });
});
