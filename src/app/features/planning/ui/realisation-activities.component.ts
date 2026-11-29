import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { todayIso } from '@shared/util/dates';

import type { TrackedActivity } from '../data/realisation.models';
import {
  ALL_MONTHS,
  MONTH_NAMES,
  STATE_VIEW,
  anomalyView,
  dateNote,
  dateText,
  defaultMonth,
  inMonthOf,
  placeText,
  proofText,
  reportView,
  summarizeTracking,
} from '../data/realisation.rules';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationDialog, type RealisationDialogData } from '../tabs/realisation.dialog';

type Row = TrackedActivity & { readonly id: string };

const MONTH_OPTIONS = [
  { value: ALL_MONTHS, label: 'Toute l’année' },
  ...MONTH_NAMES.map((label, i) => ({ value: String(i + 1).padStart(2, '0'), label })),
];

const distinct = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, 'fr'));

/** Activités d'un technicien sur l'année : état, anomalie et preuves remontées du mobile. */
@Component({
  selector: 'sysde-realisation-activities',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    EmptyStateComponent,
    PeriodSelectComponent,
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
      <ui-card [heading]="heading() + ' ' + planning.year()" [subheading]="subheading()">
        <ui-period-select cardActions label="Mois" [options]="months" [(value)]="month" />
        <ui-data-table
          [columns]="columns()"
          [rows]="rows()"
          [loading]="store.status() === 'loading'"
          [caption]="heading() + ' ' + planning.year()"
          [rowLabel]="rowLabel"
          [columnFilters]="true"
          [rowActions]="view"
          actionsHeader="Détail"
          searchPlaceholder="Rechercher une activité, un lieu, une plantation…"
          [emptyTitle]="emptyTitle()"
          [emptyDescription]="emptyDescription()"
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
          Voir
        </button>
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class RealisationActivities {
  /** Compte consulté ; absent : l'utilisateur connecté. */
  readonly accountId = input<string>();
  readonly heading = input('Réalisation');

  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);

  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  protected readonly months = MONTH_OPTIONS;
  /** Revient au mois par défaut quand l'année change. */
  protected readonly month = linkedSignal(() =>
    defaultMonth(this.planning.year(), todayIso(new Date())),
  );

  private readonly all = computed<readonly Row[]>(() =>
    (this.store.tracking()?.activities ?? []).map((a, index) => ({
      ...a,
      id: a.lineId ?? a.realisationId ?? String(index),
    })),
  );
  protected readonly rows = computed(() => this.all().filter((a) => inMonthOf(a, this.month())));

  protected readonly emptyTitle = computed(() =>
    this.all().length ? 'Aucune activité ce mois-ci' : 'Aucune activité à constater',
  );
  protected readonly emptyDescription = computed(() =>
    this.all().length
      ? 'Choisissez un autre mois ou toute l’année.'
      : 'Les activités apparaissent ici une fois le planning validé.',
  );

  protected readonly subheading = computed(() => {
    if (this.store.status() !== 'ready') {
      return '';
    }
    const s = summarizeTracking(this.rows());
    const parts = [
      `Réalisées ${s.done} sur ${s.planned}`,
      `En retard ${s.late}`,
      `À vérifier ${s.toCheck}`,
    ];
    if (s.spontaneous) {
      parts.push(`Spontanées ${s.spontaneous}`);
    }
    // Le filtre du mois ne doit pas cacher un retard ou une anomalie d'un autre mois.
    const year = summarizeTracking(this.all());
    if (year.late > s.late || year.toCheck > s.toCheck) {
      parts.push(`sur l’année : ${year.late} en retard, ${year.toCheck} à vérifier`);
    }
    return parts.join(' · ');
  });

  protected readonly columns = computed<readonly TableColumn<Row>[]>(() => {
    const rows = this.rows();
    return [
      {
        id: 'date',
        header: 'Date prévue',
        text: dateText,
        sub: dateNote,
        filter: 'text',
        nowrap: true,
      },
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
      {
        id: 'state',
        header: 'État',
        text: (r) => STATE_VIEW[r.state].label,
        pill: (r) => STATE_VIEW[r.state],
        filter: distinct(rows.map((r) => STATE_VIEW[r.state].label)),
      },
      {
        id: 'anomaly',
        header: 'Anomalie',
        text: (r) => anomalyView(r).label,
        pill: anomalyView,
        filter: distinct(rows.map((r) => anomalyView(r).label)),
      },
      { id: 'proof', header: 'Preuves', text: proofText },
      // La colonne n'apparaît que si l'une des activités affichées a un rapport.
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

  protected open(row: Row): void {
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
      untracked(() => this.reload());
    });
  }

  protected reload(): void {
    this.store.load(this.planning.year(), this.accountId());
  }
}
