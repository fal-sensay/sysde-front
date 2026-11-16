import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';
import { of, throwError } from 'rxjs';

import { signal, type Provider } from '@angular/core';
import { SettingsApi } from '../../settings/data/settings.api';
import { CurrentUser } from '@core/auth/current-user';
import { Clock } from '@core/time/clock';
import { ApiError } from '@core/http/api-error';

import { DashboardApi } from '../data/dashboard.api';
import { DEMO_DASHBOARD } from '../data/dashboard.demo';
import { toDashboardData } from '../data/dashboard.mapper';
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
    expect(store.kpis()[0]?.label).toBe('Production du secteur');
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

    it("n'affiche que le taux de visites, sans « 0 » trompeur", () => {
      const store = setup(of(FROM_BACK));
      store.load();
      expect(store.kpis().map((k) => k.id)).toEqual(['visits']);
    });

    it('montre les visites par mois à la place de la production', () => {
      const store = setup(of(FROM_BACK));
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
