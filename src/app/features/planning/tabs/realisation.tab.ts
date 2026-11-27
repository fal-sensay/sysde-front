import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import type { TechnicianTracking } from '../data/realisation.models';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationActivities } from '../ui/realisation-activities.component';

type Row = TechnicianTracking & { readonly id: string };

const posteLabel = (code: string): string => POSTE_LABEL[code as Poste] ?? code;

/**
 * Onglet Réalisation. Un technicien voit ses activités ; le chef secteur et la secrétaire voient
 * d'abord une ligne par technicien, puis les activités de la personne choisie.
 */
@Component({
  selector: 'sysde-realisation-tab',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    EmptyStateComponent,
    RealisationActivities,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!supervisor()) {
      <sysde-realisation-activities heading="Mes réalisations" />
    } @else if (store.teamStatus() === 'error') {
      <ui-card>
        <ui-empty-state
          icon="alert"
          tone="red"
          title="Chargement impossible"
          [description]="store.teamError()"
        >
          <button ui-button variant="primary" type="button" (click)="reload()">Réessayer</button>
        </ui-empty-state>
      </ui-card>
    } @else {
      <ui-card
        [heading]="'Réalisation par technicien ' + planning.year()"
        subheading="Ce que le terrain a remonté du mobile. Ouvrez une personne pour voir ses activités."
      >
        <ui-data-table
          [columns]="columns()"
          [rows]="rows()"
          [loading]="store.teamStatus() === 'loading'"
          [caption]="'Réalisation par technicien ' + planning.year()"
          [rowLabel]="rowLabel"
          [columnFilters]="true"
          editLabel="Voir les réalisations de"
          editIcon="eye"
          searchPlaceholder="Rechercher un technicien…"
          emptyTitle="Aucun technicien"
          emptyDescription="Aucun technicien n'est affecté à votre secteur."
          (rowEdit)="open($event)"
        />
      </ui-card>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class RealisationTab {
  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);
  private readonly router = inject(Router);
  private readonly currentUser = inject(CurrentUser);

  protected readonly supervisor = computed(
    () => this.currentUser.isSectorHead() || this.currentUser.isSecretary(),
  );

  protected readonly rows = computed<readonly Row[]>(() =>
    this.store.team().map((t) => ({ ...t, id: t.accountId })),
  );

  protected readonly columns = computed<readonly TableColumn<Row>[]>(() => [
    {
      id: 'name',
      header: 'Technicien',
      text: (r) => `${r.lastName} ${r.firstName}${r.self ? ' (moi)' : ''}`,
      sub: (r) => r.matricule ?? '',
      filter: 'text',
    },
    {
      id: 'poste',
      header: 'Poste',
      text: (r) => posteLabel(r.profile),
      filter: [...new Set(this.rows().map((r) => posteLabel(r.profile)))].sort(),
    },
    { id: 'planned', header: 'Prévues', text: (r) => String(r.planned) },
    {
      id: 'done',
      header: 'Réalisées',
      text: (r) => String(r.done),
      sub: (r) => (r.spontaneous ? `+ ${r.spontaneous} spontanée(s)` : ''),
    },
    { id: 'late', header: 'En retard', text: (r) => String(r.late) },
    { id: 'toCheck', header: 'À vérifier', text: (r) => String(r.toCheck) },
  ]);

  protected readonly rowLabel = (row: Row) => `${row.firstName} ${row.lastName}`;

  constructor() {
    effect(() => {
      this.planning.year();
      untracked(() => {
        if (this.supervisor()) {
          this.reload();
        }
      });
    });
  }

  protected reload(): void {
    this.store.loadTeam(this.planning.year());
  }

  protected open(row: Row): void {
    void this.router.navigate(['/planning/realisation', row.accountId]);
  }
}
