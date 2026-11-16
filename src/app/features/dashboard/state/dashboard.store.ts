import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CurrentUser } from '@core/auth/current-user';
import { Clock } from '@core/time/clock';
import { toApiError } from '@core/http/api-error';
import type { Tone } from '@shared/models/tone';
import type { AreaSeries } from '@shared/ui/area-chart/area-chart.component';
import type { DonutSlice } from '@shared/ui/donut/donut.component';
import type { IconName } from '@shared/ui/icon/icon.registry';
import { formatInteger, formatPercentRounded } from '@shared/util/format';
import { monthShortLabel } from '@shared/util/months';

import { SettingsApi } from '../../settings/data/settings.api';
import { DashboardApi } from '../data/dashboard.api';
import {
  ALL_OPERATORS,
  ALL_SECTORS,
  DASHBOARD_PROFILES,
  FILTER_OPERATORS,
  profileFor,
  type DashboardScope,
} from '../data/dashboard.profile';
import { daysUntil, lastMonths, latest, share, variation } from '../data/dashboard.calculations';
import {
  DEFAULT_PERIOD,
  PERIOD_OPTIONS,
  type DashboardData,
  type DeadlineKind,
  type PeriodId,
} from '../data/dashboard.models';

export type LoadStatus = 'loading' | 'ready' | 'error';

export interface KpiView {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly delta: number;
  readonly icon: IconName;
  readonly tone: Tone;
  readonly trend: readonly number[];
  readonly hint: string;
}

export interface DeadlineView {
  readonly id: string;
  readonly title: string;
  readonly meta: string;
  readonly date: string;
  readonly daysLeft: number;
  readonly icon: IconName;
}

const DEADLINE_ICON: Readonly<Record<DeadlineKind, IconName>> = {
  contrat: 'contract',
  rapport: 'chart',
  visite: 'pin',
};

/** État et vues dérivées du tableau de bord ; fourni au niveau de la route. */
@Injectable()
export class DashboardStore {
  private readonly api = inject(DashboardApi);
  private readonly clock = inject(Clock);
  private readonly currentUser = inject(CurrentUser);
  private readonly destroyRef = inject(DestroyRef);
  /** Référentiel des opérateurs, pour le filtre de l'administrateur (facultatif : absent, la liste de repli sert). */
  private readonly settings = inject(SettingsApi, { optional: true });

  private readonly _status = signal<LoadStatus>('loading');
  private readonly _data = signal<DashboardData | null>(null);
  private readonly _error = signal('');
  private readonly _operator = signal(ALL_OPERATORS);
  private readonly _sector = signal(ALL_SECTORS);
  private readonly _sectors = signal<readonly { code: string; name: string }[]>([]);
  private readonly _period = signal<PeriodId>(DEFAULT_PERIOD);
  /** Opérateurs techniques proposés à l'administrateur ; liste de repli tant que le référentiel n'est pas chargé. */
  private readonly _operators = signal<readonly string[]>(FILTER_OPERATORS);

