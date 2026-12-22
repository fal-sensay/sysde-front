import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { Tone } from '@shared/models/tone';

import { CardComponent } from '../card/card.component';
import { DeltaPillComponent } from '../delta-pill/delta-pill.component';
import { IconTileComponent } from '../icon-tile/icon-tile.component';
import type { IconName } from '../icon/icon.registry';
import { SparklineComponent } from '../sparkline/sparkline.component';

/** Indicateur clé : libellé, grande valeur, variation et tendance. */
@Component({
  selector: 'ui-kpi-card',
  imports: [CardComponent, DeltaPillComponent, IconTileComponent, SparklineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-kpi-card' },
  template: `
    <ui-card>
      <div class="top">
        <ui-icon-tile [icon]="icon()" [tone]="tone()" />
        @if (delta() !== null) {
          <ui-delta-pill [value]="delta()!" />
        }
      </div>
      <p class="label">{{ label() }}</p>
      <div class="bottom">
        <p class="value">{{ value() }}</p>
        @if (trend().length > 1) {
          <ui-sparkline [values]="trend()" />
        }
      </div>
      @if (hint()) {
        <p class="hint">{{ hint() }}</p>
      }
    </ui-card>
  `,
  styles: `
    :host {
      display: block;
    }
    ui-card {
      height: 100%;
      transition:
        transform 0.3s var(--ease),
        box-shadow 0.3s var(--ease);
    }
    /* Au survol : la carte grossit légèrement. */
    :host(:hover) ui-card {
      transform: scale(1.03);
      box-shadow: var(--shadow-card-hover);
    }
    @media (prefers-reduced-motion: reduce) {
      ui-card {
        transition: none;
      }
      :host(:hover) ui-card {
        transform: none;
      }
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .label {
      margin-top: 16px;
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-500);
    }
    .bottom {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
      margin-top: 6px;
    }
    .value {
      font-size: 28px;
      font-weight: 700;
      white-space: nowrap;
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
    .hint {
      margin-top: 10px;
      font-size: 12px;
      color: var(--ink-500);
    }
  `,
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  /** Variation en %, absente quand l'indicateur n'a pas de période de comparaison. */
  readonly delta = input<number | null>(null);
  readonly icon = input.required<IconName>();
  readonly tone = input<Tone>('green');
  readonly trend = input<readonly number[]>([]);
  readonly hint = input<string>();
}
