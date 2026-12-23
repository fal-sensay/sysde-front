import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { LateRow } from '../data/dashboard.sector';

/** Retards par collaborateur : une barre par personne, à l'échelle du plus en retard. */
@Component({
  selector: 'sysde-sector-lateness',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <ul>
        @for (row of rows(); track row.id; let i = $index) {
          <li [style.animation-delay.ms]="i * 80">
            <span class="name">{{ row.name }}</span>
            <span
              class="bar"
              role="img"
              [attr.aria-label]="row.name + ' : ' + row.late + ' en retard sur ' + row.planned"
            >
              <i [style.width.%]="(row.late * 100) / largest()"></i>
            </span>
            <strong>{{ row.late }}</strong>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      padding-top: 14px;
    }

    .empty {
      margin: 0;
      font-size: 13.5px;
      color: var(--ink-500);
    }

    @keyframes row-in {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }

    @keyframes bar-fill {
      from {
        transform: scaleX(0);
      }
    }

    ul {
      display: grid;
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      animation: row-in 0.5s var(--ease) backwards;
      display: grid;
      grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 24px;
      align-items: center;
      gap: 12px;
      font-size: 13.5px;
    }

    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
      color: var(--ink-700);
    }

    // Au survol de la ligne, la barre s'épaissit en douceur.
    .bar {
      transition: transform 0.25s var(--ease);
    }

    li:hover .bar {
      transform: scaleY(1.4);
    }

    .bar {
      height: 14px;
      overflow: hidden;
      border-radius: 4px;
      background: var(--neutral-100);
    }

    .bar i {
      display: block;
      height: 100%;
      transform-origin: left;
      background: var(--chart-violet);
      animation: bar-fill 0.8s var(--ease) 0.2s backwards;
    }

    strong {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    @media (prefers-reduced-motion: reduce) {
      .bar,
      .bar i {
        transition: none;
      }

      li,
      .bar i {
        animation: none;
      }
    }
  `,
})
export class SectorLatenessComponent {
  readonly emptyText = input("Aucun retard dans l'équipe.");
  readonly rows = input.required<readonly LateRow[]>();

  protected readonly largest = computed(() => Math.max(1, ...this.rows().map((r) => r.late)));
}
