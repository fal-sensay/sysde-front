import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, Injector, inject } from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';

import { ACTIVE_TONE, OPERATOR_TYPE_LABEL } from '../data/settings.constants';
import type { Operator } from '../data/settings.models';
import { SettingsStore } from '../state/settings.store';
import { OperatorLogoBadge } from './operator-logo.badge';
import { OperatorDialog } from './operators.dialog';

@Component({
  selector: 'sysde-operators-tab',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    IconComponent,
    OperatorLogoBadge,
    StatusPillComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card heading="Opérateurs" subheading="Organismes et opérateurs d’encadrement technique.">
      <ui-data-table
        [columns]="columns"
        [columnFilters]="true"
        [rows]="store.operators.items()"
        [loading]="store.status() === 'loading'"
        caption="Liste des opérateurs"
        [rowLabel]="rowLabel"
        [solidFilters]="true"
        [outlinedSearch]="true"
        searchPlaceholder="Rechercher un opérateur, un contact…"
        [cardTemplate]="card"
        emptyTitle="Aucun opérateur"
        emptyDescription="Créez le premier opérateur pour commencer."
        (rowEdit)="open($event)"
      >
        <button tableActions ui-button variant="primary" type="button" (click)="open(null)">
          <ui-icon name="plus" /> Nouvel opérateur
        </button>
      </ui-data-table>
    </ui-card>

    <!-- Frise : le logo en vedette, puis l'acronyme, la dénomination, le type et le statut. -->
    <ng-template #card let-o>
      <article class="card" [class.off]="!o.active">
        <sysde-operator-logo [operator]="o" />
        <button
          type="button"
          class="edit"
          [attr.aria-label]="'Modifier ' + o.acronym"
          (click)="open(o)"
        >
          <ui-icon name="edit" />
        </button>
        <div class="tx">
          <h3>{{ o.acronym }}</h3>
          <span>{{ o.name }}</span>
        </div>
        <div class="pills">
          <ui-status-pill [tone]="o.type === 'TECHNIQUE' ? 'violet' : 'neutral'">{{
            typeLabel(o)
          }}</ui-status-pill>
          <ui-status-pill [tone]="o.active ? 'green' : 'neutral'">{{
            o.active ? 'Actif' : 'Inactif'
          }}</ui-status-pill>
        </div>
      </article>
    </ng-template>
  `,
  styles: `
    .card {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px 14px 18px;
      border: 1.5px solid var(--green-600);
      border-radius: var(--radius-lg);
      background: var(--paper);
      transition:
        transform var(--duration) var(--ease),
        box-shadow var(--duration) var(--ease);
    }
    .card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-card);
    }
    .card.off {
      opacity: 0.72;
    }
    .edit {
      position: absolute;
      top: 22px;
      right: 22px;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 1px solid var(--line);
      border-radius: 9px;
      background: var(--paper);
      color: var(--ink-500);
      cursor: pointer;
    }
    .edit:hover {
      background: var(--green-100);
      color: var(--green-800);
    }
    .tx h3 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
    }
    .tx span {
      display: block;
      margin-top: 2px;
      font-size: 12.5px;
      color: var(--ink-500);
    }
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
  `,
})
export class OperatorsTab {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly rowLabel = (o: Operator) => o.acronym;
  protected readonly typeLabel = (o: Operator) => OPERATOR_TYPE_LABEL[o.type];
  protected readonly columns: readonly TableColumn<Operator>[] = [
    { id: 'acronym', filter: 'text', header: 'Acronyme', text: (o) => o.acronym },
    { id: 'name', filter: 'text', header: 'Dénomination', text: (o) => o.name },
    {
      id: 'type',
      filter: Object.values(OPERATOR_TYPE_LABEL),
      header: 'Type',
      text: (o) => OPERATOR_TYPE_LABEL[o.type],
    },
    {
      id: 'email',
      filter: 'text',
      header: 'Contact',
      text: (o) => o.email || '—',
      sub: (o) => o.phone,
    },
    {
      id: 'active',
      filter: ['Actif', 'Inactif'],
      header: 'Statut',
      text: (o) => (o.active ? 'Actif' : 'Inactif'),
      pill: (o) => ({ label: o.active ? 'Actif' : 'Inactif', tone: ACTIVE_TONE[`${o.active}`] }),
    },
  ];

  protected open(item: Operator | null): void {
    this.dialog.open(OperatorDialog, {
      data: { item },
      // Le store est fourni par la route : la fenêtre doit hériter de cet injecteur.
      injector: this.injector,
      // Panneau latéral qui s'encastre à droite de l'écran.
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }
}
