import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import type { Tone } from '@shared/models/tone';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconTileComponent } from '@shared/ui/icon-tile/icon-tile.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import type { IconName } from '@shared/ui/icon/icon.registry';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';

import { ACTIVITY_CATEGORY_LABEL, POSTE_LABEL } from '../../settings/data/settings.constants';
import type { ActivityCategory, Poste } from '../../settings/data/settings.models';
import {
  buildDashboard,
  groupByCategory,
  type ActivityGroup,
  type KpiFilter,
} from '../data/realisation.dashboard';
import type { TechnicianTracking } from '../data/realisation.models';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { initialsOf } from './realisation-team.component';
import {
  RealisationActivityPanel,
  type RealisationActivityPanelData,
} from './realisation-activity.panel';

interface Kpi {
  readonly key: KpiFilter;
  readonly label: string;
  readonly value: number;
  readonly hint: string;
  readonly icon: IconName;
  readonly tone: Tone;
}

const CATEGORY_VIEW: Readonly<Record<string, { readonly icon: IconName; readonly tone: Tone }>> = {
  FORMATION: { icon: 'clipboard', tone: 'violet' },
  VISITE: { icon: 'leaf', tone: 'green' },
  RENCONTRE: { icon: 'users', tone: 'neutral' },
};

const FILTER_TEXT: Readonly<Record<Exclude<KpiFilter, 'all'>, string>> = {
  today: 'tâches du jour',
  late: 'tâches en retard',
  done: 'tâches terminées',
};

/**
 * Tableau de bord d'un technicien, pour le chef secteur : quatre indicateurs (activités au total, tâches du jour,
 * en retard, terminées) qui filtrent les activités classées par catégorie ; chaque activité ouvre son détail.
 */
