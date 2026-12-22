import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { BreakdownRow } from '../../reporting/data/department-analysis';

/** Répartition des activités par catégorie : une barre réalisées / en retard / restantes par ligne. */
@Component({
  selector: 'sysde-category-breakdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length === 0) {
      <p class="empty">Aucune activité au programme de ce mois.</p>
    } @else {
      <ul>
        @for (row of rows(); track row.key; let i = $index) {
          <li [style.animation-delay.ms]="i * 100">
            <span class="name">
              <strong>{{ row.label }}</strong>
              <span>{{ row.planned }} prévues</span>
            </span>
            <span
              class="seg"
              role="img"
              [attr.aria-label]="
                row.label +
                ' : ' +
                row.done +
                ' réalisées, ' +
                row.late +
                ' en retard, ' +
                row.remaining +
                ' restantes'
              "
            >
              <i class="done" [style.flex-grow]="row.done"></i>
              <i class="late" [style.flex-grow]="row.late"></i>
              <i class="rest" [style.flex-grow]="row.remaining"></i>
            </span>
            <span class="nums">
              <span
                ><b>{{ row.done }}</b> réalisées · {{ row.split.done }} %</span
              >
              <span
                ><b>{{ row.late }}</b> en retard · {{ row.split.late }} %</span
              >
              <span
                ><b>{{ row.remaining }}</b> restantes · {{ row.split.remaining }} %</span
              >
            </span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      padding-top: 6px;
    }

    .empty {
      margin: 8px 0 0;
      font-size: 13.5px;
      color: var(--ink-500);
    }

    @keyframes row-in {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }

    @keyframes seg-reveal {
      from {
        clip-path: inset(0 100% 0 0);
      }
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      animation: row-in 0.5s var(--ease) backwards;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 14px 0;
      border-bottom: 1px solid var(--line);
    }

    li:last-child {
      border-bottom: 0;
    }

    .name {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .name strong {
      font-size: 14px;
    }

    .name span {
      font-size: 12px;
      color: var(--ink-500);
    }

    .seg {
      display: flex;
      gap: 2px;
      height: 14px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--line);
      animation: seg-reveal 0.8s var(--ease) 0.3s backwards;
    }

    .seg i {
      flex-basis: 0;
      min-width: 0;
    }

    .done {
      background: var(--chart-green);
    }

    .late {
      background: var(--red-700);
    }

    .rest {
      background: var(--green-300);
    }

    .nums {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 14px;
      font-size: 12px;
      color: var(--ink-500);
      font-variant-numeric: tabular-nums;
    }

    .nums b {
      font-weight: 700;
      color: var(--ink-900);
    }

    @media (prefers-reduced-motion: reduce) {
      li,
      .seg {
        animation: none;
      }
    }
  `,
})
export class CategoryBreakdownComponent {
  readonly rows = input.required<readonly BreakdownRow[]>();
}