  readonly status = this._status.asReadonly();
  readonly error = this._error.asReadonly();
  readonly period = this._period.asReadonly();
  readonly operator = this._operator.asReadonly();
  readonly sector = this._sector.asReadonly();
  readonly sectorOptions = computed(() => [
    { value: ALL_SECTORS, label: 'Tous les secteurs' },
    ...this._sectors().map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` })),
  ]);
  /** Le chef de département filtre par secteur de son opérateur. */
  readonly filtersBySector = computed(() => this.profile().id === 'operateur');
  readonly operatorOptions = computed(() => [
    { value: ALL_OPERATORS, label: 'Tous les opérateurs' },
    ...this._operators().map((o) => ({ value: o, label: o })),
  ]);
  /** L'administrateur filtre par opérateur ; les autres profils par période. */
  readonly filtersByOperator = computed(() => this.profile().id === 'organisme');

  /** Profil du tableau de bord, selon le rôle de l'utilisateur connecté. */
  readonly profile = computed(
    () =>
      DASHBOARD_PROFILES[
        profileFor({
          administrator: this.currentUser.hasGlobalView(),
          departmentHead: this.currentUser.isDepartmentHead(),
          sectorHead: this.currentUser.isSectorHead(),
        })
      ],
  );

  private readonly scope = computed<DashboardScope>(() => {
    const user = this.currentUser.user();
    return {
      profile: this.profile().id,
      operator: user.operator.acronym,
      ...(this.filtersByOperator() && this._operator() !== ALL_OPERATORS
        ? { filterOperator: this._operator() }
        : {}),
      ...(this.filtersBySector() && this._sector() !== ALL_SECTORS
        ? { filterSector: this._sector() }
        : {}),
      ...(user.sector ? { sector: user.sector.code } : {}),
    };
  });

  readonly kpis = computed<readonly KpiView[]>(() => {
    const data = this._data();
    if (!data) {
      return [];
    }
    const produced = data.monthly.map((m) => m.produced);
    const lastTarget = data.monthly[data.monthly.length - 1]?.target ?? 0;
    const unavailable = new Set<string>(data.unavailable ?? []);
    const all: readonly KpiView[] = [
      {
        id: 'production',
        label: this.profile().kpi.production,
        value: `${formatInteger(latest(produced))} t`,
        delta: variation(produced),
        icon: 'leaf',
        tone: 'green',
        trend: produced,
        hint: `Objectif : ${formatInteger(lastTarget)} t`,
      },
      {
        id: 'planters',
        label: this.profile().kpi.planters,
        value: formatInteger(latest(data.planters)),
        delta: variation(data.planters),
        icon: 'users',
        tone: 'green',
        trend: data.planters,
        hint: 'Planteurs actifs en fin de mois',
      },
      {
        id: 'hectares',
        label: this.profile().kpi.hectares,
        value: `${formatInteger(latest(data.hectares))} ha`,
        delta: variation(data.hectares),
        icon: 'map',
        tone: 'violet',
        trend: data.hectares,
        hint: 'Plantations sous contrat',
      },
      {
        id: 'visits',
        label: this.profile().kpi.visits,
        value: formatPercentRounded(latest(data.visitRate)),
        delta: variation(data.visitRate),
        icon: 'clipboard',
        tone: 'green',
        trend: data.visitRate,
        hint: 'Part du programme du mois',
      },
    ];
    // Ce que le back ne fournit pas (production, planteurs, hectares) n'est pas affiché : pas de « 0 » trompeur.
    const hidden: Readonly<Record<string, string>> = {
      production: 'PRODUCTION',
      planters: 'PLANTEURS',
      hectares: 'HECTARES',
    };
    return all.filter((k) => !unavailable.has(hidden[k.id] ?? ''));
  });

  /** Production fournie ? Sinon le graphique montre les visites par mois. */
  readonly hasProduction = computed(
    () => !(this._data()?.unavailable ?? []).includes('PRODUCTION'),
  );
  readonly chartHeading = computed(() =>
    this.hasProduction() ? this.profile().chartHeading : 'Visites par mois',
  );
  readonly chartSubheading = computed(() =>
    this.hasProduction()
      ? this.profile().chartSubheading
      : 'Visites validées, prévues et réalisées, sur les derniers mois',
  );
  readonly chartAriaLabel = computed(() =>
    this.hasProduction()
      ? "Production mensuelle de caoutchouc sec comparée à l'objectif"
      : 'Visites prévues et réalisées par mois',
  );
  readonly chartUnit = computed(() => (this.hasProduction() ? 't' : 'visites'));

  readonly chartLabels = computed(() =>
    this.hasProduction()
      ? this.window().map((m) => monthShortLabel(m.month))
      : this.visitWindow().map((m) => monthShortLabel(m.month)),
  );

  readonly chartSeries = computed<readonly AreaSeries[]>(() => {
    if (!this.hasProduction()) {
      const visits = this.visitWindow();
      return [
        { name: 'Prévues', tone: 'violet', values: visits.map((m) => m.planned) },
        { name: 'Réalisées', tone: 'green', values: visits.map((m) => m.done) },
      ];
    }
    const months = this.window();
    return [
      { name: 'Production', tone: 'green', values: months.map((m) => m.produced) },
      { name: 'Objectif', tone: 'violet', values: months.map((m) => m.target) },
    ];
  });

  readonly visitSlices = computed<readonly DonutSlice[]>(() => {
    const visits = this._data()?.visits;
    return visits
      ? [
          { name: 'Réalisées', value: visits.done, tone: 'green' },
          { name: 'Planifiées', value: visits.planned, tone: 'mint' },
          { name: 'En retard', value: visits.postponed, tone: 'violet' },
        ]
      : [];
  });

  readonly visitCompletion = computed(() => {
    const visits = this._data()?.visits;
    return visits ? share(visits.done, visits.done + visits.planned + visits.postponed) : 0;
  });

  readonly deadlines = computed<readonly DeadlineView[]>(() => {
    const now = this.clock.now();
    return (this._data()?.deadlines ?? [])
      .map((d) => ({
        id: d.id,
        title: d.title,
        meta: d.operator,
        date: d.date,
        daysLeft: daysUntil(d.date, now),
        icon: DEADLINE_ICON[d.kind],
      }))
      .sort((a, b) => a.daysLeft - b.daysLeft);
  });

  constructor() {
    // Les opérateurs à filtrer sont ceux du référentiel (le back refuse un opérateur inconnu), pas une liste figée.
    if (this.settings && this.filtersByOperator()) {
      this.settings.operators
        .list()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (operators) => {
            const acronyms = operators
              .filter((o) => o.type === 'TECHNIQUE' && o.active)
              .map((o) => o.acronym)
              .sort();
            if (acronyms.length > 0) {
              this._operators.set(acronyms);
            }
          },
          error: () => undefined, // la liste de repli reste en place
        });
    }
  }

  load(): void {
    this._status.set('loading');
    this.api
      .load(this.scope())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this._data.set(data);
          if (data.sectors) {
            this._sectors.set(data.sectors);
          }
          this._status.set('ready');
        },
        error: (error: unknown) => {
          this._error.set(toApiError(error).message);
          this._status.set('error');
        },
      });
  }

  setSector(sector: string): void {
    this._sector.set(sector);
    this.load();
  }

  setOperator(operator: string): void {
    this._operator.set(operator);
    this.load();
  }

  setPeriod(period: PeriodId): void {
    this._period.set(period);
  }

  private readonly visitWindow = computed(() => {
    const months = PERIOD_OPTIONS.find((o) => o.value === this._period())?.months ?? 12;
    return lastMonths(this._data()?.visitMonths ?? [], months);
  });

  private readonly window = computed(() => {
    const months = PERIOD_OPTIONS.find((o) => o.value === this._period())?.months ?? 12;
    return lastMonths(this._data()?.monthly ?? [], months);
  });
}
