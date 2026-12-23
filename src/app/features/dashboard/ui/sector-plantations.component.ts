import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatDecimal } from '@shared/util/format';

import type { LotArea } from '../data/dashboard.plantations';

/**
 * Superficie du secteur par lot, en hectares : une barre par lot, répartie entre plantations en saignée (CER) et
 * jeunes plantations (CNER), à l'échelle du plus grand lot ; légende et totaux dessous.
 */
@Component({
  selector: 'sysde-sector-plantations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (lots().length === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <ul class="lots">
        @for (row of lots(); track row.label ?? row.lot; let i = $index) {
          <li [style.animation-delay.ms]="i * 80">
            <span class="lot">{{ row.label ?? 'Lot ' + row.lot }}</span>
            <span
              class="bar"
              role="img"
              [attr.aria-label]="
                (row.label ?? 'Lot ' + row.lot) +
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
            <strong class="total">{{ format(row.total) }} ha</strong>
          </li>
        }
      </ul>
      <dl class="legend">
        <div>
          <dt><span class="swatch tapping"></span>En saignée (CER)</dt>
          <dd>{{ format(totals().tapping) }} ha</dd>
        </div>
        <div>
          <dt><span class="swatch young"></span>Jeunes plantations (CNER)</dt>
          <dd>{{ format(totals().young) }} ha</dd>
        </div>
      </dl>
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

    .lots {
      display: grid;
      gap: 14px;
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
      grid-template-columns: minmax(48px, 30%) minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
      font-size: 13.5px;
    }

    .lot {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
      color: var(--ink-700);
    }

    .bar {
      display: flex;
      height: 14px;
      overflow: hidden;
      border-radius: 4px;
      background: var(--neutral-100);
    }

    // Au survol, la barre s'épaissit ; la part pointée reste nette, l'autre s'estompe.
    .bar {
      transition: transform 0.25s var(--ease);
    }

    li:hover .bar {
      transform: scaleY(1.4);
    }

    .bar:hover i:not(:hover) {
      opacity: 0.4;
    }

    li:hover .lot,
    li:hover .total {
      color: var(--ink-900);
    }

    .bar i {
      transition: opacity 0.25s var(--ease);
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
      min-width: 64px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .legend {
      animation: row-in 0.5s var(--ease) 0.3s backwards;
      display: grid;
      gap: 8px;
      margin: 18px 0 0;
      padding-top: 14px;
      border-top: 1px solid var(--line);
      font-size: 13px;
    }

    .legend div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .legend dt {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--ink-700);
    }

    .legend dd {
      margin: 0;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }

    @media (prefers-reduced-motion: reduce) {
      li,
      .bar i,
      .legend {
        animation: none;
        transition: none;
      }
    }
  `,
})
export class SectorPlantationsComponent {
  readonly lots = input.required<readonly LotArea[]>();
  readonly emptyText = input('Aucune plantation à afficher pour ce secteur.');
  readonly totals = input.required<Omit<LotArea, 'lot'>>();

  private readonly largest = computed(() => Math.max(1, ...this.lots().map((l) => l.total)));

  protected format(hectares: number): string {
    return formatDecimal(hectares);
  }

  /** Largeur, en % de la piste, d'une part de barre : le plus grand lot remplit toute la piste. */
  protected share(hectares: number): number {
    return (hectares * 100) / this.largest();
  }
}
