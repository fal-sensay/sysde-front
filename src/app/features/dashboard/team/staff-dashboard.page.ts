import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { AreaChartComponent } from '@shared/ui/area-chart/area-chart.component';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DonutComponent, type DonutSlice } from '@shared/ui/donut/donut.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { KpiCardComponent } from '@shared/ui/kpi-card/kpi-card.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import { formatPercentRounded } from '@shared/util/format';
import { SHORT_MONTHS } from '@shared/util/months';

import { PlanningApi } from '../../planning/data/planning.api';
import type { AnnualPlan } from '../../planning/data/planning.models';
import { ownerOf } from '../../planning/data/plan-owner';
import { rosterStatusOf } from '../../planning/data/planning.rules';
import { ROSTER_STATUS } from '../../planning/data/roster';
import { POSTE_LABEL } from '../../settings/data/settings.constants';
import { SettingsStore } from '../../settings/state/settings.store';
import { daysPerMonth } from './field.data';
import { coverageByPoste, countByStatus, toHandle, type StaffEntry } from './staff.data';

const POSTE_ORDER = ['MO', 'CO', 'CF', 'FS', 'ES', 'CS'] as const;

/**
 * Dashboard de la secrétaire, calqué sur celui du contrôleur ordinaire mais sans activité propre : ce qu'il lui reste
 * à saisir, à corriger ou à soumettre pour son secteur, l'avancement des plannings par statut et par poste, et la
 * charge de l'équipe sur l'année.
 */
