import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { CHART_COLOR_VAR, type ChartTone } from '@shared/models/tone';
import { formatInteger, formatPercentRounded } from '@shared/util/format';

/** Teinte d'une part : les teintes de série, plus rouge, ambre et neutre pour des états (rejeté, brouillon…). */
export type DonutTone = ChartTone | 'red' | 'amber' | 'neutral';

const DONUT_COLOR_VAR: Readonly<Record<DonutTone, string>> = {
  ...CHART_COLOR_VAR,
  red: 'var(--red-700)',
  amber: 'var(--amber-700)',
  neutral: 'var(--ink-300)',
};

export interface DonutSlice {
  readonly name: string;
  readonly value: number;
  readonly tone: DonutTone;
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

/** Anneau de répartition avec total au centre et légende chiffrée. */
@Component({
  selector: 'ui-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-donut' },
  template: `
    <figure class="figure">
      <svg viewBox="0 0 140 140" role="img" [attr.aria-label]="ariaLabel()" focusable="false">
        <circle class="track" cx="70" cy="70" [attr.r]="radius" />
        @for (arc of drawnArcs(); track arc.name) {
          <circle
            class="arc"
            cx="70"
            cy="70"
            [attr.r]="radius"
            [class.on]="active() === arc.name"
            [class.dim]="active() !== null && active() !== arc.name"
            [attr.stroke]="arc.color"
            [attr.stroke-dasharray]="arc.dash"
            [attr.stroke-dashoffset]="arc.offset"
            (mouseenter)="active.set(arc.name)"
            (mouseleave)="active.set(null)"
          />
        }
        <text class="total" x="70" y="68" text-anchor="middle">
          {{ activeArc()?.share ?? totalLabel() }}
        </text>
        <text class="caption" x="70" y="86" text-anchor="middle">
          {{ activeArc()?.name ?? caption() }}
        </text>
      </svg>
      <figcaption class="legend">
        @for (arc of arcs(); track arc.name) {
          <p
            class="row"
            [class.on]="active() === arc.name"
            (mouseenter)="active.set(arc.name)"
            (mouseleave)="active.set(null)"
          >
            <span class="swatch" [style.background]="arc.color"></span>
            <span class="name">{{ arc.name }}</span>
            @if (showValues()) {
              <strong>{{ arc.value }}</strong>
              <span class="share">{{ arc.share }}</span>
            } @else {
              <strong>{{ arc.share }}</strong>
            }
          </p>
        }
      </figcaption>
    </figure>
  `,
  styleUrl: './donut.component.scss',
})
export class DonutComponent {
  readonly slices = input.required<readonly DonutSlice[]>();
  readonly ariaLabel = input.required<string>();
  readonly caption = input('Total');
  /** Ajoute l'effectif de chaque part devant son pourcentage dans la légende. */
  readonly showValues = input(false);

  protected readonly radius = RADIUS;
  /** Part survolée (anneau ou légende) : elle s'épaissit, les autres s'estompent, le centre indique sa part. */
  protected readonly active = signal<string | null>(null);

  private readonly total = computed(() => this.slices().reduce((sum, s) => sum + s.value, 0));
  protected readonly totalLabel = computed(() => formatInteger(this.total()));

  protected readonly activeArc = computed(() => this.arcs().find((a) => a.name === this.active()));

  /** Une part vide ne se dessine pas (le bout arrondi laisserait un point). */
  protected readonly drawnArcs = computed(() => this.arcs().filter((a) => a.drawn));

  protected readonly arcs = computed(() => {
    const total = this.total();
    let consumed = 0;
    return this.slices().map((slice) => {
      const fraction = total > 0 ? slice.value / total : 0;
      const length = Math.max(0, fraction * CIRCUMFERENCE - GAP);
      const arc = {
        name: slice.name,
        color: DONUT_COLOR_VAR[slice.tone],
        value: slice.value,
        dash: `${length} ${CIRCUMFERENCE - length}`,
        // Chaque part est décalée d'une demi-coupure : l'espace se partage de part et d'autre.
        offset: -(consumed + GAP / 2),
        drawn: fraction > 0,
        share: formatPercentRounded(fraction),
      };
      consumed += fraction * CIRCUMFERENCE;
      return arc;
    });
  });
}
