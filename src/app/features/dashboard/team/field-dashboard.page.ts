import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { CHART_COLOR_VAR, type ChartTone } from '@shared/models/tone';
import { AreaChartComponent, type AreaSeries } from '@shared/ui/area-chart/area-chart.component';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DeadlineItemComponent } from '@shared/ui/deadline-item/deadline-item.component';
import { DonutComponent, type DonutSlice } from '@shared/ui/donut/donut.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { KpiCardComponent } from '@shared/ui/kpi-card/kpi-card.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { todayIso } from '@shared/util/dates';
import { formatDate, formatPercentRounded } from '@shared/util/format';
import { SHORT_MONTHS } from '@shared/util/months';

import { ACTIVITY_CATEGORIES } from '../../settings/data/settings.constants';
import type { ActivityCategory } from '../../settings/data/settings.models';
import { SettingsStore } from '../../settings/state/settings.store';
import { planStatusView } from '../../planning/data/planning.rules';
import { RealisationApi } from '../../planning/data/realisation.api';
import {
  buildDashboard,
  type MonthCount,
  type ShareOfThree,
} from '../../planning/data/realisation.dashboard';
import { PlanningProgressComponent } from '../ui/planning-progress.component';
import { PlanningStore } from '../../planning/state/planning.store';
import { PlanObjectives } from '../../planning/ui/plan-objectives.component';
import { lateByMonth, ownKpis } from '../data/dashboard.own';
import { areaByLot, totalArea } from '../data/dashboard.plantations';
import { SectorPlantationsComponent } from '../ui/sector-plantations.component';
import { PlantationsApi } from '../../plantations/data/plantations.api';
import type { Plantation } from '../../plantations/data/plantations.models';
import {
  FIELD_PROFILES,
  daysPerCategory,
  daysPerMonth,
  daysUntil,
  inMonth,
  isFieldPoste,
  objectiveRate,
  upcoming,
} from './field.data';

const CATEGORY_TONE = { FORMATION: 'green', VISITE: 'violet', RENCONTRE: 'mint' } as const;

/**
 * Dashboard d'un poste de terrain (MO, FS, CF, CO, ES) : état du planning annuel, activités du
 * mois, prochaines activités, objectifs annuels et règles d'encadrement du poste.
 */
