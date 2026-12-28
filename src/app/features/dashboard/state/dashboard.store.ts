import { DestroyRef, Injectable, Injector, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, map, of, switchMap } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { Clock } from '@core/time/clock';
import { toApiError } from '@core/http/api-error';
import type { Tone } from '@shared/models/tone';
import type { AreaSeries } from '@shared/ui/area-chart/area-chart.component';
import type { DonutSlice } from '@shared/ui/donut/donut.component';
import type { IconName } from '@shared/ui/icon/icon.registry';
import { formatDecimal, formatInteger, formatPercentRounded } from '@shared/util/format';
import { SHORT_MONTHS, monthShortLabel, monthShortName } from '@shared/util/months';

import type { Plantation } from '../../plantations/data/plantations.models';
import { PlantationsApi } from '../../plantations/data/plantations.api';
import { PlanningApi } from '../../planning/data/planning.api';
import { buildDepartmentView, type BreakdownRow } from '../../reporting/data/department-analysis';
import { ReportingApi } from '../../reporting/data/reporting.api';
import type { NationalReport } from '../../reporting/data/synthesis';
import type { AnnualPlan } from '../../planning/data/planning.models';
import { RealisationApi } from '../../planning/data/realisation.api';
import type { TechnicianTracking } from '../../planning/data/realisation.models';
import {
  buildDashboard,
  percentSplit,
  type MonthCount,
  type ShareOfThree,
} from '../../planning/data/realisation.dashboard';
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
import {
  lateRows,
  reviewRows,
  sectorProgramRows,
  type SectorProgramRow,
  type LateRow,
  type ReviewRow,
} from '../data/dashboard.sector';
import { nationalView } from '../data/dashboard.national';
import { lateByMonth, ownKpis } from '../data/dashboard.own';
import {
  areaByLot,
  areaByOperator,
  areaBySector,
  totalArea,
  type LotArea,
} from '../data/dashboard.plantations';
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
  readonly delta: number | null;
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
  private readonly injector = inject(Injector);
  /** Référentiel des opérateurs, pour le filtre de l'administrateur (facultatif : absent, la liste de repli sert). */
  private readonly settings = inject(SettingsApi, { optional: true });

  private readonly _status = signal<LoadStatus>('loading');
  private readonly _data = signal<DashboardData | null>(null);
  private readonly _error = signal('');
  private readonly _operator = signal(ALL_OPERATORS);
  private readonly _sector = signal(ALL_SECTORS);
  private readonly _sectors = signal<readonly { code: string; name: string }[]>([]);
  private readonly _period = signal<PeriodId>(DEFAULT_PERIOD);
  /** Activités du planning du chef secteur, mois par mois (prévues et réalisées) ; nul tant qu'elles ne sont pas lues. */
  /** Plantations du secteur (chef secteur), pour la carte « Plantations du secteur » ; vide tant qu'elles ne sont pas lues. */
  private readonly _plantations = signal<readonly Plantation[]>([]);
  private readonly _ownMonths = signal<readonly MonthCount[] | null>(null);
  private readonly _toReview = signal<readonly AnnualPlan[]>([]);
  private readonly _team = signal<readonly TechnicianTracking[]>([]);
  /** Activités prévues en retard, par mois de début (janvier à décembre). */
  private readonly _ownLate = signal<readonly number[]>([]);
  private readonly _ownProgress = signal<{ planned: number; percent: ShareOfThree } | null>(null);
  /** Chef de département : avancement du programme du mois, tous secteurs réunis ; nul tant qu'il n'est pas lu. */
  private readonly _deptProgress = signal<{
    planned: number;
    percent: ShareOfThree;
    month: number;
  } | null>(null);
  /** Chef de département : plannings soumis et retards du mois, par secteur. */
  private readonly _deptSectors = signal<{
    rows: readonly SectorProgramRow[];
    /** Plannings soumis, en attente de décision des chefs secteur. */
    submitted: number;
    families: readonly BreakdownRow[];
  }>({ rows: [], submitted: 0, families: [] });
  /** Administrateur : synthèse nationale du Reporting (programme de l'année, par mois et par opérateur) ; nulle tant qu'elle n'est pas lue. */
  private readonly _national = signal<NationalReport | null>(null);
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
    const shown = all.filter((k) => !unavailable.has(hidden[k.id] ?? ''));
    if (this.organismActivities()) {
      return this.nationalKpis();
    }
    if (this.sectorPlantations()) {
      return [...this.sectorKpis(), ...shown.filter((k) => k.id !== 'visits')];
    }
    if (this.departmentActivities()) {
      return [...this.departmentKpis(), ...shown.filter((k) => k.id !== 'visits')];
    }
    return shown;
  });

  /**
   * Chef secteur : quatre indicateurs de son planning, à la place des visites du secteur, tirés de son planning de l'année, mois par
   * mois (janvier au mois en cours) : taux de réalisation cumulé, activités prévues, réalisées et en retard (cumul). Chacun a
   * sa variation sur le mois précédent et sa tendance, comme les visites.
   */
  /**
   * Chef de département : trois indicateurs de ses secteurs à côté des visites (sans production, planteurs ni hectares du
   * back) : activités en retard du programme de l'année, plannings en attente de décision et superficie encadrée.
   */
  private departmentKpis(): readonly KpiView[] {
    const { rows, submitted } = this._deptSectors();
    const late = rows.reduce((sum, row) => sum + row.late, 0);
    const planned = rows.reduce((sum, row) => sum + row.planned, 0);
    const done = rows.reduce((sum, row) => sum + row.done, 0);
    const year = this.clock.now().getFullYear();
    return [
      {
        id: 'department-rate',
        label: 'Taux de réalisation',
        value: planned > 0 ? formatPercentRounded(done / planned) : '—',
        delta: null,
        icon: 'clipboard',
        tone: 'green',
        trend: [],
        hint: `Programme ${year}, tous secteurs`,
      },
      {
        id: 'department-late',
        label: 'Activités en retard',
        value: formatInteger(late),
        delta: null,
        icon: 'alert',
        tone: late > 0 ? 'red' : 'green',
        trend: [],
        hint: `Programme ${year}, tous secteurs`,
      },
      {
        id: 'department-plans',
        label: 'Plannings à valider',
        value: formatInteger(submitted),
        delta: null,
        icon: 'calendar',
        tone: submitted > 0 ? 'amber' : 'green',
        trend: [],
        hint: 'Soumis aux chefs secteur',
      },
      {
        id: 'department-area',
        label: 'Superficie encadrée',
        value: `${formatDecimal(this.sectorAreaTotals().total)} ha`,
        delta: null,
        icon: 'map',
        tone: 'violet',
        trend: [],
        hint: 'Plantations de vos secteurs',
      },
    ];
  }

  /**
   * Administrateur (sans production, planteurs ni hectares du back) : les quatre cartes du contrôleur ordinaire (taux de
   * réalisation, activités prévues, réalisées, en retard) sur toutes les activités des opérateurs, ou de celui qu'il a choisi.
   */
  private nationalKpis(): readonly KpiView[] {
    const view = this.national();
    return view ? ownKpis(view.months, view.late, this.clock.now().getMonth()) : [];
  }

  private sectorKpis(): readonly KpiView[] {
    return ownKpis(this._ownMonths() ?? [], this._ownLate(), this.clock.now().getMonth());
  }

  /** Production fournie ? Sinon le graphique montre les visites par mois. */
  readonly hasProduction = computed(
    () => !(this._data()?.unavailable ?? []).includes('PRODUCTION'),
  );
  /**
   * Chef secteur sans production : le graphique montre les activités de son propre planning, prévues et réalisées, sur
   * toute l'année (janvier à décembre), et non les visites du secteur ; la période ne s'applique pas.
   */
  /** Administrateur sans production : le dashboard suit le programme des opérateurs (activités), pas les visites. */
  readonly organismActivities = computed(
    () => this.profile().id === 'organisme' && !this.hasProduction(),
  );
  /** Vue nationale limitée à l'opérateur choisi dans la liste (tous par défaut). */
  private readonly national = computed(() => {
    const report = this._national();
    if (!report) {
      return null;
    }
    const acronym = this._operator();
    const id =
      acronym === ALL_OPERATORS
        ? null
        : (report.operators.find((o) => o.acronym === acronym)?.id ?? '');
    return nationalView(report, id);
  });
  /** Avancement du programme de l'année de l'administrateur (réalisées, en retard, restantes, en %). */
  readonly nationalProgress = computed(() => this.national()?.progress ?? null);
  readonly nationalProgressSubheading = computed(() => {
    const progress = this.national()?.progress;
    const year = this.clock.now().getFullYear();
    return progress && progress.planned > 0
      ? `${progress.percent.done} % du programme ${year} réalisé`
      : `Aucune activité au programme ${year}`;
  });
  /** Un opérateur par ligne (taux du programme de l'année, les plus en retard d'abord). */
  readonly nationalOperatorRows = computed(() => this.national()?.operators ?? []);
  /** Superficie par opérateur, limitée à l'opérateur choisi. */
  readonly operatorAreas = computed<readonly LotArea[]>(() => {
    const operator = this._operator();
    return areaByOperator(
      this._plantations().filter((p) => operator === ALL_OPERATORS || p.operator === operator),
    );
  });
  readonly operatorAreaTotals = computed(() => totalArea(this.operatorAreas()));
  /** Le chef secteur voit, à la place de l'anneau des visites, la superficie de son secteur par lot. */
  readonly sectorPlantations = computed(() => this.profile().id === 'secteur');
  /** Avancement du planning du chef secteur (réalisées, en retard, restantes, en %), à la place des échéances. */
  readonly planningProgress = computed(() => this._ownProgress());
  /** Chef de département : carte « Avancement du programme » (réalisées, en retard, restantes de tous ses secteurs, ce mois-ci). */
  readonly departmentProgress = computed(() => this._deptProgress());
  readonly programYear = computed(() => this.clock.now().getFullYear());
  readonly departmentSectorRows = computed(() => this._deptSectors().rows);
  readonly departmentFamilies = computed(() => this._deptSectors().families);
  readonly departmentProgressSubheading = computed(() => {
    const progress = this._deptProgress();
    if (!progress || progress.planned === 0) {
      return 'Aucune activité au programme du mois';
    }
    const month = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(
      new Date(this.clock.now().getFullYear(), progress.month - 1, 1),
    );
    return `${progress.percent.done} % du programme de ${month} réalisé`;
  });
  readonly planningProgressSubheading = computed(() => {
    const year = this.clock.now().getFullYear();
    const progress = this._ownProgress();
    return progress && progress.planned > 0
      ? `${progress.percent.done} % du programme ${year} réalisé`
      : `Aucune activité au programme ${year}`;
  });
  /** Plannings et activités en attente de la décision du chef secteur, par collaborateur. */
  readonly reviewRows = computed<readonly ReviewRow[]>(() => reviewRows(this._toReview()));
  readonly reviewTotal = computed(() => this.reviewRows().reduce((sum, row) => sum + row.count, 0));
  /** Retards par collaborateur (les plus en retard d'abord). */
  readonly lateRows = computed<readonly LateRow[]>(() => lateRows(this._team()));
  readonly lotAreas = computed<readonly LotArea[]>(() => areaByLot(this._plantations()));
  readonly sectorAreas = computed<readonly LotArea[]>(() => areaBySector(this._plantations()));
  readonly sectorAreaTotals = computed(() => totalArea(this.sectorAreas()));
  readonly areaTotals = computed(() => totalArea(this.lotAreas()));

  /** Graphique des activités prévues et réalisées (chef secteur, administrateur) plutôt que des visites ni de la production. */
  readonly ownActivities = computed(
    () => (this.profile().id === 'secteur' && !this.hasProduction()) || this.organismActivities(),
  );
  /** Chef de département sans production : le graphique s'intitule « Activités par mois » (ses données restent celles du tableau de bord). */
  private readonly departmentActivities = computed(
    () => this.profile().id === 'operateur' && !this.hasProduction(),
  );
  readonly chartHeading = computed(() => {
    if (this.hasProduction()) {
      return this.profile().chartHeading;
    }
    return this.ownActivities() || this.departmentActivities()
      ? 'Activités par mois'
      : 'Visites par mois';
  });
  readonly chartSubheading = computed(() => {
    if (this.hasProduction()) {
      return this.profile().chartSubheading;
    }
    if (this.departmentActivities()) {
      return 'Activités validées, prévues et réalisées, sur les derniers mois';
    }
    if (this.organismActivities()) {
      const scope =
        this._operator() === ALL_OPERATORS ? 'tous opérateurs' : `opérateur ${this._operator()}`;
      return `Activités prévues et réalisées au programme ${this.clock.now().getFullYear()}, ${scope}`;
    }
    return this.ownActivities()
      ? `Activités prévues et réalisées au planning ${this.clock.now().getFullYear()}`
      : 'Visites validées, prévues et réalisées, sur les derniers mois';
  });
  readonly chartAriaLabel = computed(() => {
    if (this.hasProduction()) {
      return "Production mensuelle de caoutchouc sec comparée à l'objectif";
    }
    return this.ownActivities() || this.departmentActivities()
      ? 'Activités prévues et réalisées par mois'
      : 'Visites prévues et réalisées par mois';
  });
  readonly chartUnit = computed(() => {
    if (this.hasProduction()) {
      return 't';
    }
    return this.ownActivities() || this.departmentActivities() ? 'activités' : 'visites';
  });

  readonly chartLabels = computed(() => {
    if (this.hasProduction()) {
      return this.window().map((m) => monthShortLabel(m.month));
    }
    return this.ownActivities()
      ? SHORT_MONTHS
      : this.visitWindow().map((m) => monthShortName(m.month));
  });

  readonly chartSeries = computed<readonly AreaSeries[]>(() => {
    if (this.ownActivities()) {
      const months =
        (this.organismActivities() ? this.national()?.months : this._ownMonths()) ??
        SHORT_MONTHS.map((_, i) => ({ month: i + 1, planned: 0, done: 0 }));
      return [
        { name: 'Prévues', tone: 'violet', values: months.map((m) => m.planned) },
        { name: 'Réalisées', tone: 'green', values: months.map((m) => m.done) },
      ];
    }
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

  /** Plantations du secteur du chef secteur (le serveur limite la liste à son périmètre). */
  private loadPlantations(): void {
    this.injector
      .get(PlantationsApi)
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this._plantations.set(list), error: () => undefined });
  }

  /** Administrateur : synthèse nationale de l'année (une lecture par mois, comme le Reporting national). */
  private loadNational(): void {
    this.injector
      .get(ReportingApi)
      .national()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => this._national.set(report),
        error: () => this._national.set(null),
      });
  }

  /** Planning du chef secteur : ses activités de l'année, prévues et réalisées par mois. */
  private loadOwnMonths(): void {
    const now = this.clock.now();
    const pad = (n: number): string => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    this.injector
      .get(RealisationApi)
      .tracking(now.getFullYear())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tracking) => {
          const board = buildDashboard(tracking.activities, today);
          this._ownMonths.set(board.months);
          this._ownLate.set(lateByMonth(board));
          this._ownProgress.set({ planned: board.planned, percent: board.percent });
        },
        error: () => {
          this._ownMonths.set(null);
          this._ownLate.set([]);
          this._ownProgress.set(null);
        },
      });
  }

  /** Chef de département : les activités du mois de tous ses secteurs (analyse du Reporting), additionnées. */
  private loadDepartment(): void {
    const api = this.injector.get(ReportingApi);
    api
      .department()
      .pipe(
        switchMap((report) => {
          const year = report.today.slice(0, 4);
          const month = report.today.slice(0, 7);
          const loads = report.sectors.map((sector) =>
            forkJoin({
              month: api.departmentAnalysis(sector.id, month),
              year: api.departmentAnalysis(sector.id, `${year}-01`, `${year}-12`),
            }).pipe(map((a) => ({ id: sector.id, label: sector.name, ...a }))),
          );
          return (loads.length > 0 ? forkJoin(loads) : of([])).pipe(
            map((sectors) => {
              const view = buildDepartmentView(
                sectors.map((s) => ({ id: s.id, label: s.label, analysis: s.month })),
              );
              return {
                month: Number(month.slice(5, 7)),
                view,
                families: view.families,
                submitted: report.sectors.reduce((sum, s) => sum + s.plans.submitted, 0),
                rows: sectorProgramRows(
                  sectors.map((s) => ({ id: s.id, label: s.label, analysis: s.year })),
                ),
              };
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ month, view, rows, families, submitted }) => {
          this._deptSectors.set({ rows, submitted, families });
          this._deptProgress.set({
            planned: view.total.planned,
            percent: percentSplit(view.total.done, view.total.late, view.total.remaining),
            month,
          });
        },
        error: () => {
          this._deptProgress.set(null);
          this._deptSectors.set({ rows: [], submitted: 0, families: [] });
        },
      });
  }

  /** Équipe du chef secteur : plannings à valider et retards de chaque collaborateur. */
  private loadTeam(): void {
    const year = this.clock.now().getFullYear();
    this.injector
      .get(PlanningApi)
      .toReview(year)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (plans) => this._toReview.set(plans), error: () => undefined });
    this.injector
      .get(RealisationApi)
      .team(year)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (team) => this._team.set(team), error: () => undefined });
  }

  /** Délai minimal entre deux relectures silencieuses (un retour de focus ne doit pas multiplier les appels). */
  private static readonly REFRESH_MIN_MS = 5000;
  private lastLoadAt = 0;

  /**
   * Relit les données sans repasser par l'état « chargement » (pas de squelettes qui clignotent) : appelée quand la
   * fenêtre reprend le focus. Un échec garde l'affichage actuel. Sans effet pendant un chargement ou juste après un autre.
   */
  refresh(): void {
    const now = this.clock.now().getTime();
    if (this._status() !== 'ready' || now - this.lastLoadAt < DashboardStore.REFRESH_MIN_MS) {
      return;
    }
    this.lastLoadAt = now;
    if (this.profile().id === 'secteur') {
      this.loadOwnMonths();
      this.loadPlantations();
      this.loadTeam();
    }
    if (this.profile().id === 'organisme') {
      this.loadPlantations();
    }
    if (this.profile().id === 'operateur') {
      this.loadPlantations();
      this.loadDepartment();
    }
    this.api
      .load(this.scope())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this._data.set(data);
          if (data.sectors) {
            this._sectors.set(data.sectors);
          }
          if (this.organismActivities()) {
            this.loadNational();
          }
        },
        error: () => undefined,
      });
  }

  load(): void {
    this.lastLoadAt = this.clock.now().getTime();
    if (this.profile().id === 'secteur') {
      this.loadOwnMonths();
      this.loadPlantations();
      this.loadTeam();
    }
    if (this.profile().id === 'organisme') {
      this.loadPlantations();
    }
    if (this.profile().id === 'operateur') {
      this.loadPlantations();
      this.loadDepartment();
    }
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
          if (this.organismActivities()) {
            this.loadNational();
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
    // Le programme national est déjà lu : le choix de l'opérateur ne fait que filtrer, sans relire une synthèse par mois.
    if (!this.organismActivities()) {
      this.load();
    }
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
