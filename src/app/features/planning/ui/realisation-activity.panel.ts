import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';

import type { Tone } from '@shared/models/tone';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';

import {
  daysLate,
  isToday,
  type ActivityGroup,
  type KpiFilter,
} from '../data/realisation.dashboard';
import type { TrackedActivity } from '../data/realisation.models';
import {
  STATE_VIEW,
  anomalyView,
  dateNote,
  dateText,
  placeText,
  reportView,
} from '../data/realisation.rules';
import { RealisationDialog, type RealisationDialogData } from '../tabs/realisation.dialog';

export interface RealisationActivityPanelData {
  readonly group: ActivityGroup;
  /** Nom du technicien. */
  readonly who: string;
  /** Libellé de la catégorie (« Visite »…). */
  readonly categoryLabel: string;
  /** Date du jour (aaaa-mm-jj). */
  readonly today: string;
  /** Filtre proposé à l'ouverture. */
  readonly filter: KpiFilter;
}

type PanelFilter = 'all' | 'done' | 'late' | 'today' | 'up';

interface Row {
  readonly activity: TrackedActivity;
  readonly key: PanelFilter;
  readonly state: { readonly label: string; readonly tone: Tone };
}

/**
 * Détail d'une activité du planning : chaque séance, visite ou rencontre prévue, avec son état, et l'accès à la fiche
 * de celles qui ont été réalisées (observations, présence, photos, rapport).
 */
