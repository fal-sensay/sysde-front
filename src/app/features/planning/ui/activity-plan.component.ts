import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, Injector, computed, inject } from '@angular/core';

import { ToastService } from '@core/notifications/toast.service';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import {
  OptionsMenuComponent,
  type OptionItem,
} from '@shared/ui/options-menu/options-menu.component';
import type { Tone } from '@shared/models/tone';

import type { Activity } from '../../settings/data/settings.models';
import {
  activityStatusView,
  checkMessage,
  frequencyLabel,
  planStatusView,
} from '../data/planning.rules';
import { PlanningStore, type ActivityCheckState } from '../state/planning.store';
import { ActivityDetailsDialog } from '../tabs/activity-details.dialog';

const STATE_VIEW: Readonly<Record<ActivityCheckState, { label: string; tone: Tone }>> = {
  TO_CHECK: { label: 'À vérifier', tone: 'neutral' },
  OK: { label: 'Actif', tone: 'green' },
  KO: { label: 'Inactif', tone: 'red' },
};

const BASE_OPTIONS: readonly OptionItem[] = [
  { id: 'see', label: 'Détails', icon: 'eye' },
  { id: 'check', label: 'Vérifier', icon: 'check' },
];
const OPTIONS_WITH_SUBMIT: readonly OptionItem[] = [
  ...BASE_OPTIONS,
  { id: 'submit', label: 'Soumettre', icon: 'send' },
];

const STATUS_LABELS = ['À vérifier', 'Actif', 'Inactif', 'Soumis', 'À valider', 'Validé', 'Rejeté'];

const ALERT_DURATION_MS = 8000;

/**
 * Activités du chef secteur avec leur fréquence annuelle et l'état de cohérence de leurs dates.
 * « Voir » liste les dates programmées ; « Vérifier » contrôle les dates face à la fréquence.
 */
@Component({
  selector: 'sysde-activity-plan',
  imports: [DataTableComponent, OptionsMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-data-table
      [columns]="columns"
      [rows]="activities()"
      [rowActions]="actions"
      [caption]="'Activités du planning ' + store.year()"
      [rowLabel]="rowLabel"
      [loading]="loading()"
      [columnFilters]="true"
      [solidFilters]="true"
      [outlinedSearch]="true"
      searchPlaceholder="Rechercher une activité…"
      emptyTitle="Aucune activité"
      emptyDescription="Aucune activité n'est configurée pour votre poste."
    />

    <ng-template #actions let-row>
      <ui-options-menu
        [items]="optionsOf(row)"
        [ariaLabel]="'Options de ' + row.label"
        (chosen)="run($event, row)"
      />
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class ActivityPlan {
  protected readonly store = inject(PlanningStore);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  readonly loading = computed(() => this.store.status() === 'loading');
  protected readonly activities = this.store.activities;
  protected readonly rowLabel = (a: Activity) => a.label;

  /** Nombre de dates programmées au planning pour chaque activité (une ligne = une date ou une période). */
  private readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const line of this.store.draft()) {
      counts.set(line.activityId, (counts.get(line.activityId) ?? 0) + 1);
    }
    return counts;
  });
  private countOf(activity: Activity): number {
    return this.counts().get(activity.id) ?? 0;
  }

  protected readonly columns: readonly TableColumn<Activity>[] = [
    {
      id: 'year',
      header: 'Année',
      text: () => String(this.store.year()),
      nowrap: true,
      filter: 'text',
      width: '90px',
    },
    { id: 'activity', header: 'Activité', text: (a) => a.label, filter: 'text' },
    {
      id: 'count',
      header: 'Nombre',
      text: (a) => String(this.countOf(a)),
      value: (a) => this.countOf(a),
      filter: 'number',
      exact: true,
      center: true,
      nowrap: true,
      width: '110px',
    },
    {
      id: 'category',
      header: 'Catégorie',
      text: (a) => this.store.categoryLabel(a.id),
      filter: ['Formation', 'Visite', 'Rencontre'],
      width: '14%',
    },
    {
      id: 'frequency',
      header: 'Fréquence',
      text: (a) => frequencyLabel(a),
      nowrap: true,
      filter: 'text',
      width: '24%',
    },
    {
      id: 'status',
      header: 'Statut',
      filter: STATUS_LABELS,
      width: '12%',
      text: (a) => this.view(a).label,
      pill: (a) => this.view(a),
    },
  ];

  /** « Soumettre » n'est proposé qu'aux postes qui ont un validateur, pour une activité modifiable. */
  protected optionsOf(activity: Activity): readonly OptionItem[] {
    return this.store.canSubmitActivities() && !this.store.isLocked(activity.id)
      ? OPTIONS_WITH_SUBMIT
      : BASE_OPTIONS;
  }

  /** La soumission à la validation prime sur l'état de la dernière vérification. */
  private view(activity: Activity): { label: string; tone: Tone } {
    const submission = this.store.submissionOf(activity.id);
    if (submission) {
      return activityStatusView(submission.status);
    }
    const plan = this.store.plan();
    if (plan && plan.status !== 'BROUILLON') {
      return planStatusView(plan);
    }
    return STATE_VIEW[this.store.checkStates()[activity.id] ?? 'TO_CHECK'];
  }

  protected run(action: string, activity: Activity): void {
    if (action === 'see') {
      this.dialog.open(ActivityDetailsDialog, {
        panelClass: 'ui-drawer-panel',
        width: 'min(640px, 100vw)',
        height: '100%',
        maxHeight: '100vh',
        backdropClass: 'ui-dialog-backdrop',
        data: { activityId: activity.id },
        injector: this.injector,
      });
    } else if (action === 'submit') {
      this.store.submitActivity(activity.id);
    } else {
      this.verify(activity);
    }
  }

  private verify(activity: Activity): void {
    this.store.verify(activity.id).subscribe((check) => {
      if (check) {
        const { tone, text } = checkMessage(activity, check);
        this.toast.show(text, tone, tone === 'warning' ? ALERT_DURATION_MS : undefined);
      }
    });
  }
}
