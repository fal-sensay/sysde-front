import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

import type { Tone } from '@shared/models/tone';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';

import {
  buildDashboard,
  daysLate,
  dueText,
  type ActivityBreakdown,
} from '../data/realisation.dashboard';
import type { TrackedActivity } from '../data/realisation.models';
import {
  STATE_VIEW,
  anomalyView,
  dateNote,
  dateText,
  placeText,
  proofText,
  reportView,
} from '../data/realisation.rules';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationDialog, type RealisationDialogData } from '../tabs/realisation.dialog';

type Row = TrackedActivity & { readonly id: string };

const MONTHS_SHORT = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Jun',
  'Jul',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
] as const;

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;
const SHORT_LIST = 5;

const distinct = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, 'fr'));

const keyOf = (a: TrackedActivity, index: number): string =>
  a.lineId ?? a.realisationId ?? String(index);

/**
 * Tableau de bord d'un technicien d'après son planning : tâches du jour, en retard, restantes,
 * réalisées (avec leurs rapports) et pourcentage d'avancement.
 */
@Component({
  selector: 'sysde-realisation-dashboard',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    EmptyStateComponent,
    StatusPillComponent,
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
    } @else if (store.status() === 'loading' || !store.tracking()) {
      <ui-card><p class="muted" role="status">Chargement du planning réalisé…</p></ui-card>
    } @else if (dash().planned === 0 && dash().spontaneous === 0) {
      <ui-card>
        <ui-empty-state
          icon="calendar"
          title="Aucune activité à constater"
          description="Les activités apparaissent ici une fois le planning validé."
        />
      </ui-card>
    } @else {
      <section class="top" aria-label="Avancement">
        <ui-card
          class="progress"
          [heading]="'Avancement du planning ' + planning.year()"
          [subheading]="dash().planned + ' activités prévues'"
        >
          <div class="progress__body">
            <div class="ring">
              <svg
                viewBox="0 0 140 140"
                role="img"
                [attr.aria-label]="ringLabel()"
                focusable="false"
              >
                <circle class="ring__track" cx="70" cy="70" [attr.r]="radius" />
                @for (arc of arcs(); track arc.id) {
                  <circle
                    class="ring__arc"
                    cx="70"
                    cy="70"
                    [attr.r]="radius"
                    [attr.stroke]="arc.color"
                    [attr.stroke-dasharray]="arc.dash"
                    [attr.stroke-dashoffset]="arc.offset"
                  />
                }
              </svg>
              <div class="ring__center">
                <strong class="num">{{ dash().percent.done }} %</strong>
                <span>réalisé</span>
              </div>
            </div>
            <ul class="legend">
              @for (row of legend(); track row.id) {
                <li>
                  <span class="dot" [style.background]="row.color"></span>
                  <span class="legend__name">{{ row.label }}</span>
                  <strong class="num">{{ row.count }}</strong>
                  <span class="muted num legend__pct">{{ row.percent }} %</span>
                </li>
              }
            </ul>
          </div>
          <p class="note">
            <strong>En retard</strong> : prévue avant aujourd’hui, pas encore faite.
            <strong>Restantes</strong> : prévues aujourd’hui ou plus tard.
            @if (dash().spontaneous) {
              <span>
                {{ dash().spontaneous }} activité(s) spontanée(s) en plus, hors des
                {{ dash().planned }} prévues.
              </span>
            }
          </p>
        </ui-card>

        <ui-card
          class="kinds"
          heading="Par type d’activité"
          subheading="Réalisées sur prévues, retards inclus"
        >
          @for (kind of dash().byActivity; track kind.label) {
            <div class="kind">
              <div class="kind__head">
                <span class="kind__name">{{ kind.label }}</span>
                <span class="muted num">
                  <strong>{{ kind.done }}</strong> sur {{ kind.planned }} · {{ kind.donePercent }} %
                </span>
              </div>
              <div class="bar" role="img" [attr.aria-label]="kindLabel(kind)">
                <span class="bar__done" [style.flex-grow]="kind.done"></span>
                <span class="bar__late" [style.flex-grow]="kind.late"></span>
                <span class="bar__rest" [style.flex-grow]="kind.remaining"></span>
              </div>
              <span class="muted num">
                {{ kind.late }} en retard · {{ kind.remaining }} restantes
              </span>
            </div>
          }
        </ui-card>

        <ui-card class="months" heading="Mois par mois" subheading="Prévues et réalisées">
          <div class="chart" role="img" [attr.aria-label]="monthsLabel()">
            @for (m of months(); track m.month) {
              <div class="chart__col" [class.chart__col--now]="m.current">
                <div class="chart__bars">
                  <span class="chart__plan" [style.height.%]="m.planHeight"></span>
                  <span class="chart__done" [style.height.%]="m.doneHeight"></span>
                </div>
                <span class="chart__label">{{ m.label }}</span>
              </div>
            }
          </div>
          <p class="legend-inline muted">
            <span><i class="sw sw--plan"></i>Prévues</span>
            <span><i class="sw sw--done"></i>Réalisées</span>
          </p>
        </ui-card>
      </section>

      <ui-card
        [heading]="'Tâches du jour'"
        [subheading]="todayLabel() + ' · ' + dash().today.length + ' au planning'"
      >
        @if (dash().today.length) {
          <div class="today">
            @for (a of dash().today; track $index) {
              <article class="task">
                <div class="task__head">
                  <div>
                    <div class="task__title">{{ a.activity }}</div>
                    <div class="muted">{{ a.plantationName ?? placeText(a) }}</div>
                  </div>
                  <ui-status-pill [tone]="stateOf(a).tone">{{ stateOf(a).label }}</ui-status-pill>
                </div>
                <div class="muted">{{ placeText(a) }}</div>
                <div class="task__foot">
                  @if (a.realisationId) {
                    <button ui-button type="button" (click)="open(a)">Détails et rapport</button>
                    <span class="muted">{{ proofText(a) }}</span>
                  } @else {
                    <span class="muted">Rien reçu de la tablette pour l’instant</span>
                  }
                </div>
              </article>
            }
          </div>
        } @else {
          <p class="muted">Aucune activité n’est prévue aujourd’hui.</p>
        }
      </ui-card>

      <section class="pair">
        <ui-card
          heading="En retard"
          [subheading]="dash().late + ' prévues avant aujourd’hui, pas faites'"
        >
          <ui-status-pill cardActions tone="red">
            {{ dash().late }} · {{ dash().percent.late }} %
          </ui-status-pill>
          @if (dash().late) {
            <table class="mini">
              <thead>
                <tr>
                  <th scope="col">Activité</th>
                  <th scope="col">Prévue le</th>
                  <th scope="col">Retard</th>
                  <th scope="col"><span class="sr">Action</span></th>
                </tr>
              </thead>
              <tbody>
                @for (a of lateShown(); track $index) {
                  <tr>
                    <td>
                      <strong>{{ a.activity }}</strong>
                      <div class="muted">{{ subText(a) }}</div>
                    </td>
                    <td class="num">{{ dateText(a) }}</td>
                    <td>
                      <ui-status-pill tone="red">{{ lateText(a) }}</ui-status-pill>
                    </td>
                    <td class="end">
                      @if (a.realisationId) {
                        <button ui-button type="button" (click)="open(a)">Voir</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            @if (dash().late > shortList) {
              <button class="more" type="button" (click)="showAllLate.set(!showAllLate())">
                {{ showAllLate() ? 'Réduire' : 'Voir les ' + dash().late + ' en retard' }}
              </button>
            }
          } @else {
            <p class="muted">Aucune activité en retard.</p>
          }
        </ui-card>

        <ui-card
          heading="Restantes"
          [subheading]="dash().remaining + ' à faire, les plus proches d’abord'"
        >
          <ui-status-pill cardActions tone="neutral">
            {{ dash().remaining }} · {{ dash().percent.remaining }} %
          </ui-status-pill>
          @if (dash().remaining) {
            <table class="mini">
              <thead>
                <tr>
                  <th scope="col">Activité</th>
                  <th scope="col">Prévue le</th>
                  <th scope="col">Dans</th>
                </tr>
              </thead>
              <tbody>
                @for (a of restShown(); track $index) {
                  <tr>
                    <td>
                      <strong>{{ a.activity }}</strong>
                      <div class="muted">{{ subText(a) }}</div>
                    </td>
                    <td class="num">{{ dateText(a) }}</td>
                    <td>
                      <ui-status-pill tone="neutral">{{ dueOf(a) }}</ui-status-pill>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            @if (dash().remaining > shortList) {
              <button class="more" type="button" (click)="showAllRest.set(!showAllRest())">
                {{ showAllRest() ? 'Réduire' : 'Voir les ' + dash().remaining + ' restantes' }}
              </button>
            }
          } @else {
            <p class="muted">Plus rien à faire sur cette année.</p>
          }
        </ui-card>
      </section>

      <ui-card
        heading="Réalisées, avec leurs rapports"
        [subheading]="dash().done + ' activités faites, les plus récentes d’abord'"
      >
        <ui-data-table
          [columns]="doneColumns()"
          [rows]="doneRows()"
          caption="Activités réalisées"
          [rowLabel]="rowLabel"
          [columnFilters]="true"
          [rowActions]="view"
          actionsHeader="Détail"
          searchPlaceholder="Rechercher une activité, un lieu, une plantation…"
          emptyTitle="Rien de réalisé"
          emptyDescription="Aucune activité de ce planning n’a encore été faite."
        />
      </ui-card>
    }

    <ng-template #view let-row>
      @if (row.realisationId) {
        <button
          ui-button
          type="button"
          [attr.aria-label]="'Voir la réalisation : ' + rowLabel(row)"
          (click)="open(row)"
        >
          Détails
        </button>
      }
    </ng-template>
  `,
  styleUrl: './realisation-dashboard.component.scss',
})
export class RealisationDashboard {
  /** Compte consulté ; absent : l'utilisateur connecté. */
  readonly accountId = input<string>();

  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly radius = RADIUS;
  protected readonly shortList = SHORT_LIST;
  protected readonly showAllLate = signal(false);
  protected readonly showAllRest = signal(false);

  protected readonly placeText = placeText;
  protected readonly proofText = proofText;
  protected readonly dateText = dateText;

  private readonly today = todayIso(new Date());
  protected readonly dash = computed(() =>
    buildDashboard(this.store.tracking()?.activities ?? [], this.today),
  );

  protected readonly todayLabel = computed(() => formatDate(this.today));

  protected readonly legend = computed(() => {
    const d = this.dash();
    return [
      {
        id: 'done',
        label: 'Réalisées',
        count: d.done,
        percent: d.percent.done,
        color: 'var(--chart-green)',
      },
      {
        id: 'late',
        label: 'En retard',
        count: d.late,
        percent: d.percent.late,
        color: 'var(--red-700)',
      },
      {
        id: 'rest',
        label: 'Restantes',
        count: d.remaining,
        percent: d.percent.remaining,
        color: 'var(--green-300)',
      },
    ] as const;
  });

  protected readonly ringLabel = computed(() => {
    const d = this.dash();
    return `${d.percent.done} % réalisées, ${d.percent.late} % en retard, ${d.percent.remaining} % restantes`;
  });

  protected readonly arcs = computed(() => {
    const total = this.dash().planned;
    let consumed = 0;
    return this.legend().map((row) => {
      const fraction = total > 0 ? row.count / total : 0;
      const length = fraction > 0 ? Math.max(0, fraction * CIRCUMFERENCE - GAP) : 0;
      const arc = {
        id: row.id,
        color: row.color,
        dash: `${length} ${CIRCUMFERENCE - length}`,
        offset: -consumed,
      };
      consumed += fraction * CIRCUMFERENCE;
      return arc;
    });
  });

  protected readonly months = computed(() => {
    const months = this.dash().months;
    const peak = Math.max(1, ...months.map((m) => m.planned));
    const current = this.today.startsWith(String(this.planning.year()))
      ? Number(this.today.slice(5, 7))
      : 0;
    return months.map((m) => ({
      month: m.month,
      label: MONTHS_SHORT[m.month - 1] ?? '',
      planHeight: (m.planned * 100) / peak,
      doneHeight: (m.done * 100) / peak,
      current: m.month === current,
      planned: m.planned,
      done: m.done,
    }));
  });

  protected readonly monthsLabel = computed(
    () =>
      'Réalisées sur prévues par mois : ' +
      this.months()
        .map((m) => `${m.label} ${m.done} sur ${m.planned}`)
        .join(', '),
  );

  protected readonly lateShown = computed(() =>
    this.showAllLate() ? this.dash().lateList : this.dash().lateList.slice(0, SHORT_LIST),
  );
  protected readonly restShown = computed(() =>
    this.showAllRest() ? this.dash().remainingList : this.dash().remainingList.slice(0, SHORT_LIST),
  );

  protected readonly doneRows = computed<readonly Row[]>(() =>
    this.dash().doneList.map((a, i) => ({ ...a, id: keyOf(a, i) })),
  );

  protected readonly doneColumns = computed<readonly TableColumn<Row>[]>(() => {
    const rows = this.doneRows();
    return [
      { id: 'date', header: 'Date', text: dateText, sub: dateNote, filter: 'text', nowrap: true },
      {
        id: 'activity',
        header: 'Activité',
        text: (r) => r.activity,
        filter: distinct(rows.map((r) => r.activity)),
      },
      {
        id: 'place',
        header: 'Lieu et plantation',
        text: placeText,
        sub: (r) => r.plantationName ?? '',
        filter: 'text',
      },
      { id: 'proof', header: 'Reçu de la tablette', text: proofText },
      {
        id: 'anomaly',
        header: 'Contrôle',
        text: (r) => anomalyView(r).label,
        pill: anomalyView,
        filter: distinct(rows.map((r) => anomalyView(r).label)),
      },
      ...(rows.some((r) => r.reportStatus)
        ? [
            {
              id: 'report',
              header: 'Rapport',
              text: (r: Row) => reportView(r).label,
              pill: reportView,
              filter: distinct(rows.map((r) => reportView(r).label)),
            },
          ]
        : []),
    ];
  });

  protected readonly rowLabel = (row: Row) => `${row.activity} du ${dateText(row)}`;

  protected subText(a: TrackedActivity): string {
    return [a.plantationName, placeText(a)].filter((part) => part && part !== '—').join(' · ');
  }

  protected stateOf(a: TrackedActivity): { label: string; tone: Tone } {
    return a.state === 'A_VENIR' ? { label: 'À faire', tone: 'neutral' } : STATE_VIEW[a.state];
  }

  protected lateText(a: TrackedActivity): string {
    const days = daysLate(a, this.today);
    return `${days} jour${days > 1 ? 's' : ''}`;
  }

  protected dueOf(a: TrackedActivity): string {
    return dueText(a, this.today);
  }

  protected kindLabel(kind: ActivityBreakdown): string {
    return `${kind.label} : ${kind.done} réalisées, ${kind.late} en retard, ${kind.remaining} restantes sur ${kind.planned}`;
  }

  protected open(row: TrackedActivity): void {
    const account = this.store.tracking()?.account;
    this.dialog.open<unknown, RealisationDialogData>(RealisationDialog, {
      data: {
        activity: row,
        who: account ? `${account.lastName} ${account.firstName}` : '',
      },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(640px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  constructor() {
    // Recharge à l'ouverture, au changement d'année et au changement de personne.
    effect(() => {
      this.planning.year();
      this.accountId();
      untracked(() => {
        this.showAllLate.set(false);
        this.showAllRest.set(false);
        this.reload();
      });
    });
  }

  protected reload(): void {
    this.store.load(this.planning.year(), this.accountId());
  }
}
