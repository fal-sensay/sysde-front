import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';

import type { Objective } from '../data/planning.rules';

/** Avancement des objectifs annuels : séances prévues face à l'objectif de chaque activité. */
@Component({
  selector: 'sysde-plan-objectives',
  imports: [StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="objectives" aria-label="Objectifs annuels">
      <h3>Objectifs annuels</h3>
      <ul>
        @for (o of objectives(); track o.activity.id; let i = $index) {
          <li [style.animation-delay.ms]="i * 60">
            <span class="name">{{ o.activity.label }}</span>
            <span class="meter" aria-hidden="true">
              <i [style.width.%]="progress(o)"></i>
            </span>
            <ui-status-pill [tone]="o.planned >= o.target ? 'green' : 'amber'">
              {{ o.planned }} / {{ o.target }}
            </ui-status-pill>
          </li>
        }
      </ul>
    </section>
    <aside class="rest" aria-label="Reste à programmer">
      <h3>Reste à programmer</h3>
      <p class="rest__value">
        <strong>{{ remaining().total }}</strong>
        <span>séance{{ remaining().total > 1 ? 's' : '' }}</span>
      </p>
      <p class="rest__hint">
        @if (remaining().total === 0) {
          @if (remaining().over > 0) {
            Objectifs atteints, {{ remaining().over }} en excédent.
          } @else {
            Tout est programmé.
          }
        } @else {
          sur {{ remaining().rows.length }} activité{{ remaining().rows.length > 1 ? 's' : '' }}
        }
      </p>
      @if (remaining().rows.length > 0) {
        <ul class="rest__list">
          @for (r of remaining().rows.slice(0, 3); track r.activity.id) {
            <li>
              <span class="name">{{ r.activity.label }}</span>
              <b>{{ r.left }}</b>
            </li>
          }
        </ul>
        @if (remaining().rows.length > 3) {
          <p class="rest__more">+ {{ remaining().rows.length - 3 }} autre(s)</p>
        }
      }
    </aside>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(220px, 280px);
      gap: 12px;
      align-items: stretch;
    }
    @media (max-width: 960px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    section,
    .rest {
      padding: 14px 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--green-50);
    }
    h3 {
      margin: 0 0 10px;
      font-size: 13.5px;
      font-weight: 600;
    }
    .rest {
      background: var(--surface, #fff);
    }
    .rest__value {
      display: flex;
      align-items: baseline;
      gap: 6px;
      margin: 0;
    }
    .rest__value strong {
      font-size: 32px;
      line-height: 1;
      font-weight: 700;
      color: var(--green-ink);
    }
    .rest__value span,
    .rest__hint,
    .rest__more {
      color: var(--ink-500);
      font-size: 13px;
    }
    .rest__hint,
    .rest__more {
      margin: 4px 0 0;
    }
    .rest__list {
      margin-top: 10px;
      gap: 6px;
    }
    .rest__list li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      animation: none;
      font-size: 13px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    ul {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      animation: row-in 0.45s var(--ease) backwards;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(60px, 160px) auto;
      align-items: center;
      gap: 12px;
      font-size: 13.5px;
    }
    .meter {
      height: 6px;
      border-radius: 999px;
      background: var(--line);
      overflow: hidden;
    }
    .meter i {
      display: block;
      height: 100%;
      background: var(--chart-green);
      transform-origin: left;
      animation: fill 0.8s var(--ease) 200ms backwards;
    }
    @keyframes row-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
    @keyframes fill {
      from {
        transform: scaleX(0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      li,
      .meter i {
        animation: none;
      }
    }
  `,
})
export class PlanObjectives {
  readonly objectives = input.required<readonly Objective[]>();

  protected readonly remaining = computed(() => {
    const rows = this.objectives()
      .map((o) => ({ activity: o.activity, left: o.target - o.planned }))
      .filter((r) => r.left > 0)
      .sort((a, b) => b.left - a.left);
    const over = this.objectives().reduce((n, o) => n + Math.max(0, o.planned - o.target), 0);
    return { rows, over, total: rows.reduce((n, r) => n + r.left, 0) };
  });

  protected progress(o: Objective): number {
    return Math.min(100, Math.round((o.planned / o.target) * 100));
  }
}
