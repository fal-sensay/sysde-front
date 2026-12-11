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
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';

import type { Exercise } from '../data/settings.models';
import { lotsLabel } from '../data/settings.rules';
import { SettingsStore } from '../state/settings.store';
import { ExerciseDialog } from './exercises.dialog';

@Component({
  selector: 'sysde-exercises-tab',
  imports: [ButtonComponent, CardComponent, DataTableComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card heading="Exercices" subheading="Exercices annuels par contrat et par attribution.">
      <ui-data-table
        [columns]="columns()"
        [columnFilters]="true"
        [rows]="rows()"
        [loading]="store.status() === 'loading'"
        caption="Liste des exercices"
        [rowLabel]="rowLabel"
        [solidFilters]="true"
        [outlinedSearch]="true"
        searchPlaceholder="Rechercher un exercice, un secteur…"
        emptyTitle="Aucun exercice"
        emptyDescription="Créez le premier exercice d’un contrat."
        (rowEdit)="open($event)"
      >
        <button tableActions ui-button variant="primary" type="button" (click)="open(null)">
          <ui-icon name="plus" /> Nouvel exercice
        </button>
      </ui-data-table>
    </ui-card>

    <!-- Année de l'exercice, en évidence. -->
    <ng-template #yearCell let-e>
      <span class="year">{{ e.year }}</span>
    </ng-template>

    <!-- Lots de l'attribution : une puce par numéro. -->
    <ng-template #lotsCell let-e>
      <div class="chips">
        @for (n of lotNumbers(e); track n) {
          <span class="chip">{{ n }}</span>
        }
      </div>
    </ng-template>
  `,
  styles: `
    .year {
      font-size: 16px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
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
  `,
})
export class ExercisesTab {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly clock = inject(Clock);

  protected readonly rows = () => [...this.store.exercises.items()].sort((a, b) => b.year - a.year);

  protected readonly rowLabel = (e: Exercise) =>
    `${e.year} ${this.store.sectorLabel(e.sectorId)} ${this.lotLabel(e)}`;
  private readonly yearTpl = viewChild.required<TemplateRef<{ $implicit: Exercise }>>('yearCell');
  private readonly lotsTpl = viewChild.required<TemplateRef<{ $implicit: Exercise }>>('lotsCell');

  protected lotNumbers(e: Exercise): readonly number[] {
    const lots = this.store.attributions.items().find((a) => a.id === e.attributionId)?.lots ?? [];
    return [...lots].sort((x, y) => x - y);
  }

  protected readonly columns = computed<readonly TableColumn<Exercise>[]>(() => [
    {
      id: 'year',
      filter: 'text',
      header: 'Exercice',
      text: (e) => String(e.year),
      template: this.yearTpl(),
    },
    {
      id: 'sector',
      filter: 'text',
      header: 'Secteur',
      text: (e) => this.store.sectorLabel(e.sectorId),
    },
    {
      id: 'lots',
      filter: 'text',
      header: 'Lots',
      text: (e) => this.lotLabel(e),
      template: this.lotsTpl(),
      // Numéros exacts : « 1 » ne remonte pas les lots 10 à 19 ; plusieurs numéros séparés par une virgule ou un espace.
      match: (e, value) => {
        const wanted = value.split(/[\s,;]+/).filter(Boolean);
        return (
          wanted.length === 0 || wanted.some((w) => this.lotNumbers(e).some((n) => String(n) === w))
        );
      },
    },
    {
      id: 'contract',
      filter: 'text',
      header: 'Contrat',
      text: (e) => this.store.contractLabel(e.contractId),
    },
    { id: 'closing', filter: 'text', header: 'Clôture', text: (e) => formatDate(e.closingDate) },
    {
      id: 'status',
      filter: ['Ouvert', 'Clôturé'],
      header: 'Statut',
      text: (e) => (this.isClosed(e) ? 'Clôturé' : 'Ouvert'),
      pill: (e) => ({
        label: this.isClosed(e) ? 'Clôturé' : 'Ouvert',
        tone: this.isClosed(e) ? 'neutral' : 'green',
      }),
    },
  ]);

  private lotLabel(e: Exercise): string {
    const lots = this.store.attributions.items().find((a) => a.id === e.attributionId)?.lots;
    return lots ? lotsLabel(lots) : '—';
  }

  private isClosed(exercise: Exercise): boolean {
    return todayIso(this.clock.now()) > exercise.closingDate;
  }

  protected open(item: Exercise | null): void {
    this.dialog.open(ExerciseDialog, {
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
