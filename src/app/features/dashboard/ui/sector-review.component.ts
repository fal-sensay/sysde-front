import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { ReviewRow } from '../data/dashboard.sector';

/** Plannings et activités soumis au chef secteur : un collaborateur par ligne, avec ce qui attend sa décision. */
@Component({
  selector: 'sysde-sector-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().length === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <ul>
        @for (row of rows(); track row.id; let i = $index) {
          <li [style.animation-delay.ms]="i * 80">
            <span class="avatar" aria-hidden="true">{{ row.initials }}</span>
            <span class="who">
              <strong>{{ row.name }}</strong>
              <span>{{ row.detail }}</span>
            </span>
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

    ul {
      display: grid;
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      animation: row-in 0.5s var(--ease) backwards;
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--green-50);
      color: var(--green-ink);
      font-size: 12px;
      font-weight: 700;
    }

    .who {
      display: grid;
      min-width: 0;
      font-size: 12.5px;
      color: var(--ink-500);
    }

    .who strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13.5px;
      color: var(--ink-900);
    }

    @media (prefers-reduced-motion: reduce) {
      li {
        animation: none;
      }
    }
  `,
})
export class SectorReviewComponent {
  readonly emptyText = input('Aucun planning à valider.');
  readonly rows = input.required<readonly ReviewRow[]>();
}
