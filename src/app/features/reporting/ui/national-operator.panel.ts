import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { IconComponent } from '@shared/ui/icon/icon.component';
import { formatPercentRounded } from '@shared/util/format';

import { ACTIVITY_CATEGORY_LABEL } from '../../settings/data/settings.constants';
import type { ActivityCategory } from '../../settings/data/settings.models';
import { splitOf, tallyOf } from '../data/department-analysis';
import {
  FAMILY_ORDER,
  OPERATOR_STATUS_LABEL,
  postesOf,
  type OperatorCell,
  type OperatorLine,
} from '../data/national-analysis';

export interface NationalOperatorPanelData {
  /** Les opérateurs dans l'ordre du tableau, pour passer au précédent ou au suivant. */
  readonly lines: readonly OperatorLine[];
  readonly index: number;
  /** Groupes de la période (tous opérateurs, déjà limités au poste choisi). */
  readonly cells: readonly OperatorCell[];
  /** Intitulé de la période (« Année 2026 », « Mars 2026 »). */
  readonly period: string;
}

/** Détail d'un opérateur : une famille d'activité par onglet, puis ses postes (réalisées, en retard, restantes). */
@Component({
  selector: 'sysde-national-operator-panel',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <span class="avatar" aria-hidden="true">{{ line().acronym.slice(0, 2) }}</span>
      <div class="who">
        <h2>{{ line().acronym }}</h2>
        <p>{{ subtitle() }}</p>
      </div>
      <div class="step">
        <button
          type="button"
          class="ib"
          aria-label="Opérateur précédent"
          [disabled]="index() === 0"
          (click)="move(-1)"
        >
          <ui-icon name="chevronLeft" />
        </button>
        <button
          type="button"
          class="ib"
          aria-label="Opérateur suivant"
          [disabled]="index() === data.lines.length - 1"
          (click)="move(1)"
        >
          <ui-icon name="chevronRight" />
        </button>
        <button type="button" class="ib" aria-label="Fermer" (click)="close()">
          <ui-icon name="close" />
        </button>
      </div>
    </header>

    <div class="body">
      <p class="intro">{{ data.period }} · {{ status() }} · taux {{ pct(line().rate) }}</p>
      <section class="grp" aria-label="Activités par famille">
        <div class="tabs" role="tablist">
          @for (f of families; track f; let i = $index) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="i === family()"
              [class.on]="i === family()"
              (click)="family.set(i)"
            >
              {{ label(f) }}
              <span class="c">{{ planned(f) }}</span>
            </button>
          }
        </div>

        @if (total().planned > 0) {
          <p class="big">
            {{ total().planned }} <small>{{ total().planned > 1 ? 'prévues' : 'prévue' }}</small>
          </p>
          <div class="stack" aria-hidden="true">
            <span data-kind="done" [style.width.%]="split().done"></span>
            <span data-kind="late" [style.width.%]="split().late"></span>
            <span data-kind="rest" [style.width.%]="split().remaining"></span>
          </div>
          <ul class="legend">
            <li>
              <i class="dot" data-kind="done"></i>Réalisées
              <span
                ><b>{{ total().done }}</b> · {{ split().done }} %</span
              >
            </li>
            <li>
              <i class="dot" data-kind="late"></i>En retard
              <span
                ><b>{{ total().late }}</b> · {{ split().late }} %</span
              >
            </li>
            <li>
              <i class="dot" data-kind="rest"></i>Restantes
              <span
                ><b>{{ total().remaining }}</b> · {{ split().remaining }} %</span
              >
            </li>
          </ul>

          <h3 class="sub">Par poste</h3>
          @for (p of postes(); track p.profile) {
            <div class="pr">
              <b>{{ p.label }}</b>
              <span class="stack" aria-hidden="true">
                <span data-kind="done" [style.width.%]="p.split.done"></span>
                <span data-kind="late" [style.width.%]="p.split.late"></span>
                <span data-kind="rest" [style.width.%]="p.split.remaining"></span>
              </span>
              <span class="n">{{ p.split.done }} %</span>
            </div>
          }
        } @else {
          <p class="empty">Aucune activité de cette famille sur la période.</p>
        }
      </section>
    </div>
  `,
  styleUrls: ['./sector-collaborator.panel.scss'],
  styles: `
    .big {
      margin: 14px 0 0;
      font-size: 30px;
      font-weight: 700;
      line-height: 1.1;

      small {
        font-size: 13px;
        font-weight: 500;
        color: var(--ink-500);
      }
    }

    .stack {
      display: flex;
      height: 8px;
      margin-top: 12px;
      overflow: hidden;
      border-radius: 99px;
      background: var(--green-100);
      gap: 2px;

      > span {
        display: block;
        height: 100%;

        &[data-kind='done'] {
          background: var(--green-700);
        }

        &[data-kind='late'] {
          background: var(--chart-violet);
        }

        &[data-kind='rest'] {
          background: var(--green-300);
        }
      }
    }

    .legend {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 14px 0 0;
      padding: 0;
      list-style: none;
      font-size: 13.5px;

      li {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--ink-700);
      }

      li > span {
        margin-left: auto;
        color: var(--ink-500);
        font-variant-numeric: tabular-nums;
      }

      b {
        color: var(--ink-900, var(--ink-700));
      }
    }

    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;

      &[data-kind='done'] {
        background: var(--green-700);
      }

      &[data-kind='late'] {
        background: var(--chart-violet);
      }

      &[data-kind='rest'] {
        background: var(--green-300);
      }
    }

    .grp .sub {
      margin: 26px 0 4px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: var(--ink-500);
    }

    .pr {
      display: grid;
      grid-template-columns: 150px minmax(0, 1fr) 48px;
      align-items: center;
      gap: 12px;
      padding: 10px 0;
      border-top: 1px solid var(--line);
      font-size: 13.5px;

      .stack {
        margin-top: 0;
      }

      .n {
        text-align: right;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
    }
  `,
})
export class NationalOperatorPanel {
  protected readonly data = inject<NationalOperatorPanelData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef, { optional: true });

  protected readonly families = FAMILY_ORDER;
  protected readonly index = signal(this.data.index);
  protected readonly family = signal(0);

  protected readonly line = computed(() => this.data.lines[this.index()]!);
  protected readonly status = computed(() => OPERATOR_STATUS_LABEL[this.line().tone]);
  protected readonly subtitle = computed(() => {
    const l = this.line();
    return `${l.name} · ${l.sectors} secteur${l.sectors > 1 ? 's' : ''} · ${l.collaborators} collaborateur${l.collaborators > 1 ? 's' : ''}`;
  });

  private readonly mine = computed(() =>
    this.data.cells.filter((c) => c.operatorId === this.line().id),
  );
  private readonly inFamily = computed(() =>
    this.mine().filter((c) => c.category === this.families[this.family()]),
  );
  protected readonly total = computed(() => tallyOf(this.inFamily()));
  protected readonly split = computed(() => splitOf(this.total()));
  protected readonly postes = computed(() => postesOf(this.inFamily()));
  protected readonly pct = formatPercentRounded;

  protected label(family: string): string {
    return ACTIVITY_CATEGORY_LABEL[family as ActivityCategory] ?? family;
  }

  protected planned(family: string): number {
    return tallyOf(this.mine().filter((c) => c.category === family)).planned;
  }

  protected move(step: number): void {
    this.index.update((i) => i + step);
  }

  protected close(): void {
    this.ref?.close();
  }
}
