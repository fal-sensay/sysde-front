import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatDecimal } from '@shared/util/format';

import type { LotArea } from '../data/dashboard.plantations';

/**
 * Superficie par secteur (chef de département), sur deux colonnes : pour chaque secteur, son nom, la part géolocalisée,
 * une barre en saignée (CER) / jeunes plantations (CNER) à l'échelle du plus grand secteur et le total en hectares ;
 * légende et total général dessous. Les secteurs arrivent du plus grand au plus petit et se lisent ligne par ligne.
 */
@Component({
  selector: 'sysde-sector-areas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sectors().length === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <ul class="sectors">
        @for (row of sectors(); track row.label; let i = $index) {
          <li [style.animation-delay.ms]="i * 80">
            <span class="name">
              <strong>{{ row.label }}</strong>
              <small>{{ row.geoShare ?? 0 }} % géolocalisées</small>
            </span>
            <span
              class="bar"
              role="img"
              [attr.aria-label]="
                row.label +
                ' : ' +
                format(row.tapping) +
                ' ha en saignée, ' +
                format(row.young) +
                ' ha de jeunes plantations'
              "
            >
              <i
                class="tapping"
                [style.width.%]="share(row.tapping)"
                [attr.title]="'En saignée : ' + format(row.tapping) + ' ha'"
              ></i>
              <i
                class="young"
                [style.width.%]="share(row.young)"
                [attr.title]="'Jeunes plantations : ' + format(row.young) + ' ha'"
              ></i>
            </span>
            <strong class="total">{{ format(row.total) }}</strong>
          </li>
        }
      </ul>
      <div class="foot">
        <span class="legend">
          <span><i class="swatch tapping"></i>En saignée (CER)</span>
          <span><i class="swatch young"></i>Jeunes plantations (CNER)</span>
        </span>
        <span class="sum">
          <strong>{{ format(totals().total) }} ha</strong> · {{ sectors().length }}
          {{ sectors().length > 1 ? 'secteurs' : 'secteur' }}
        </span>
      </div>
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

    .sectors {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px 48px;
      margin: 0;
      padding: 0;
      list-style: none;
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

    li {
      animation: row-in 0.5s var(--ease) backwards;
      display: grid;
      grid-template-columns: minmax(110px, 30%) minmax(0, 1fr) auto;
      align-items: center;
      gap: 16px;
    }

    .name {
      display: grid;
      min-width: 0;
      gap: 2px;
    }

    .name strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--ink-900);
    }

    .name small {
      font-size: 12px;
      color: var(--ink-500);
    }

    // Au survol de la ligne, la barre s'épaissit en douceur.
    .bar {
      transition: transform 0.25s var(--ease);
    }

    li:hover .bar {
      transform: scaleY(1.4);
    }

    .bar:hover i:not(:hover) {
      opacity: 0.4;
    }

    .bar i {
      transition: opacity 0.25s var(--ease);
    }

    .bar {
      display: flex;
      height: 14px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--neutral-100);
    }

    .bar i {
      display: block;
      height: 100%;
      transform-origin: left;
      animation: bar-fill 0.8s var(--ease) 0.2s backwards;
    }

    .tapping {
      background: var(--chart-green);
    }

    .young {
      background: var(--chart-mint);
    }

    .total {
      min-width: 48px;
      text-align: right;
      font-size: 13.5px;
      font-variant-numeric: tabular-nums;
    }

    .foot {
      animation: row-in 0.5s var(--ease) 0.3s backwards;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 24px;
      margin-top: 16px;
      font-size: 13px;
      color: var(--ink-500);
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 24px;
    }

    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }

    .sum strong {
      color: var(--ink-900);
    }

    @media (max-width: 900px) {
      .sectors {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .bar,
      .bar i {
        transition: none;
      }

      li,
      .bar i,
      .foot {
        animation: none;
      }
    }
  `,
})
export class SectorAreasComponent {
  readonly sectors = input.required<readonly LotArea[]>();
  readonly totals = input.required<Omit<LotArea, 'lot'>>();
  readonly emptyText = input('Aucune plantation à afficher pour votre opérateur.');

  private readonly largest = computed(() => Math.max(1, ...this.sectors().map((s) => s.total)));

  protected format(hectares: number): string {
    return formatDecimal(hectares);
  }

  protected share(hectares: number): number {
    return (hectares * 100) / this.largest();
  }
}