@Component({
  selector: 'sysde-staff-dashboard',
  imports: [
    RouterLink,
    AreaChartComponent,
    ButtonComponent,
    CardComponent,
    DonutComponent,
    EmptyStateComponent,
    IconComponent,
    KpiCardComponent,
    PageHeaderComponent,
    SkeletonComponent,
    StatusPillComponent,
  ],

  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top">
      <ui-page-header
        title="Dashboard de la secrétaire"
        [subtitle]="
          currentUser.sectorLabel() ||
          'Plannings annuels de l’équipe de votre secteur : à saisir, à corriger, à soumettre.'
        "
      >
        <a ui-button variant="primary" routerLink="/planning/equipe">
          <ui-icon name="calendar" />
          Plannings de l'équipe
        </a>
      </ui-page-header>

      @if (status() === 'loading') {
        <div class="kpis" aria-busy="true" aria-label="Chargement des indicateurs">
          @for (i of skeletons; track i) {
            <ui-card><ui-skeleton height="112px" /></ui-card>
          }
        </div>
      } @else if (status() === 'ready') {
        <section class="kpis" aria-label="Indicateurs clés">
          <ui-kpi-card
            label="Taux de remise"
            [value]="sentValue()"
            icon="check"
            [hint]="sentCount() + ' plannings soumis ou validés sur ' + entries().length"
          />
          <ui-kpi-card
            label="À saisir ou compléter"
            [value]="'' + toFill()"
            icon="clipboard"
            [tone]="toFill() > 0 ? 'amber' : 'green'"
            [hint]="counts().NONE + ' sans activité · ' + counts().DRAFT + ' en brouillon'"
          />
          <ui-kpi-card
            label="À corriger"
            [value]="'' + counts().REJECTED"
            icon="alert"
            [tone]="counts().REJECTED > 0 ? 'red' : 'green'"
            hint="Rejetés par le chef secteur"
          />
          <ui-kpi-card
            label="En attente du chef secteur"
            [value]="'' + counts().SENT"
            icon="clock"
            tone="violet"
            hint="Soumis, à valider"
          />
        </section>
      }
    </div>

    @switch (status()) {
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
            [description]="error()"
          >
            <button ui-button variant="primary" type="button" (click)="load()">
              <ui-icon name="refresh" />
              Réessayer
            </button>
          </ui-empty-state>
        </ui-card>
      }
      @default {
        <div class="lower">
          <div class="main">
            <ui-card
              heading="Charge de l'équipe par mois"
              [subheading]="'Planning ' + year + ' : jours d’activité cumulés de l’équipe'"
            >
              <ui-area-chart
                ariaLabel="Nombre de jours d'activité prévus chaque mois pour l'ensemble de l'équipe"
                unit="j"
                [minTop]="4"
                [labels]="monthLabels"
                [series]="chartSeries()"
              />
            </ui-card>

            <ui-card heading="Plannings à traiter" subheading="Rejetés d'abord, puis à saisir">
              @for (row of handle(); track row.userId) {
                <div class="row">
                  <span class="avatar" aria-hidden="true">{{ row.initials }}</span>
                  <div class="who">
                    <p class="name">{{ row.name }}</p>
                    <p class="meta">
                      {{ posteLabel(row.poste) }} · {{ row.lines.length }} activité{{
                        row.lines.length > 1 ? 's' : ''
                      }}
                    </p>
                  </div>
                  <ui-status-pill [tone]="statuses[row.status].tone">{{
                    statuses[row.status].label
                  }}</ui-status-pill>
                  <a
                    ui-button
                    variant="secondary"
                    [routerLink]="['/planning/equipe', row.userId]"
                    [attr.aria-label]="statuses[row.status].action + ' le planning de ' + row.name"
                  >
                    {{ statuses[row.status].action }}
                  </a>
                </div>
              } @empty {
                <ui-empty-state
                  icon="check"
                  title="Rien à traiter"
                  description="Tous les plannings de l'équipe sont soumis ou validés."
                />
              }
              @if (handleMore() > 0) {
                <p class="more">
                  {{ handleMore() }} autre{{ handleMore() > 1 ? 's' : '' }} planning{{
                    handleMore() > 1 ? 's' : ''
                  }}
                  à traiter —
                  <a routerLink="/planning/equipe">voir toute l'équipe</a>
                </p>
              }
            </ui-card>
          </div>

          <div class="side">
            <ui-card heading="Avancement des plannings" [subheading]="progressSubheading()">
              <a
                cardActions
                ui-button
                variant="ghost"
                class="card-link"
                routerLink="/planning/equipe"
                >Voir tout</a
              >
              <ui-donut
                ariaLabel="Répartition des plannings de l'équipe par statut"
                caption="collaborateurs"
                [showValues]="true"
                [slices]="slices()"
              />
            </ui-card>
            <ui-card heading="Remise par poste" subheading="Plannings soumis ou validés">
              <ul class="coverage">
                @for (item of coverage(); track item.poste) {
                  <li>
                    <span class="name">{{ posteLabel(item.poste) }}</span>
                    <span class="meter" aria-hidden="true">
                      <i [style.width.%]="(item.sent / item.total) * 100"></i>
                    </span>
                    <ui-status-pill [tone]="item.sent >= item.total ? 'green' : 'amber'">
                      {{ item.sent }} / {{ item.total }}
                    </ui-status-pill>
                  </li>
                } @empty {
                  <li class="none">Aucun collaborateur dans votre secteur.</li>
                }
              </ul>
            </ui-card>
          </div>
        </div>
      }
    }
  `,
  styleUrl: '../dashboard.page.scss',
  styles: `
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 0;
      border-top: 1px solid var(--line);
    }
    .avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--green-100);
      color: var(--green-ink);
      font-size: 12px;
      font-weight: 700;
    }
    .who {
      flex: 1;
      min-width: 0;
    }
    .name {
      font-size: 14px;
      font-weight: 600;
    }
    .meta {
      margin-top: 2px;
      font-size: 12.5px;
      color: var(--ink-500);
    }
    .more {
      margin: 0;
      padding: 12px 0 0;
      border-top: 1px solid var(--line);
      color: var(--ink-500);
      font-size: 13px;

      a {
        color: var(--green-ink);
        font-weight: 600;
      }
    }
    .coverage {
      display: grid;
      gap: 12px;
      margin: 14px 0 0;
      padding: 0;
      list-style: none;

      li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(50px, 90px) auto;
        align-items: center;
        gap: 12px;
        font-size: 13.5px;
      }
      .none {
        display: block;
        color: var(--ink-500);
      }
    }
    // Survol d'une ligne : sa barre s'épaissit, les autres s'estompent (comme les barres des autres dashboards).
    .coverage li {
      transition: opacity 0.25s var(--ease);
    }
    .coverage:hover li {
      opacity: 0.45;
    }
    .coverage:hover li:hover {
      opacity: 1;
    }
    .coverage li:hover .meter {
      height: 10px;
    }
    .meter {
      height: 6px;
      transition: height 0.25s var(--ease);
      overflow: hidden;
      border-radius: 999px;
      background: var(--neutral-100);

      i {
        display: block;
        height: 100%;
        background: var(--green-600);
      }
    }
  `,
})
export class StaffDashboardPage {
  protected readonly currentUser = inject(CurrentUser);
  private readonly settings = inject(SettingsStore);
  private readonly planning = inject(PlanningApi);

  protected readonly year = new Date().getFullYear();
  protected readonly skeletons = [0, 1, 2, 3];
  protected readonly monthLabels = SHORT_MONTHS;
  protected readonly statuses = ROSTER_STATUS;

  private readonly plans = signal<readonly AnnualPlan[]>([]);
  private readonly planStatus = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');

  protected readonly status = computed(() => {
    if (this.planStatus() === 'error' || this.settings.status() === 'error') {
      return 'error';
    }
    return this.planStatus() === 'ready' && this.settings.status() === 'ready'
      ? 'ready'
      : 'loading';
  });

  protected readonly entries = computed<readonly StaffEntry[]>(() =>
    this.plans().flatMap((plan) => {
      const user = ownerOf(plan, this.settings.users.items());
      if (!user) {
        return [];
      }
      return [
        {
          userId: user.id,
          name: `${user.lastName} ${user.firstName}`,
          initials: `${user.lastName.charAt(0)}${user.firstName.charAt(0)}`.toUpperCase(),
          poste: user.poste,
          status: rosterStatusOf(plan),
          lines: plan.lines,
        },
      ];
    }),
  );
  protected readonly counts = computed(() => countByStatus(this.entries()));
  protected readonly toFill = computed(() => this.counts().NONE + this.counts().DRAFT);
  /** Plannings remis : soumis ou validés. */
  protected readonly sentCount = computed(() => this.counts().SENT + this.counts().OK);
  protected readonly sentValue = computed(() => {
    const total = this.entries().length;
    return total === 0 ? '—' : formatPercentRounded(this.sentCount() / total);
  });
  protected readonly slices = computed<readonly DonutSlice[]>(() => [
    { name: 'Validés', value: this.counts().OK, tone: 'green' },
    { name: 'Soumis', value: this.counts().SENT, tone: 'violet' },
    { name: 'Rejetés', value: this.counts().REJECTED, tone: 'red' },
    { name: 'Brouillons', value: this.counts().DRAFT, tone: 'amber' },
    { name: 'Sans planning', value: this.counts().NONE, tone: 'neutral' },
  ]);
  protected readonly progressSubheading = computed(() => {
    const total = this.entries().length;
    return total === 0
      ? 'Aucun collaborateur dans votre secteur'
      : `${formatPercentRounded(this.counts().OK / total)} des plannings validés`;
  });

  private readonly allToHandle = computed(() => toHandle(this.entries()));
  protected readonly handle = computed(() => this.allToHandle().slice(0, 6));
  protected readonly handleMore = computed(() => Math.max(0, this.allToHandle().length - 6));
  protected readonly coverage = computed(() => coverageByPoste(this.entries(), POSTE_ORDER));
  protected readonly chartSeries = computed(() => [
    {
      name: "Jours d'activité",
      tone: 'green' as const,
      values: daysPerMonth(
        this.entries().flatMap((e) => e.lines),
        this.year,
      ),
    },
  ]);

  constructor() {
    this.load();
  }

  protected posteLabel(poste: string): string {
    return POSTE_LABEL[poste as keyof typeof POSTE_LABEL] ?? poste;
  }

  protected load(): void {
    this.settings.load();
    this.planStatus.set('loading');
    this.planning.team(this.year).subscribe({
      next: (plans) => {
        this.plans.set(plans);
        this.planStatus.set('ready');
      },
      error: (error: unknown) => {
        this.error.set(toApiError(error).message);
        this.planStatus.set('error');
      },
    });
  }
}