@Component({
  selector: 'sysde-realisation-activity-panel',
  imports: [ButtonComponent, DialogShellComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell [title]="data.group.label" [subtitle]="subtitle">
      <dl class="sum num">
        <div>
          <dt>Prévues</dt>
          <dd>{{ data.group.planned }}</dd>
        </div>
        <div>
          <dt>Réalisées</dt>
          <dd>{{ count('done') }}</dd>
        </div>
        <div>
          <dt>En retard</dt>
          <dd class="late">{{ count('late') }}</dd>
        </div>
        <div>
          <dt>Restantes</dt>
          <dd>{{ count('today') + count('up') }}</dd>
        </div>
      </dl>

      <div class="filters" role="group" aria-label="Filtrer les occurrences">
        @for (f of filters; track f.key) {
          <button
            type="button"
            [attr.aria-pressed]="filter() === f.key"
            (click)="filter.set(f.key)"
          >
            {{ f.label }} <span class="num">{{ count(f.key) }}</span>
          </button>
        }
      </div>

      @if (rows().length) {
        <ul class="rows">
          @for (row of rows(); track $index) {
            <li class="row">
              <div class="when">
                <strong class="num">{{ dateText(row.activity) }}</strong>
                @if (note(row.activity); as n) {
                  <small>{{ n }}</small>
                }
              </div>
              <div class="where">
                <span>{{ place(row.activity) }}</span>
                @if (row.activity.plantationName) {
                  <small>{{ row.activity.plantationName }}</small>
                }
              </div>
              <div class="what">
                <ui-status-pill [tone]="row.state.tone">{{ row.state.label }}</ui-status-pill>
                @if (row.activity.state === 'REALISEE') {
                  @if (anomaly(row.activity); as a) {
                    <small>{{ a }}</small>
                  }
                  @if (report(row.activity); as r) {
                    <small>Rapport : {{ r }}</small>
                  }
                }
              </div>
              <div class="act">
                @if (row.activity.realisationId) {
                  <button
                    ui-button
                    variant="secondary"
                    type="button"
                    [attr.aria-label]="'Voir la réalisation du ' + dateText(row.activity)"
                    (click)="open(row.activity)"
                  >
                    Détails
                  </button>
                }
              </div>
            </li>
          }
        </ul>
      } @else {
        <p class="none">
          Aucune occurrence dans ce filtre. Choisissez-en un autre pour voir les autres.
        </p>
      }

      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="close()">Fermer</button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    :host {
      display: contents;
    }
    .sum {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin: 0 0 14px;
    }
    .sum div {
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--canvas);
    }
    .sum dt {
      font-size: 11.5px;
      color: var(--ink-500);
    }
    .sum dd {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.3;
    }
    .sum dd.late {
      color: var(--red-700);
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }
    .filters button {
      padding: 5px 12px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--paper);
      color: var(--ink-500);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .filters button[aria-pressed='true'] {
      border-color: var(--green-300);
      background: var(--green-100);
      color: var(--green-ink);
    }
    .filters button:focus-visible,
    .rows button:focus-visible {
      outline: 2px solid var(--green-600);
      outline-offset: 2px;
    }
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .row {
      display: grid;
      grid-template-columns: 112px minmax(0, 1fr) minmax(120px, auto) auto;
      gap: 12px;
      align-items: center;
      padding: 12px 4px;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .when,
    .where,
    .what {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      min-width: 0;
    }
    small {
      font-size: 12px;
      color: var(--ink-500);
    }
    .where span {
      overflow-wrap: anywhere;
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .none {
      padding: 24px 4px;
      text-align: center;
      color: var(--ink-500);
      font-size: 13px;
    }
    @media (max-width: 640px) {
      .sum {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .row {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .where,
      .what {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class RealisationActivityPanel {
  protected readonly data = inject<RealisationActivityPanelData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef, { optional: true });
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly dateText = dateText;

  protected readonly subtitle = `${this.data.categoryLabel} · ${this.data.who}`;

  protected readonly filters: readonly { readonly key: PanelFilter; readonly label: string }[] = [
    { key: 'all', label: 'Toutes' },
    { key: 'done', label: 'Réalisées' },
    { key: 'late', label: 'En retard' },
    { key: 'today', label: 'Du jour' },
    { key: 'up', label: 'À venir' },
  ];

  /** Le filtre de l'indicateur d'où l'on vient devient celui du panneau. */
  protected readonly filter = signal<PanelFilter>(
    this.data.filter === 'all' ? 'all' : (this.data.filter as PanelFilter),
  );

  private readonly all = computed<readonly Row[]>(() =>
    this.data.group.items.map((activity) => ({
      activity,
      key: this.keyOf(activity),
      state: this.stateOf(activity),
    })),
  );

  protected readonly rows = computed(() =>
    this.all().filter((r) => this.filter() === 'all' || r.key === this.filter()),
  );

  protected count(key: PanelFilter): number {
    return key === 'all' ? this.all().length : this.all().filter((r) => r.key === key).length;
  }

  protected note(activity: TrackedActivity): string {
    return dateNote(activity);
  }

  protected place(activity: TrackedActivity): string {
    return placeText(activity);
  }

  protected anomaly(activity: TrackedActivity): string {
    const view = anomalyView(activity);
    return view.label === 'Aucune' ? '' : view.label;
  }

  protected report(activity: TrackedActivity): string {
    return activity.reportStatus ? reportView(activity).label : '';
  }

  protected open(activity: TrackedActivity): void {
    this.dialog.open<unknown, RealisationDialogData>(RealisationDialog, {
      data: { activity, who: this.data.who },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  protected close(): void {
    this.ref?.close();
  }

  /** « Du jour » prime : une activité prévue aujourd'hui n'est ni « à venir » ni en retard. */
  private keyOf(activity: TrackedActivity): PanelFilter {
    if (activity.state === 'REALISEE') {
      return 'done';
    }
    if (activity.state === 'EN_RETARD') {
      return 'late';
    }
    return isToday(activity, this.data.today) ? 'today' : 'up';
  }

  private stateOf(activity: TrackedActivity): { label: string; tone: Tone } {
    if (activity.state === 'EN_RETARD') {
      const days = daysLate(activity, this.data.today);
      return { label: `En retard · ${days} j`, tone: 'red' };
    }
    if (activity.state !== 'REALISEE' && isToday(activity, this.data.today)) {
      return { label: 'Aujourd’hui', tone: 'amber' };
    }
    return STATE_VIEW[activity.state];
  }
}
