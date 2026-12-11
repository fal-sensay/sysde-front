import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';

import { Clock } from '@core/time/clock';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { PaginationComponent } from '@shared/ui/pagination/pagination.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import type { Tone } from '@shared/models/tone';
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';

import type { Contract, Operator } from '../data/settings.models';
import { contractStatus, type ContractStatus } from '../data/settings.rules';
import { SettingsStore } from '../state/settings.store';
import { ContractDialog } from './contracts.dialog';

const STATUS_LABEL: Readonly<Record<ContractStatus, string>> = {
  upcoming: 'À venir',
  active: 'En cours',
  ended: 'Terminé',
};

const STATUS_TONE: Readonly<Record<ContractStatus, Tone>> = {
  upcoming: 'amber',
  active: 'green',
  ended: 'neutral',
};

const DAY_MS = 86_400_000;

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function time(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

interface Bar {
  readonly contract: Contract;
  readonly status: ContractStatus;
  readonly left: number;
  readonly width: number;
  readonly title: string;
  readonly text: string;
}

interface TimelineRow {
  readonly operator: Operator;
  readonly bars: readonly Bar[];
}

/**
 * Contrats en frise : une ligne par opérateur, un bloc par contrat triennal sur l'échelle des années.
 * Filtres alignés sur la frise : opérateur, contrat ou statut, période d'activité.
 */
@Component({
  selector: 'sysde-contracts-tab',
  imports: [
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    IconComponent,
    PaginationComponent,
    SkeletonComponent,
    StatusPillComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card
      heading="Contrats"
      subheading="Un contrat triennal par opérateur technique. Retrouvez-les par opérateur, par période ou par mot-clé."
    >
      <div class="actions">
        <label class="search">
          <ui-icon name="search" />
          <span class="sr-only">Rechercher un contrat</span>
          <input
            type="search"
            class="ui-input"
            placeholder="Rechercher un opérateur, un contrat…"
            autocomplete="off"
            [value]="query()"
            (input)="setQuery($event)"
          />
        </label>
        <span class="view" role="group" aria-label="Mode d’affichage">
          <button
            type="button"
            aria-label="Vue en frise"
            title="Vue en frise"
            [attr.aria-pressed]="view() === 'frise'"
            (click)="setView('frise')"
          >
            <ui-icon name="viewGrid" />
          </button>
          <button
            type="button"
            aria-label="Vue en liste"
            title="Vue en liste"
            [attr.aria-pressed]="view() === 'liste'"
            (click)="setView('liste')"
          >
            <ui-icon name="viewList" />
          </button>
        </span>
        <button ui-button variant="primary" type="button" (click)="open(null)">
          <ui-icon name="plus" /> Nouveau contrat
        </button>
      </div>

      <!-- Même en-tête et mêmes filtres dans les deux vues. -->
      <!-- Le bandeau est dans un cadre à bord fin et coins arrondis, comme les tableaux des autres onglets. -->
      <div class="frame" [class.joined]="view() === 'liste' && listRows().length > 0">
        <div class="head" aria-hidden="true">
          <span>Opérateur</span>
          <span>Contrat</span>
          <span>Début</span>
          <span>Fin</span>
          <span>Statut</span>
        </div>
        <div class="filters" role="search" aria-label="Filtrer les contrats">
          <input
            type="search"
            class="ui-input"
            placeholder="Opérateur"
            aria-label="Filtrer par opérateur"
            [value]="operatorQuery()"
            (input)="setOperator($event)"
          />
          <input
            type="search"
            class="ui-input ref"
            placeholder="Contrat"
            aria-label="Filtrer par référence du contrat"
            [value]="referenceQuery()"
            (input)="setReference($event)"
          />
          <label class="date">
            <span class="lbl">Début · actifs à partir du</span>
            <input
              type="date"
              class="ui-input"
              [value]="from()"
              (change)="setFrom($event)"
              aria-label="Période : du"
            />
          </label>
          <label class="date">
            <span class="lbl">Fin · actifs jusqu’au</span>
            <input
              type="date"
              class="ui-input"
              [value]="to()"
              (change)="setTo($event)"
              aria-label="Période : au"
            />
          </label>
          <label class="date">
            <span class="lbl">Statut</span>
            <select class="ui-input" aria-label="Filtrer par statut" (change)="setStatus($event)">
              <option value="" [selected]="status() === ''">Tous</option>
              @for (s of statuses; track s.code) {
                <option [value]="s.code" [selected]="status() === s.code">{{ s.label }}</option>
              }
            </select>
          </label>
        </div>
      </div>

      @if (invalidRange() || active()) {
        <div class="summary" role="status">
          @if (invalidRange()) {
            <span class="warn">La date de fin précède la date de début.</span>
          }
          <button type="button" class="link" (click)="clear()">Effacer les filtres</button>
        </div>
      }

      @if (store.status() === 'loading') {
        <div class="loading" aria-busy="true" aria-label="Chargement des contrats">
          @for (i of [0, 1, 2, 3]; track i) {
            <ui-skeleton height="44px" />
          }
        </div>
      } @else if (all().length === 0) {
        <ui-empty-state
          title="Aucun contrat"
          description="Créez le premier contrat d’un opérateur."
        />
      } @else if (rows().length === 0) {
        <ui-empty-state
          icon="search"
          title="Aucun contrat ne correspond"
          description="Modifiez ou effacez les filtres pour élargir la recherche."
        >
          <button ui-button variant="secondary" type="button" (click)="clear()">
            Effacer les filtres
          </button>
        </ui-empty-state>
      } @else if (view() === 'liste') {
        <div class="list" role="table" aria-label="Liste des contrats">
          @for (c of listVisible(); track c.contract.id) {
            <div class="lrow" role="row">
              <div class="who" role="cell" data-l="Opérateur">
                <b>{{ c.operator?.acronym ?? '—' }}</b>
                <small>{{ c.operator?.name }}</small>
              </div>
              <div class="ct" role="cell" data-l="Contrat">
                <b>{{ c.contract.reference }}</b>
              </div>
              <div class="dt" role="cell" data-l="Début">{{ c.start }}</div>
              <div class="dt" role="cell" data-l="Fin">{{ c.end }}</div>
              <div class="tail" role="cell" data-l="Statut">
                <ui-status-pill [tone]="c.tone">{{ c.label }}</ui-status-pill>
                <button
                  type="button"
                  class="edit"
                  [attr.aria-label]="'Modifier le contrat ' + c.contract.reference"
                  (click)="open(c.contract)"
                >
                  <ui-icon name="edit" />
                </button>
              </div>
            </div>
          }
        </div>
        <ui-pagination
          [total]="filtered().length"
          [(page)]="page"
          [(pageSize)]="pageSize"
          [pageSizeOptions]="[3, 6, 12]"
        />
      } @else {
        <div class="timeline" tabindex="0" role="region" aria-label="Frise des contrats">
          <div class="inner" [style.--years]="scale().years.length">
            <div class="years" aria-hidden="true">
              <span></span>
              @for (y of scale().years; track y) {
                <span class="num">{{ y }}</span>
              }
            </div>
            @for (row of visible(); track row.operator.id) {
              <div class="row">
                <div class="who">
                  <b>{{ row.operator.acronym }}</b>
                  <small>{{ row.operator.name }}</small>
                </div>
                <div class="track">
                  @for (bar of row.bars; track bar.contract.id) {
                    <button
                      type="button"
                      class="bar"
                      [attr.data-status]="bar.status"
                      [style.left.%]="bar.left"
                      [style.width.%]="bar.width"
                      [title]="bar.title"
                      [attr.aria-label]="
                        'Modifier le contrat ' + bar.contract.reference + ', ' + bar.text
                      "
                      (click)="open(bar.contract)"
                    >
                      {{ bar.contract.reference }} · {{ bar.text }}
                    </button>
                  }
                  @if (scale().todayLeft !== null) {
                    <span
                      class="today"
                      [style.left.%]="scale().todayLeft"
                      title="Aujourd’hui"
                    ></span>
                  }
                </div>
              </div>
            }
            <p class="legend">
              La ligne rouge marque aujourd’hui ({{ todayLabel() }}). Cliquez sur un contrat pour le
              modifier.
            </p>
          </div>
        </div>
        <ui-pagination
          [total]="rows().length"
          [(page)]="page"
          [(pageSize)]="pageSize"
          [pageSizeOptions]="[3, 6, 12]"
        />
      }
    </ui-card>
  `,
  styleUrl: './contracts.tab.scss',
})
export class ContractsTab {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly clock = inject(Clock);

  protected readonly query = signal('');
  protected readonly operatorQuery = signal('');
  protected readonly referenceQuery = signal('');
  protected readonly status = signal<ContractStatus | ''>('');
  protected readonly statuses: readonly { code: ContractStatus; label: string }[] = [
    { code: 'active', label: STATUS_LABEL.active },
    { code: 'upcoming', label: STATUS_LABEL.upcoming },
    { code: 'ended', label: STATUS_LABEL.ended },
  ];
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(0);
  protected readonly pageSize = signal(6);

  private readonly today = computed(() => todayIso(this.clock.now()));
  protected readonly todayLabel = computed(() => formatDate(this.today()));
  protected readonly all = computed(() => this.store.contracts.items());
  protected readonly invalidRange = computed(
    () => this.from() !== '' && this.to() !== '' && this.from() > this.to(),
  );
  protected readonly active = computed(
    () =>
      this.query().trim() !== '' ||
      this.operatorQuery().trim() !== '' ||
      this.referenceQuery().trim() !== '' ||
      this.status() !== '' ||
      this.from() !== '' ||
      this.to() !== '',
  );

  protected readonly filtered = computed(() => {
    if (this.invalidRange()) {
      return [];
    }
    const term = normalize(this.query().trim());
    const operator = normalize(this.operatorQuery().trim());
    const reference = normalize(this.referenceQuery().trim());
    const from = this.from();
    const to = this.to();
    const status = this.status();
    return this.all().filter((c) => {
      const op = this.store.operators.items().find((o) => o.id === c.operatorId);
      return (
        (!term ||
          normalize(
            `${op?.acronym ?? ''} ${op?.name ?? ''} ${c.reference} ${formatDate(c.startDate)} ${formatDate(c.endDate)} ${STATUS_LABEL[contractStatus(c, this.today())]}`,
          ).includes(term)) &&
        (!operator || normalize(`${op?.acronym ?? ''} ${op?.name ?? ''}`).includes(operator)) &&
        (!reference || normalize(c.reference).includes(reference)) &&
        (!status || contractStatus(c, this.today()) === status) &&
        (!from || c.endDate >= from) &&
        (!to || c.startDate <= to)
      );
    });
  });

  /** Échelle stable : calée sur tous les contrats, pas sur ceux qui passent les filtres. */
  protected readonly scale = computed(() => {
    const contracts = this.all();
    const thisYear = Number(this.today().slice(0, 4));
    const first = Math.min(thisYear, ...contracts.map((c) => Number(c.startDate.slice(0, 4))));
    const last = Math.max(thisYear, ...contracts.map((c) => Number(c.endDate.slice(0, 4))));
    const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const t0 = time(`${first}-01-01`);
    const t1 = time(`${last + 1}-01-01`);
    const pos = (iso: string) => ((time(iso) - t0) / (t1 - t0)) * 100;
    const today = this.today();
    const todayIn = today >= `${first}-01-01` && today < `${last + 1}-01-01`;
    return { years, pos, todayLeft: todayIn ? pos(today) : null };
  });

  /** Une ligne par opérateur qui a au moins un contrat retenu, triée par acronyme. */
  protected readonly rows = computed<readonly TimelineRow[]>(() => {
    const { pos } = this.scale();
    const byOperator = new Map<string, Contract[]>();
    for (const c of this.filtered()) {
      byOperator.set(c.operatorId, [...(byOperator.get(c.operatorId) ?? []), c]);
    }
    return this.store.operators
      .items()
      .filter((o) => byOperator.has(o.id))
      .sort((a, b) => a.acronym.localeCompare(b.acronym, 'fr'))
      .map((operator) => ({
        operator,
        bars: (byOperator.get(operator.id) ?? [])
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
          .map((contract) => {
            const status = contractStatus(contract, this.today());
            const left = pos(contract.startDate);
            // La fin est inclusive : la barre court jusqu'au lendemain de la date de fin.
            const end = pos(new Date(time(contract.endDate) + DAY_MS).toISOString().slice(0, 10));
            return {
              contract,
              status,
              left,
              width: end - left,
              text: STATUS_LABEL[status],
              title: `${contract.reference} · ${formatDate(contract.startDate)} → ${formatDate(contract.endDate)}`,
            };
          }),
      }));
  });

  protected readonly view = signal<'frise' | 'liste'>('frise');

  /** Contrats retenus par les filtres, par opérateur puis par début : une ligne chacun dans la vue Liste. */
  private readonly listRows = computed(() =>
    this.filtered()
      .map((contract) => {
        const status = contractStatus(contract, this.today());
        return {
          contract,
          operator: this.store.operators.items().find((o) => o.id === contract.operatorId),
          label: STATUS_LABEL[status],
          tone: STATUS_TONE[status],
          start: formatDate(contract.startDate),
          end: formatDate(contract.endDate),
        };
      })
      .sort(
        (a, b) =>
          (a.operator?.acronym ?? '').localeCompare(b.operator?.acronym ?? '', 'fr') ||
          a.contract.startDate.localeCompare(b.contract.startDate),
      ),
  );

  protected readonly listVisible = computed(() => {
    const rows = this.listRows();
    const last = Math.max(0, Math.ceil(rows.length / this.pageSize()) - 1);
    const start = Math.min(this.page(), last) * this.pageSize();
    return rows.slice(start, start + this.pageSize());
  });

  protected setView(view: 'frise' | 'liste'): void {
    this.view.set(view);
    this.page.set(0);
  }

  protected readonly visible = computed(() => {
    const start =
      Math.min(this.page(), Math.max(0, Math.ceil(this.rows().length / this.pageSize()) - 1)) *
      this.pageSize();
    return this.rows().slice(start, start + this.pageSize());
  });

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected setOperator(event: Event): void {
    this.operatorQuery.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected setReference(event: Event): void {
    this.referenceQuery.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected setStatus(event: Event): void {
    this.status.set((event.target as HTMLSelectElement).value as ContractStatus | '');
    this.page.set(0);
  }

  protected setFrom(event: Event): void {
    this.from.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected setTo(event: Event): void {
    this.to.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected clear(): void {
    this.query.set('');
    this.operatorQuery.set('');
    this.referenceQuery.set('');
    this.status.set('');
    this.from.set('');
    this.to.set('');
    this.page.set(0);
  }

  protected open(item: Contract | null): void {
    this.dialog.open(ContractDialog, {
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