@Component({
  selector: 'sysde-field-dashboard',
  imports: [
    RouterLink,
    AreaChartComponent,
    ButtonComponent,
    CardComponent,
    DeadlineItemComponent,
    DonutComponent,
    EmptyStateComponent,
    IconComponent,
    KpiCardComponent,
    PageHeaderComponent,
    PlanObjectives,
    PlanningProgressComponent,
    SectorPlantationsComponent,
    SkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top">
      <ui-page-header [title]="profile().title" [subtitle]="profile().subtitle">
        <a ui-button variant="primary" routerLink="/planning">
          <ui-icon name="calendar" />
          Mon planning
        </a>
      </ui-page-header>
      @switch (store.status()) {
        @case ('loading') {
          <div class="kpis" aria-busy="true" aria-label="Chargement des indicateurs">
            @for (i of skeletons; track i) {
              <ui-card><ui-skeleton height="112px" /></ui-card>
            }
          </div>
        }
        @case ('ready') {
          <section class="kpis" aria-label="Indicateurs clés">
            @if (ownKpiViews().length > 0) {
              @for (kpi of ownKpiViews(); track kpi.id) {
                <ui-kpi-card
                  [label]="kpi.label"
                  [value]="kpi.value"
                  [delta]="kpi.delta"
                  [icon]="kpi.icon"
                  [tone]="kpi.tone"
                  [trend]="kpi.trend"
                  [hint]="kpi.hint"
                />
              }
            } @else {
              <ui-kpi-card
                label="Statut du planning"
                [value]="status().label"
                icon="clipboard"
                [tone]="status().tone"
                [hint]="'Planning ' + store.year()"
              />
              <ui-kpi-card
                label="Activités ce mois-ci"
                [value]="'' + monthLines().length"
                icon="calendar"
                [hint]="monthHint()"
              />
              <ui-kpi-card
                label="Prochaine activité"
                [value]="nextValue()"
                icon="clock"
                [hint]="nextHint()"
              />
              <ui-kpi-card
                label="Objectifs annuels"
                [value]="rateValue()"
                icon="chart"
                [hint]="rateHint()"
              />
            }
          </section>
        }
      }
    </div>

    @switch (store.status()) {
      @case ('loading') {
        <div class="lower">
          <ui-card><ui-skeleton height="340px" /></ui-card>
          <ui-card><ui-skeleton height="340px" /></ui-card>
        </div>
      }
      @case ('error') {
        <ui-card>
          <ui-empty-state
            icon="alert"
            tone="red"
            title="Impossible de charger le tableau de bord"
            [description]="store.error()"
          >
            <button ui-button variant="primary" type="button" (click)="reload()">
              <ui-icon name="refresh" />
              Réessayer
            </button>
          </ui-empty-state>
        </ui-card>
      }
      @case ('ready') {
        <div class="lower">
          <ui-card [heading]="chartHeading()" [subheading]="chartSubheading()">
            <ui-area-chart
              [ariaLabel]="chartAriaLabel()"
              [unit]="ownPlanning() ? 'activités' : 'j'"
              [minTop]="4"
              [labels]="monthLabels"
              [series]="chartSeries()"
            />
            @if (ownPlanning()) {
              <ul class="chart-legend" aria-label="Légende du graphique">
                @for (serie of chartSeries(); track serie.name) {
                  <li>
                    <span
                      class="chart-legend__swatch"
                      [style.background]="colorOf(serie.tone)"
                    ></span>
                    {{ serie.name }}
                  </li>
                }
              </ul>
            }
          </ui-card>

          <div class="side">
            @if (ownPlanning()) {
              <ui-card heading="Avancement du planning" [subheading]="progressSubheading()">
                @if (currentUser.canReport()) {
                  <a cardActions ui-button variant="ghost" class="card-link" routerLink="/reporting"
                    >Voir tout</a
                  >
                }
                <sysde-planning-progress
                  [percent]="ownProgress()?.percent ?? { done: 0, late: 0, remaining: 0 }"
                  [planned]="ownProgress()?.planned ?? 0"
                />
              </ui-card>
            } @else {
              <ui-card heading="Répartition par catégorie" subheading="Jours d'activité prévus">
                <ui-donut
                  ariaLabel="Répartition des jours d'activité prévus par catégorie"
                  caption="jours"
                  [slices]="slices()"
                />
              </ui-card>
            }
            @if (ownPlanning()) {
              <ui-card
                [heading]="plantationsHeading()"
                [subheading]="
                  currentUser.isSectionScoped()
                    ? 'Superficie de la section (ha)'
                    : 'Superficie par lot (ha)'
                "
              >
                <a cardActions ui-button variant="ghost" class="card-link" routerLink="/plantations"
                  >Voir tout</a
                >
                <sysde-sector-plantations [lots]="lotAreas()" [totals]="areaTotals()" />
              </ui-card>
            }
          </div>
        </div>

        @if (!ownPlanning()) {
          <div class="lower">
            <ui-card heading="Prochaines activités" subheading="En cours ou à venir">
              @for (line of next(); track line.id) {
                <ui-deadline-item
                  [title]="store.activityLabel(line.activityId)"
                  [meta]="line.place"
                  [date]="line.date"
                  [daysLeft]="daysUntil(line)"
                  icon="calendar"
                />
              } @empty {
                <ui-empty-state
                  icon="calendar"
                  title="Aucune activité à venir"
                  description="Élaborez votre planning pour voir vos prochaines activités."
                />
              }
            </ui-card>

            <div class="side">
              @if (store.objectives().length > 0) {
                <sysde-plan-objectives [objectives]="store.objectives()" />
              }
              <ui-card heading="Règles d'encadrement" [subheading]="posteLabel()">
                <ul class="rules">
                  @for (rule of profile().rules; track rule) {
                    <li>{{ rule }}</li>
                  }
                </ul>
              </ui-card>
            </div>
          </div>
        }
      }
    }
  `,
  styleUrl: '../dashboard.page.scss',
  styles: `
    // Large écran : le titre et les indicateurs restent figés sous la barre d'outils quand on défile ; le fond opaque
    // cache ce qui passe dessous, et la marge négative garde l'espacement d'origine.
    .top {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    @media (min-width: 1181px) {
      .top {
        position: sticky;
        top: var(--app-bar-height, 63px);
        z-index: 10;
        margin-block: -12px;
        padding-block: 12px;
        background: var(--canvas);
      }
    }

    .rules {
      display: grid;
      gap: 10px;
      margin: 0;
      padding-left: 18px;
      list-style: disc;
      font-size: 13.5px;
      line-height: 1.5;
    }
  `,
})
export class FieldDashboardPage {
  protected readonly store = inject(PlanningStore);
  private readonly settings = inject(SettingsStore);
  protected readonly currentUser = inject(CurrentUser);
  private readonly realisations = inject(RealisationApi);
  private readonly plantationsApi = inject(PlantationsApi);

  protected readonly skeletons = [0, 1, 2, 3];
  protected readonly monthLabels = SHORT_MONTHS;
  protected readonly today = todayIso(new Date());
  protected readonly formatPercentRounded = formatPercentRounded;

  protected readonly profile = computed(() => {
    const poste = this.currentUser.user().poste;
    return FIELD_PROFILES[isFieldPoste(poste) ? poste : 'MO'];
  });
  protected readonly posteLabel = computed(() => this.currentUser.user().role);
  protected readonly status = computed(() => {
    const plan = this.store.plan();
    return planStatusView(plan ?? { status: 'BROUILLON' });
  });

  protected readonly monthLines = computed(() =>
    inMonth(this.store.draft(), this.store.year(), Number(this.today.slice(5, 7))),
  );
  protected readonly monthHint = computed(() => {
    const days = daysPerMonth(this.monthLines(), this.store.year())[
      Number(this.today.slice(5, 7)) - 1
    ];
    return `${days ?? 0} jour${(days ?? 0) > 1 ? 's' : ''} d'activité`;
  });
  protected readonly next = computed(() => upcoming(this.store.draft(), this.today, 5));
  protected readonly nextValue = computed(() => {
    const first = this.next()[0];
    return first ? formatDate(first.date) : '—';
  });
  protected readonly nextHint = computed(() => {
    const first = this.next()[0];
    return first ? this.store.activityLabel(first.activityId) : 'Rien de prévu';
  });
  protected readonly rate = computed(() => objectiveRate(this.store.objectives()));
  protected readonly rateValue = computed(() => {
    const rate = this.rate();
    return rate === null ? '—' : formatPercentRounded(rate);
  });
  protected readonly rateHint = computed(() => {
    const objectives = this.store.objectives();
    if (objectives.length === 0) {
      return 'Aucun objectif annuel défini pour votre poste';
    }
    const planned = objectives.reduce((sum, o) => sum + Math.min(o.planned, o.target), 0);
    const target = objectives.reduce((sum, o) => sum + o.target, 0);
    return `${planned} séances prévues sur ${target}`;
  });

  /**
   * Contrôleurs de saignée et ordinaire, moniteur, formateur, équipe spéciale : cartes, graphique (activités prévues et réalisées chaque mois) et avancement
   * portent sur leurs propres activités, comme pour le chef secteur ; ils n'ont ni prochaines activités, ni objectifs
   * annuels, ni reste à programmer, ni règles d'encadrement. Les autres postes gardent les jours d'activité prévus.
   */
  /** Section pour qui est affecté à des sections, secteur pour l'équipe spéciale, lot pour les autres. */
  protected readonly plantationsHeading = computed(() =>
    this.currentUser.isSectionScoped()
      ? 'Plantations de la section'
      : this.currentUser.isSpecialTeam()
        ? 'Plantations du secteur'
        : 'Plantations du lot',
  );
  protected readonly ownPlanning = computed(
    () =>
      this.currentUser.isTappingController() ||
      this.currentUser.isOrdinaryController() ||
      this.currentUser.isMonitor() ||
      this.currentUser.isTrainer() ||
      this.currentUser.isSpecialTeam(),
  );
  protected readonly chartHeading = computed(() =>
    this.ownPlanning() ? 'Activités par mois' : "Jours d'activité par mois",
  );
  protected readonly chartSubheading = computed(() =>
    this.ownPlanning()
      ? `Activités prévues et réalisées au planning ${this.store.year()}`
      : `Planning ${this.store.year()} : jours où une activité est prévue`,
  );
  protected readonly chartAriaLabel = computed(() =>
    this.ownPlanning()
      ? 'Activités prévues et réalisées par mois'
      : "Nombre de jours d'activité prévus chaque mois",
  );
  protected readonly colorOf = (tone: ChartTone): string => CHART_COLOR_VAR[tone];
  protected readonly chartSeries = computed<readonly AreaSeries[]>(() =>
    this.ownPlanning()
      ? [
          { name: 'Prévues', tone: 'violet', values: this.ownMonths().map((m) => m.planned) },
          { name: 'Réalisées', tone: 'green', values: this.ownMonths().map((m) => m.done) },
        ]
      : [
          {
            name: "Jours d'activité",
            tone: 'green',
            values: daysPerMonth(this.store.draft(), this.store.year()),
          },
        ],
  );
  protected readonly slices = computed<readonly DonutSlice[]>(() => {
    const totals = daysPerCategory(this.store.draft(), (id) => this.store.categoryOf(id));
    return ACTIVITY_CATEGORIES.map((c: { code: ActivityCategory; label: string }) => ({
      name: c.label,
      value: totals[c.code],
      tone: CATEGORY_TONE[c.code],
    }));
  });

  /**
   * Contrôleur de saignée : les quatre cartes du haut suivent ses propres activités (taux de réalisation, prévues,
   * réalisées, en retard), comme le chef secteur ; les autres postes de terrain gardent les cartes du planning.
   */
  private readonly ownMonths = signal<readonly MonthCount[]>([]);
  private readonly ownLate = signal<readonly number[]>([]);
  /** Plantations de ses lots (le serveur limite la liste à son affectation). */
  private readonly plantations = signal<readonly Plantation[]>([]);
  protected readonly lotAreas = computed(() => areaByLot(this.plantations()));
  protected readonly areaTotals = computed(() => totalArea(this.lotAreas()));
  protected readonly ownProgress = signal<{ planned: number; percent: ShareOfThree } | null>(null);
  protected readonly progressSubheading = computed(() => {
    const progress = this.ownProgress();
    return progress && progress.planned > 0
      ? `${progress.percent.done} % du programme ${this.store.year()} réalisé`
      : `Aucune activité au programme ${this.store.year()}`;
  });
  protected readonly ownKpiViews = computed(() =>
    this.ownPlanning()
      ? ownKpis(this.ownMonths(), this.ownLate(), Number(this.today.slice(5, 7)) - 1)
      : [],
  );

  constructor() {
    this.settings.load();
    this.store.load();
    if (this.ownPlanning()) {
      this.plantationsApi
        .list()
        .pipe(takeUntilDestroyed())
        .subscribe({ next: (list) => this.plantations.set(list), error: () => undefined });
    }
    if (this.ownPlanning()) {
      this.realisations
        .tracking(Number(this.today.slice(0, 4)))
        .pipe(takeUntilDestroyed())
        .subscribe({
          next: (tracking) => {
            const board = buildDashboard(tracking.activities, this.today);
            this.ownMonths.set(board.months);
            this.ownLate.set(lateByMonth(board));
            this.ownProgress.set({ planned: board.planned, percent: board.percent });
          },
          error: () => undefined, // sans le suivi, les cartes du planning restent affichées
        });
    }
  }

  protected daysUntil(line: { date: string }): number {
    return daysUntil(line, this.today);
  }

  protected reload(): void {
    this.settings.load();
    this.store.load();
  }
}
