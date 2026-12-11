import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import type { TemplateRef } from '@angular/core';

import { Clock } from '@core/time/clock';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import type { Tone } from '@shared/models/tone';
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';

import type { Attribution, Contract } from '../data/settings.models';
import { contractStatus, lotsLabel, type ContractStatus } from '../data/settings.rules';
import { SettingsStore } from '../state/settings.store';
import { AttributionDialog } from './attributions.dialog';
import { OperatorLogoBadge } from './operator-logo.badge';

const STATUS: Readonly<Record<ContractStatus, { label: string; tone: Tone }>> = {
  upcoming: { label: 'À venir', tone: 'amber' },
  active: { label: 'En cours', tone: 'green' },
  ended: { label: 'Terminé', tone: 'neutral' },
};

@Component({
  selector: 'sysde-attributions-tab',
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
    <ui-card
      heading="Attributions"
      subheading="Lots de chaque secteur confiés aux opérateurs, pour la période de leur contrat."
    >
      <ui-data-table
        [columns]="columns()"
        [columnFilters]="true"
        [rows]="rows()"
        [loading]="store.status() === 'loading'"
        caption="Liste des attributions"
        [rowLabel]="rowLabel"
        [solidFilters]="true"
        [outlinedSearch]="true"
        searchPlaceholder="Rechercher un secteur, un opérateur…"
        emptyTitle="Aucune attribution"
        emptyDescription="Attribuez les premiers lots d’un secteur à un opérateur."
        (rowEdit)="open($event)"
      >
        <button tableActions ui-button variant="primary" type="button" (click)="open(null)">
          <ui-icon name="plus" /> Nouvelle attribution
        </button>
      </ui-data-table>
    </ui-card>

    <!-- Lots attribués : une puce par numéro de lot. -->
    <ng-template #lotsCell let-a>
      <div class="chips">
        @for (n of sortedLots(a); track n) {
          <span class="chip">{{ n }}</span>
        }
      </div>
      <span class="sub">{{ coverage(a) }}</span>
    </ng-template>

    <!-- Opérateur : son logo en vignette, puis son acronyme. -->
    <ng-template #operatorCell let-a>
      @if (operatorOf(a); as o) {
        <span class="op">
          <sysde-operator-logo [operator]="o" [compact]="true" />
          <b>{{ o.acronym }}</b>
        </span>
      } @else {
        —
      }
    </ng-template>

    <!-- Contrat : sa référence et son statut. -->
    <ng-template #contractCell let-a>
      @if (store.contractOf(a.contractId); as c) {
        <span class="ct">
          <b>{{ c.reference }}</b>
          <ui-status-pill [tone]="statusOf(c).tone">{{ statusOf(c).label }}</ui-status-pill>
        </span>
      } @else {
        —
      }
    </ng-template>
  `,
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .chip {
      min-width: 26px;
      padding: 2px 7px;
      border-radius: 7px;
      background: var(--green-100);
      color: var(--green-800);
      font-size: 12px;
      font-weight: 600;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .sub {
      display: block;
      margin-top: 4px;
      font-size: 12px;
      color: var(--ink-500);
    }
    .op {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .ct {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 5px;
    }
  `,
})
export class AttributionsTab {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  private readonly clock = inject(Clock);
  private readonly lotsTpl =
    viewChild.required<TemplateRef<{ $implicit: Attribution }>>('lotsCell');
  private readonly operatorTpl =
    viewChild.required<TemplateRef<{ $implicit: Attribution }>>('operatorCell');
  private readonly contractTpl =
    viewChild.required<TemplateRef<{ $implicit: Attribution }>>('contractCell');

  /** Triées par secteur, puis par début de contrat. */
  protected readonly rows = computed(() =>
    [...this.store.attributions.items()].sort(
      (a, b) =>
        this.store
          .sectorLabel(a.sectorId)
          .localeCompare(this.store.sectorLabel(b.sectorId), 'fr') ||
        (this.store.contractOf(a.contractId)?.startDate ?? '').localeCompare(
          this.store.contractOf(b.contractId)?.startDate ?? '',
        ),
    ),
  );

  protected sortedLots(a: Attribution): readonly number[] {
    return [...a.lots].sort((x, y) => x - y);
  }

  private sectorLots(a: Attribution): number {
    return this.store.lots.items().filter((l) => l.sectorId === a.sectorId).length;
  }

  protected coverage(a: Attribution): string {
    const total = this.sectorLots(a);
    return total > 0 && a.lots.length === total
      ? 'Tous les lots du secteur'
      : `${a.lots.length} sur ${total} lots du secteur`;
  }

  protected operatorOf(a: Attribution) {
    const id = this.store.contractOf(a.contractId)?.operatorId;
    return this.store.operators.items().find((o) => o.id === id);
  }

  protected statusOf(contract: Contract) {
    return STATUS[contractStatus(contract, todayIso(this.clock.now()))];
  }

  protected readonly rowLabel = (a: Attribution) =>
    `${this.store.sectorLabel(a.sectorId)} ${lotsLabel(a.lots)}`;
  protected readonly columns = computed<readonly TableColumn<Attribution>[]>(() => [
    {
      id: 'sector',
      filter: 'text',
      header: 'Secteur',
      text: (a) => this.store.sectorLabel(a.sectorId),
      sub: (a) => `${this.sectorLots(a)} lots au total`,
    },
    {
      id: 'lots',
      filter: 'text',
      header: 'Lots attribués',
      text: (a) => lotsLabel(a.lots),
      template: this.lotsTpl(),
      // Numéros exacts : « 1 » ne remonte pas les lots 10 à 19 ; plusieurs numéros séparés par une virgule ou un espace.
      match: (a, value) => {
        const wanted = value.split(/[\s,;]+/).filter(Boolean);
        return wanted.length === 0 || wanted.some((w) => a.lots.some((n) => String(n) === w));
      },
    },
    {
      id: 'operator',
      filter: 'text',
      header: 'Opérateur',
      text: (a) => this.store.operatorLabel(this.store.contractOf(a.contractId)?.operatorId ?? ''),
      template: this.operatorTpl(),
    },
    {
      id: 'contract',
      filter: 'text',
      header: 'Contrat',
      // Référence et statut : on peut taper « SAPH » ou « en cours ».
      text: (a) => {
        const c = this.store.contractOf(a.contractId);
        return c ? `${c.reference} ${this.statusOf(c).label}` : '—';
      },
      template: this.contractTpl(),
    },
    {
      id: 'period',
      filter: 'text',
      header: 'Période',
      text: (a) => {
        const c = this.store.contractOf(a.contractId);
        return c ? `${formatDate(c.startDate)} → ${formatDate(c.endDate)}` : '—';
      },
      sub: () => '3 ans',
    },
  ]);

  protected open(item: Attribution | null): void {
    this.dialog.open(AttributionDialog, {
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
