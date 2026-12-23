import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { CardComponent } from '@shared/ui/card/card.component';
import { IconTileComponent } from '@shared/ui/icon-tile/icon-tile.component';
import { formatPercentRounded } from '@shared/util/format';

import type { AnalysisView, RateTone } from '../data/department-analysis';

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

/** Écart à afficher sous le taux : « ▲ 3 points par rapport à novembre », « ▼ 6 points sous le secteur ». */
export interface AnalysisDelta {
  readonly points: number;
  readonly text: string;
}

/**
 * Tableau de bord d'un secteur pour le chef de département : prévues, réalisées, en retard et restantes ; taux de réalisation ;
 * par famille d'activité ; par lot ; par poste. Affichage seulement : les chiffres viennent de `buildAnalysisView`.
 */
@Component({
  selector: 'sysde-department-analysis',
  imports: [CardComponent, IconTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './department-analysis.component.html',
  styleUrl: './department-analysis.component.scss',
})
export class DepartmentAnalysisComponent {
  readonly view = input.required<AnalysisView>();
  /** « Secteur 01 · tous les lots » : nomme la sélection dans les sous-titres. */
  readonly scope = input.required<string>();
  readonly delta = input<AnalysisDelta | null>(null);
  /** Clic sur une ligne de comparaison : le numéro du lot ou l'identifiant du secteur. */
  readonly unitPicked = output<string>();

  protected readonly radius = RADIUS;
  protected readonly pct = formatPercentRounded;
  protected readonly unitHeading = computed(() =>
    this.view().unitKind === 'lot'
      ? 'Taux de réalisation par lot'
      : 'Taux de réalisation par secteur',
  );
  protected readonly unitHint = computed(() =>
    this.view().unitKind === 'lot'
      ? 'Un clic sur un lot l’applique au filtre.'
      : 'Un clic sur un secteur ouvre son détail.',
  );
  protected readonly totalLabel = computed(() =>
    this.view().unitKind === 'lot' ? 'Secteur' : 'Département',
  );
  protected readonly empty = computed(() => this.view().total.planned === 0);

  protected readonly cards = computed(() => {
    const { total, split } = this.view();
    return [
      {
        label: 'Prévues',
        value: total.planned,
        hint: 'activités au planning',
        icon: 'calendar',
        tone: 'neutral',
        color: '',
      },
      {
        label: 'Réalisées',
        value: total.done,
        hint: `${split.done} % des prévues`,
        icon: 'check',
        tone: 'green',
        color: 'ok',
      },
      {
        label: 'En retard',
        value: total.late,
        hint: `${split.late} % des prévues`,
        icon: 'clock',
        tone: 'red',
        color: 'bad',
      },
      {
        label: 'Restantes',
        value: total.remaining,
        hint: `${split.remaining} % des prévues`,
        icon: 'inbox',
        tone: 'green',
        color: '',
      },
    ] as const;
  });

  protected readonly legend = computed(() => {
    const { total, split } = this.view();
    return [
      {
        id: 'done',
        label: 'Réalisées',
        count: total.done,
        percent: split.done,
        color: 'var(--chart-green)',
      },
      {
        id: 'late',
        label: 'En retard',
        count: total.late,
        percent: split.late,
        color: 'var(--red-700)',
      },
      {
        id: 'rest',
        label: 'Restantes',
        count: total.remaining,
        percent: split.remaining,
        color: 'var(--green-300)',
      },
    ] as const;
  });

  /** Part survolée (anneau ou légende) : elle s'épaissit, les autres s'estompent, le centre indique sa part. */
  protected readonly active = signal<string | null>(null);
  protected readonly hovered = computed(
    () => this.legend().find((r) => r.id === this.active()) ?? null,
  );

  protected readonly arcs = computed(() => {
    const { total } = this.view();
    let consumed = 0;
    return this.legend().map((row) => {
      const fraction = total.planned > 0 ? row.count / total.planned : 0;
      const length = fraction > 0 ? Math.max(0, fraction * CIRCUMFERENCE - GAP) : 0;
      const arc = {
        id: row.id,
        color: row.color,
        dash: `${length} ${CIRCUMFERENCE - length}`,
        offset: -consumed,
      };
      consumed += fraction * CIRCUMFERENCE;
      return arc;
    });
  });

  protected readonly ringLabel = computed(() => {
    const { split } = this.view();
    return `${split.done} % réalisées, ${split.late} % en retard, ${split.remaining} % restantes`;
  });

  protected readonly rateText = computed(() => {
    const rate = this.view().rate;
    return rate === null ? '—' : `${Math.round(rate * 100)} %`;
  });

  protected readonly toneLabel: Readonly<Record<RateTone, string>> = {
    green: 'À jour',
    amber: 'Léger retard',
    red: 'En retard',
    neutral: 'Sans prévu',
  };

  protected isSelected(key: string): boolean {
    const lot = this.view().lot;
    return lot !== null && String(lot) === key;
  }

  protected rateOf(rate: number | null): string {
    return rate === null ? '—' : `${Math.round(rate * 100)} %`;
  }
}