@Component({
  selector: 'sysde-realisation-dashboard',
  imports: [
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    IconComponent,
    IconTileComponent,
    SkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.status() === 'error') {
      <ui-card>
        <ui-empty-state
          icon="alert"
          tone="red"
          title="Chargement impossible"
          [description]="store.error()"
        >
          <button ui-button variant="primary" type="button" (click)="reload()">Réessayer</button>
        </ui-empty-state>
      </ui-card>
    } @else {
      <section class="head" aria-label="Collaborateur">
        <span class="avatar" aria-hidden="true">{{ initials() }}</span>
        <div class="who">
          <h2>{{ name() }}</h2>
          <p class="meta">
            <span><ui-icon name="user" /> {{ poste() }}</span>
            <span><ui-icon name="calendar" /> Planning {{ planning.year() }}</span>
          </p>
        </div>
        <div class="step">
          <button
            ui-button
            type="button"
            variant="secondary"
            aria-label="Collaborateur précédent"
            [disabled]="!previous()"
            (click)="go.emit(previous()!)"
          >
            <ui-icon name="chevronLeft" />
          </button>
          <button
            ui-button
            type="button"
            variant="secondary"
            aria-label="Collaborateur suivant"
            [disabled]="!next()"
            (click)="go.emit(next()!)"
          >
            <ui-icon name="chevronRight" />
          </button>
        </div>
      </section>

      @if (store.status() === 'loading') {
        <div class="kpis" aria-busy="true" aria-label="Chargement du tableau de bord">
          @for (i of skeletons; track i) {
            <ui-skeleton height="112px" />
          }
        </div>
        <ui-skeleton height="84px" />
        <ui-skeleton height="260px" />
      } @else if (!dash().planned && !dash().spontaneous) {
        <ui-card>
          <ui-empty-state
            icon="calendar"
            title="Aucune activité au planning"
            [description]="
              'Ni activité prévue ni activité spontanée pour ' +
              planning.year() +
              '. Elles apparaîtront ici dès la validation du planning.'
            "
          />
        </ui-card>
      } @else {
        <div class="kpis" role="group" aria-label="Indicateurs du collaborateur">
          @for (k of kpis(); track k.key) {
            <button
              type="button"
              class="kpi"
              [class.zero]="k.value === 0"
              [attr.aria-pressed]="kpi() === k.key"
              (click)="toggle(k.key)"
            >
              <span class="kpi__top">
                {{ k.label }}
                <ui-icon-tile [icon]="k.icon" [tone]="k.tone" />
              </span>
              <span class="kpi__value num">{{ k.value }}</span>
              <span class="kpi__hint">{{ k.hint }}</span>
            </button>
          }
        </div>

        <section class="progress" aria-label="Avancement">
          <header>
            <h3>Avancement du planning {{ planning.year() }}</h3>
            <span class="num muted">
              {{ dash().done }} réalisées sur {{ dash().planned }} prévues
              @if (dash().spontaneous) {
                · {{ dash().spontaneous }} spontanée{{ dash().spontaneous > 1 ? 's' : '' }}
              }
            </span>
          </header>
          <div class="bar" role="img" [attr.aria-label]="barLabel()">
            <i class="done" [style.width.%]="dash().percent.done"></i>
            <i class="late" [style.width.%]="dash().percent.late"></i>
            <i class="rest" [style.width.%]="dash().percent.remaining"></i>
          </div>
          <ul class="legend num">
            <li><i class="dot done"></i>Réalisées {{ dash().percent.done }} %</li>
            <li><i class="dot late"></i>En retard {{ dash().percent.late }} %</li>
            <li><i class="dot rest"></i>Restantes {{ dash().percent.remaining }} %</li>
          </ul>
        </section>

        <section class="cats-wrap" aria-label="Activités par catégorie">
          <header class="cats-head">
            <div>
              <h3>Activités par catégorie</h3>
              <p class="muted">
                Choisissez une activité pour voir chaque séance, visite ou rencontre, et le détail
                de celles qui sont réalisées.
              </p>
            </div>
            @if (kpi() !== 'all') {
              <span class="chip">
                Filtre : {{ filterText() }}
                <button type="button" aria-label="Retirer le filtre" (click)="kpi.set('all')">
                  <ui-icon name="close" />
                </button>
              </span>
            }
          </header>

          <div class="cats">
            @for (cat of categories(); track cat.code) {
              <section class="cat" [attr.aria-label]="categoryLabel(cat.code)">
                <header>
                  <ui-icon-tile [icon]="view(cat.code).icon" [tone]="view(cat.code).tone" />
                  <div>
                    <h4>{{ categoryLabel(cat.code) }}</h4>
                    <small class="num">
                      @if (cat.planned) {
                        {{ cat.done }} réalisées{{ cat.late ? ' · ' + cat.late + ' en retard' : ''
                        }}{{ cat.today ? ' · ' + cat.today + ' du jour' : '' }}
                      } @else {
                        Aucune au planning
                      }
                    </small>
                  </div>
                  <strong class="total num">{{ cat.planned }}</strong>
                </header>

                @if (cat.activities.length) {
                  <ul class="acts">
                    @for (g of cat.activities; track g.label) {
                      <li>
                        <button
                          type="button"
                          class="act"
                          [attr.aria-label]="g.label + ' : ouvrir le détail'"
                          (click)="openGroup(g)"
                        >
                          <b>{{ g.label }}</b>
                          <span class="count num">
                            {{
                              kpi() === 'all'
                                ? g.done + ' / ' + g.planned
                                : g.matching + ' ' + filterShort()
                            }}
                          </span>
                          <ui-icon name="chevronRight" />
                          <span class="mini">
                            <span class="bar bar--thin" aria-hidden="true">
                              <i class="done" [style.width.%]="share(g.done, g.planned)"></i>
                              <i class="late" [style.width.%]="share(g.late, g.planned)"></i>
                            </span>
                            @if (g.today) {
                              <span class="tag tag--today">{{ g.today }} du jour</span>
                            }
                            @if (g.late) {
                              <span class="tag tag--late">{{ g.late }} en retard</span>
                            }
                          </span>
                        </button>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="empty">
                    @if (cat.planned) {
                      Aucune activité {{ filterText() }} dans cette catégorie.
                    } @else {
                      Aucune activité de ce type au planning de ce poste.
                    }
                  </p>
                }
              </section>
            }
          </div>
        </section>
      }
    }
  `,
  styleUrl: './realisation-dashboard.component.scss',
})
export class RealisationDashboard {
  /** Compte consulté ; absent : l'utilisateur connecté. */
  readonly accountId = input<string>();
  readonly technician = input<TechnicianTracking>();
  readonly previous = input<TechnicianTracking>();
  readonly next = input<TechnicianTracking>();

  readonly go = output<TechnicianTracking>();

  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly skeletons = [0, 1, 2, 3];
  protected readonly kpi = signal<KpiFilter>('all');

  private readonly today = todayIso(new Date());
  protected readonly dash = computed(() =>
    buildDashboard(this.store.tracking()?.activities ?? [], this.today),
  );

  protected readonly categories = computed(() =>
    groupByCategory(this.store.tracking()?.activities ?? [], this.kpi(), this.today),
  );

  private readonly person = computed(() => this.technician() ?? this.store.tracking()?.account);

  protected readonly name = computed(() => {
    const p = this.person();
    return p ? `${p.lastName} ${p.firstName}` : '…';
  });

  protected readonly initials = computed(() => {
    const t = this.technician();
    if (t) {
      return initialsOf(t);
    }
    const p = this.person();
    return p ? `${p.lastName.charAt(0)}${p.firstName.charAt(0)}`.toUpperCase() : '';
  });

  protected readonly poste = computed(() => {
    const p = this.person();
    return p
      ? [POSTE_LABEL[p.profile as Poste] ?? p.profile, p.matricule].filter(Boolean).join(' · ')
      : '';
  });

  protected readonly kpis = computed<readonly Kpi[]>(() => {
    const d = this.dash();
    return [
      {
        key: 'all',
        label: 'Activités au total',
        value: d.planned,
        hint: `Prévues sur l’année ${this.planning.year()}`,
        icon: 'layers',
        tone: 'green',
      },
      {
        key: 'today',
        label: 'Tâches du jour',
        value: d.today.length,
        hint: formatDate(this.today),
        icon: 'calendar',
        tone: 'amber',
      },
      {
        key: 'late',
        label: 'Tâches en retard',
        value: d.late,
        hint: d.late ? 'À rattraper en priorité' : 'Rien en retard',
        icon: 'alert',
        tone: 'red',
      },
      {
        key: 'done',
        label: 'Tâches terminées',
        value: d.done,
        hint: `${d.planned ? Math.round((d.done * 100) / d.planned) : 0} % du planning`,
        icon: 'check',
        tone: 'green',
      },
    ];
  });

  protected readonly barLabel = computed(() => {
    const p = this.dash().percent;
    return `${p.done} % réalisées, ${p.late} % en retard, ${p.remaining} % restantes`;
  });

  protected readonly filterText = computed(() => {
    const k = this.kpi();
    return k === 'all' ? '' : FILTER_TEXT[k];
  });

  protected readonly filterShort = computed(() => {
    const k = this.kpi();
    return k === 'today' ? 'du jour' : k === 'late' ? 'en retard' : 'terminées';
  });

  protected readonly view = (code: string) =>
    CATEGORY_VIEW[code] ?? { icon: 'clipboard' as IconName, tone: 'neutral' as Tone };

  protected readonly categoryLabel = (code: string): string =>
    ACTIVITY_CATEGORY_LABEL[code as ActivityCategory] ?? code;

  protected share(part: number, total: number): number {
    return total ? (part * 100) / total : 0;
  }

  constructor() {
    // Recharge à l'ouverture, au changement d'année et au changement de personne.
    effect(() => {
      this.planning.year();
      this.accountId();
      untracked(() => {
        this.kpi.set('all');
        this.reload();
      });
    });
  }

  protected reload(): void {
    this.store.load(this.planning.year(), this.accountId());
  }

  /** Un second clic sur l'indicateur actif retire le filtre. */
  protected toggle(key: KpiFilter): void {
    this.kpi.set(this.kpi() === key && key !== 'all' ? 'all' : key);
  }

  protected openGroup(group: ActivityGroup): void {
    this.dialog.open<unknown, RealisationActivityPanelData>(RealisationActivityPanel, {
      data: {
        group,
        who: this.name(),
        categoryLabel: this.categoryLabel(group.category),
        today: this.today,
        filter: this.kpi(),
      },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(560px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  /** Ouvre l'activité nommée (résultat de la recherche de plan), sans filtre. */
  openPlan(label: string): void {
    const group = groupByCategory(this.store.tracking()?.activities ?? [], 'all', this.today)
      .flatMap((c) => c.activities)
      .find((g) => g.label === label);
    if (group) {
      this.kpi.set('all');
      this.openGroup(group);
    }
  }
}
