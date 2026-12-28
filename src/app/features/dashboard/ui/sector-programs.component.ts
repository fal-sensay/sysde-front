import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import type { Tone } from '@shared/models/tone';

import type { RateTone } from '../../reporting/data/department-analysis';
import type { SectorProgramRow } from '../data/dashboard.sector';

const TONE: Readonly<Record<RateTone, Tone>> = {
  green: 'green',
  amber: 'amber',
  red: 'red',
  neutral: 'neutral',
};

const LABEL: Readonly<Record<RateTone, string>> = {
  green: 'À jour',
  amber: 'Léger retard',
  red: 'En retard',
  neutral: 'Sans prévu',
};

/** Programme de l'année par secteur : réalisation, taux, retards et statut, les plus en retard d'abord. */
@Component({
  selector: 'sysde-sector-programs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusPillComponent],
  template: `
    @if (rows().length === 0) {
      <p class="empty">Aucun {{ firstColumn().toLowerCase() }} à afficher.</p>
    } @else {
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ firstColumn() }}</th>
              <th scope="col">Réalisation</th>
              <th scope="col" class="num">Taux</th>
              <th scope="col" class="num">Retards</th>
              <th scope="col">Statut</th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.id; let i = $index) {
              <tr [style.animation-delay.ms]="i * 70">
                <th scope="row">{{ row.name }}</th>
                <td>
                  <span class="real">
                    <span
                      class="bar"
                      role="img"
                      [attr.aria-label]="row.done + ' réalisées sur ' + row.planned + ' prévues'"
                    >
                      <i [attr.data-tone]="row.tone" [style.width.%]="(row.rate ?? 0) * 100"></i>
                    </span>
                    <span class="count"
                      ><b>{{ row.done }}</b> / {{ row.planned }}</span
                    >
                  </span>
                </td>
                <td class="num">
                  <strong>{{ row.rate === null ? '—' : round(row.rate) + ' %' }}</strong>
                </td>
                <td class="num" [class.late]="row.late > 0">{{ row.late }}</td>
                <td>
                  <ui-status-pill [tone]="tone[row.tone]">{{ label[row.tone] }}</ui-status-pill>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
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
        transform: translateY(10px);
      }
    }

    @keyframes bar-fill {
      from {
        transform: scaleX(0);
      }
    }

    .scroll {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
    }

    th,
    td {
      padding: 12px 10px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      vertical-align: middle;
      white-space: nowrap;
    }

    thead th {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-500);
    }

    tbody tr {
      animation: row-in 0.5s var(--ease) backwards;
    }

    tbody tr:last-child > * {
      border-bottom: 0;
    }

    tbody th {
      font-weight: 600;
      color: var(--ink-700);
    }

    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .late {
      font-weight: 700;
      color: var(--red-700);
    }

    .real {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 190px;
    }

    // Au survol de la ligne, la barre s'épaissit en douceur.
    .bar {
      transition: transform 0.25s var(--ease);
    }

    tr:hover .bar {
      transform: scaleY(1.4);
    }

    .bar {
      flex: 1;
      height: 12px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--line);
    }

    .bar i {
      display: block;
      height: 100%;
      border-radius: 999px;
      transform-origin: left;
      animation: bar-fill 0.8s var(--ease) 0.2s backwards;
      background: var(--chart-green);
    }

    .bar i[data-tone='amber'] {
      background: var(--amber-700);
    }

    .bar i[data-tone='red'] {
      background: var(--red-700);
    }

    .count {
      min-width: 56px;
      text-align: right;
      font-size: 12.5px;
      color: var(--ink-500);
      font-variant-numeric: tabular-nums;
    }

    .count b {
      color: var(--ink-900);
    }

    @media (prefers-reduced-motion: reduce) {
      .bar,
      .bar i {
        transition: none;
      }

      tbody tr,
      .bar i {
        animation: none;
      }
    }
  `,
})
export class SectorProgramsComponent {
  readonly rows = input.required<readonly SectorProgramRow[]>();
  /** Intitulé de la première colonne : « Secteur » (chef de département) ou « Opérateur » (administrateur). */
  readonly firstColumn = input('Secteur');

  protected readonly tone = TONE;
  protected readonly label = LABEL;

  protected round(rate: number): number {
    return Math.round(rate * 100);
  }
}
