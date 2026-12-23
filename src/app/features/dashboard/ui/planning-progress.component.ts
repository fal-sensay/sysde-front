import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import type { ShareOfThree } from '../../planning/data/realisation.dashboard';

interface Row {
  readonly key: keyof ShareOfThree;
  readonly label: string;
  readonly color: string;
}

/** Espace entre deux parts, le long du cercle (circonférence 251,3) : l'anneau se lit comme un camembert découpé. */
const GAP = 3;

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
            class="arc"
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke-width="14"
            [class.on]="active() === arc.key"
            [class.dim]="active() !== null && active() !== arc.key"
            [attr.stroke]="arc.color"
            [attr.stroke-dasharray]="arc.dash"
            [attr.stroke-dashoffset]="arc.offset"
            [style.animation-delay.s]="arc.delay"
            [style.animation-duration.s]="arc.duration"
            (mouseenter)="active.set(arc.key)"
            (mouseleave)="active.set(null)"
          />
        }
        <text class="total" x="50" y="50" text-anchor="middle" transform="rotate(90 50 50)">
          {{ activeRow() ? percent()[activeRow()!.key] + ' %' : planned() }}
        </text>
        <text class="caption" x="50" y="62" text-anchor="middle" transform="rotate(90 50 50)">
          {{ activeRow()?.label?.toLowerCase() ?? 'activités' }}
        </text>
      </svg>
      <ul class="legend">
        @for (row of rows; track row.key; let i = $index) {
          <li
            [style.animation-delay.ms]="200 + i * 80"
            [class.on]="active() === row.key"
            (mouseenter)="active.set(row.key)"
            (mouseleave)="active.set(null)"
          >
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

    // Au survol d'une part (ou de sa ligne), elle s'épaissit et les autres s'estompent.
    .arc {
      cursor: pointer;
      transition:
        stroke-width 0.25s var(--ease),
        opacity 0.25s var(--ease);
    }

    .arc.on {
      stroke-width: 18;
    }

    .arc.dim {
      opacity: 0.4;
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

    .legend li.on {
      font-weight: 600;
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
  /** Part survolée (anneau ou légende) : le centre de l'anneau affiche son pourcentage. */
  protected readonly active = signal<keyof ShareOfThree | null>(null);
  protected readonly activeRow = computed(() => ROWS.find((r) => r.key === this.active()) ?? null);
  /** Parts du disque : circonférence du cercle (r = 40) répartie selon les pourcentages. */
  protected readonly arcs = computed(() => {
    const circumference = 2 * Math.PI * 40;
    const shown = ROWS.filter((row) => this.percent()[row.key] > 0);
    // Un seul arc (100 %) : un cercle plein, sans coupure.
    const gap = shown.length > 1 ? GAP : 0;
    let consumed = 0;
    return shown.map((row) => {
      const length = (this.percent()[row.key] / 100) * circumference;
      const visible = Math.max(0.5, length - gap);
      const arc = {
        key: row.key,
        color: row.color,
        dash: `${visible} ${circumference - visible}`,
        offset: -(consumed + gap / 2),
        // Les arcs se tracent l'un après l'autre, dans le sens de lecture de l'anneau.
        delay: 0.2 + (consumed / circumference) * DRAW_SECONDS,
        duration: Math.max(0.05, (this.percent()[row.key] / 100) * DRAW_SECONDS),
      };
      consumed += length;
      return arc;
    });
  });
}
