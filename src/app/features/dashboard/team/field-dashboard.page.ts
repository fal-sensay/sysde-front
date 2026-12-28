import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { CHART_COLOR_VAR, type ChartTone } from '@shared/models/tone';
import { AreaChartComponent, type AreaSeries } from '@shared/ui/area-chart/area-chart.component';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { KpiCardComponent } from '@shared/ui/kpi-card/kpi-card.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { todayIso } from '@shared/util/dates';
import { SHORT_MONTHS } from '@shared/util/months';

import { RealisationApi } from '../../planning/data/realisation.api';
import {
  buildDashboard,
  type MonthCount,
  type ShareOfThree,
} from '../../planning/data/realisation.dashboard';
import { PlanningStore } from '../../planning/state/planning.store';
import { PlantationsApi } from '../../plantations/data/plantations.api';
import type { Plantation } from '../../plantations/data/plantations.models';
import { SettingsStore } from '../../settings/state/settings.store';
import { lateByMonth, ownKpis } from '../data/dashboard.own';
import { areaByLot, totalArea } from '../data/dashboard.plantations';
import { PlanningProgressComponent } from '../ui/planning-progress.component';
import { SectorPlantationsComponent } from '../ui/sector-plantations.component';
import { FIELD_PROFILES, isFieldPoste } from './field.data';

/**
 * Dashboard d'un poste de terrain (MO, FS, CF, CO, ES), calqué sur celui du chef secteur : les quatre cartes du haut
 * suivent ses propres activités (taux de réalisation, prévues, réalisées, en retard), puis « Activités par mois »,
 * « Avancement du planning » et les plantations de son périmètre (section, lot ou secteur selon le poste).
 */
@Component({
  selector: 'sysde-field-dashboard',
  imports: [
    RouterLink,
    AreaChartComponent,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    IconComponent,
    KpiCardComponent,
    PageHeaderComponent,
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
            @for (kpi of kpis(); track kpi.id) {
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
          <ui-card heading="Activités par mois" [subheading]="chartSubheading()">
            <ui-area-chart
              ariaLabel="Activités prévues et réalisées par mois"
              unit="activités"
              [minTop]="4"
              [labels]="monthLabels"
              [series]="chartSeries()"
            />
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
          </ui-card>

          <div class="side">
            <ui-card heading="Avancement du planning" [subheading]="progressSubheading()">
              @if (currentUser.canReport()) {
                <a cardActions ui-button variant="ghost" class="card-link" routerLink="/reporting"
                  >Voir tout</a
                >
              }
              <sysde-planning-progress
                [percent]="progress()?.percent ?? { done: 0, late: 0, remaining: 0 }"
                [planned]="progress()?.planned ?? 0"
              />
            </ui-card>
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
          </div>
        </div>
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

  protected readonly profile = computed(() => {
    const poste = this.currentUser.user().poste;
    return FIELD_PROFILES[isFieldPoste(poste) ? poste : 'MO'];
  });

  /** Section pour qui est affecté à des sections, secteur pour l'équipe spéciale, lot pour les autres. */
  protected readonly plantationsHeading = computed(() =>
    this.currentUser.isSectionScoped()
      ? 'Plantations de la section'
      : this.currentUser.isSpecialTeam()
        ? 'Plantations du secteur'
        : 'Plantations du lot',
  );

  private readonly months = signal<readonly MonthCount[]>([]);
  private readonly late = signal<readonly number[]>([]);
  protected readonly progress = signal<{ planned: number; percent: ShareOfThree } | null>(null);
  /** Plantations de son périmètre (le serveur limite la liste à son affectation). */
  private readonly plantations = signal<readonly Plantation[]>([]);
  protected readonly lotAreas = computed(() => areaByLot(this.plantations()));
  protected readonly areaTotals = computed(() => totalArea(this.lotAreas()));

  protected readonly kpis = computed(() =>
    ownKpis(this.months(), this.late(), Number(this.today.slice(5, 7)) - 1),
  );
  protected readonly chartSubheading = computed(
    () => `Activités prévues et réalisées au planning ${this.store.year()}`,
  );
  protected readonly colorOf = (tone: ChartTone): string => CHART_COLOR_VAR[tone];
  protected readonly chartSeries = computed<readonly AreaSeries[]>(() => [
    { name: 'Prévues', tone: 'violet', values: this.months().map((m) => m.planned) },
    { name: 'Réalisées', tone: 'green', values: this.months().map((m) => m.done) },
  ]);
  protected readonly progressSubheading = computed(() => {
    const progress = this.progress();
    return progress && progress.planned > 0
      ? `${progress.percent.done} % du programme ${this.store.year()} réalisé`
      : `Aucune activité au programme ${this.store.year()}`;
  });

  constructor() {
    this.settings.load();
    this.store.load();
    this.plantationsApi
      .list()
      .pipe(takeUntilDestroyed())
      .subscribe({ next: (list) => this.plantations.set(list), error: () => undefined });
    this.realisations
      .tracking(Number(this.today.slice(0, 4)))
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (tracking) => {
          const board = buildDashboard(tracking.activities, this.today);
          this.months.set(board.months);
          this.late.set(lateByMonth(board));
          this.progress.set({ planned: board.planned, percent: board.percent });
        },
        error: () => undefined, // sans le suivi, les cartes restent à zéro
      });
  }

  protected reload(): void {
    this.settings.load();
    this.store.load();
  }
}
