import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
} from '@angular/core';

import type { ShareOfThree } from '../../planning/data/realisation.dashboard';

interface Row {
  readonly key: keyof ShareOfThree;
  readonly label: string;
  readonly color: string;
}

/** Durée du tracé complet de l'anneau, en secondes. */
const DRAW_SECONDS = 1.1;

const ROWS: readonly Row[] = [
  { key: 'done', label: 'Réalisées', color: 'var(--chart-green)' },
  { key: 'late', label: 'En retard', color: 'var(--chart-violet)' },
  { key: 'remaining', label: 'Restantes', color: 'var(--chart-mint)' },
];

/**
 * Avancement du planning du chef secteur : part, en pour cent, des activités réalisées, en retard et restantes
 * (somme 100), en un anneau puis une ligne par catégorie.
 */
@Component({
  selector: 'sysde-planning-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (planned() === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <svg
        class="ring"
        viewBox="0 0 100 100"
        role="img"
        focusable="false"
        [attr.aria-label]="
          'Avancement du planning : ' +
          percent().done +
          ' % réalisées, ' +
          percent().late +
          ' % en retard, ' +
          percent().remaining +
          ' % restantes'
        "
      >
        <circle class="track" cx="50" cy="50" r="40" fill="none" stroke-width="14" />
        @for (arc of arcs(); track arc.key) {
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke-width="14"
            [attr.stroke]="arc.color"
            [attr.stroke-dasharray]="arc.dash"
            [attr.stroke-dashoffset]="arc.offset"
            [style.animation-delay.s]="arc.delay"
            [style.animation-duration.s]="arc.duration"
          />
        }
        <text class="total" x="50" y="50" text-anchor="middle" transform="rotate(90 50 50)">
          {{ planned() }}
        </text>
        <text class="caption" x="50" y="62" text-anchor="middle" transform="rotate(90 50 50)">
          activités
        </text>
      </svg>
      <ul class="legend">
        @for (row of rows; track row.key; let i = $index) {
          <li [style.animation-delay.ms]="200 + i * 80">
            <span class="name"
              ><span class="swatch" [style.background]="row.color"></span>{{ row.label }}</span
            >
            <strong>{{ percent()[row.key] }} %</strong>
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

    @keyframes arc-draw {
      from {
        stroke-dasharray: 0 251.33;
      }
    }

    @keyframes fade-in {
      from {
        opacity: 0;
      }
    }

    .ring {
      display: block;
      width: 180px;
      height: 180px;
      margin: 0 auto;
      transform: rotate(-90deg);
      transition: transform 0.35s var(--ease);
    }

    // Au survol, l'anneau grossit légèrement.
    :host(:hover) .ring {
      transform: rotate(-90deg) scale(1.04);
    }

    .ring text {
      animation: fade-in 0.6s var(--ease) 0.5s backwards;
    }

    .track {
      stroke: var(--neutral-100);
      animation: fade-in 0.5s var(--ease) backwards;
    }

    .total {
      font-size: 17px;
      font-weight: 700;
      fill: var(--ink-900);
    }

    .caption {
      font-size: 7px;
      fill: var(--ink-500);
    }

    .legend {
      display: grid;
      gap: 10px;
      margin: 18px 0 0;
      padding: 0;
      list-style: none;
      font-size: 13.5px;
    }

    .legend li {
      animation: row-in 0.5s var(--ease) backwards;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .name {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--ink-700);
    }

    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }

    strong {
      font-variant-numeric: tabular-nums;
    }

    @media (prefers-reduced-motion: reduce) {
      .ring circle,
      .ring text,
      .legend li {
        animation: none !important;
      }
    }
  `,
})
export class PlanningProgressComponent {
  readonly percent = input.required<ShareOfThree>();
  /** Nombre d'activités prévues : à zéro, rien à répartir. */
  readonly planned = input.required<number>();
  /** Texte affiché quand il n'y a rien à répartir. */
  readonly emptyText = input('Aucune activité au planning cette année.');

  protected readonly rows = ROWS;
  /** Parts du disque : circonférence du cercle (r = 40) répartie selon les pourcentages. */
  protected readonly arcs = computed(() => {
    const circumference = 2 * Math.PI * 40;
    let consumed = 0;
    return ROWS.map((row) => {
      const length = (this.percent()[row.key] / 100) * circumference;
      const arc = {
        key: row.key,
        color: row.color,
        dash: `${length} ${circumference - length}`,
        offset: -consumed,
        // Les arcs se tracent l'un après l'autre, dans le sens de lecture de l'anneau.
        delay: 0.2 + (consumed / circumference) * DRAW_SECONDS,
        duration: Math.max(0.05, (this.percent()[row.key] / 100) * DRAW_SECONDS),
      };
      consumed += length;
      return arc;
    });
  });
}
