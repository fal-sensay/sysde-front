import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IconComponent } from '@shared/ui/icon/icon.component';

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import type { TechnicianTracking } from '../data/realisation.models';

/** Texte sans casse ni accents, pour comparer ce que la personne tape. */
const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Sous cette largeur, l'équipe passe au-dessus du tableau de bord (voir realisation.tab). */
const STACKED_BELOW_PX = 960;
/** Marge laissée sous le cadre, au bas de l'écran. */
const BOTTOM_GAP_PX = 24;

const posteLabel = (code: string): string => POSTE_LABEL[code as Poste] ?? code;

export const fullName = (t: TechnicianTracking): string => `${t.lastName} ${t.firstName}`;

export const initialsOf = (t: TechnicianTracking): string =>
  `${t.lastName.charAt(0)}${t.firstName.charAt(0)}`.toUpperCase();

/** Un plan trouvé par la recherche : une activité du planning du technicien consulté. */
export interface PlanHit {
  readonly label: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
}

const RING_RADIUS = 14;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * Volet « Équipe » : recherche d'un collaborateur (nom, matricule, poste) ou d'un plan (activité du technicien
 * consulté), puis liste triée par retards ou par nom, avec l'avancement de chacun.
 */
@Component({
  selector: 'sysde-realisation-team',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '[style.min-height.px]': 'minHeight()',
  },
  template: `
    <h2 class="title">
      Équipe <span class="count num">({{ countLabel() }})</span>
    </h2>

    <div class="search">
      <ui-icon name="search" />
      <label class="sr" for="team-search">Rechercher un collaborateur ou un plan</label>
      <input
        #box
        id="team-search"
        type="search"
        class="ui-input"
        autocomplete="off"
        placeholder="Collaborateur ou plan…"
        [value]="query()"
        (input)="query.set(box.value)"
      />
      @if (query()) {
        <button type="button" class="clear" aria-label="Effacer la recherche" (click)="clear()">
          <ui-icon name="close" />
        </button>
      } @else {
        <kbd aria-hidden="true">/</kbd>
      }
    </div>

    <div class="list">
      @if (term()) {
        <p class="group">Collaborateurs ({{ people().length }})</p>
        @if (!people().length) {
          <p class="none">Aucun collaborateur ne correspond.</p>
        }
      }
      @for (t of people(); track t.accountId) {
        <button
          type="button"
          class="who"
          [attr.aria-current]="t.accountId === selectedId()"
          (click)="pick.emit(t)"
        >
          <span class="avatar" aria-hidden="true">{{ initials(t) }}</span>
          <span class="text">
            <strong>{{ name(t) }}{{ t.self ? ' (moi)' : '' }}</strong>
            <small>{{ poste(t) }}</small>
          </span>
          <span class="end">
            <svg
              class="ring"
              viewBox="0 0 36 36"
              role="img"
              [attr.aria-label]="percent(t) + ' % réalisé'"
            >
              <circle cx="18" cy="18" [attr.r]="radius" class="ring__track" />
              <circle
                cx="18"
                cy="18"
                [attr.r]="radius"
                class="ring__arc"
                [attr.stroke-dasharray]="dash(t)"
                transform="rotate(-90 18 18)"
              />
              <text x="18" y="21.5" text-anchor="middle">{{ percent(t) }}</text>
            </svg>
          </span>
        </button>
      }

      @if (term()) {
        <p class="group">Plans de {{ selectedName() }} ({{ plans().length }})</p>
        @if (!plans().length) {
          <p class="none">Aucun plan ne correspond.</p>
        }
        @for (p of plans(); track p.label) {
          <button type="button" class="hit" (click)="plan.emit(p.label)">
            <strong>{{ p.label }}</strong>
            <small>
              {{ p.done }} sur {{ p.planned }} réalisées{{
                p.late ? ' · ' + p.late + ' en retard' : ''
              }}
            </small>
          </button>
        }
        @if (!people().length && !plans().length) {
          <p class="none">
            Rien ne correspond à « {{ query() }} ». Essayez un nom, un matricule, un poste ou le nom
            d’une activité.
          </p>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      background: var(--paper);
      box-shadow: var(--shadow-card);
    }
    .title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .count {
      font-weight: 500;
      color: var(--ink-500);
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .search {
      position: relative;
    }
    .search ui-icon {
      position: absolute;
      top: 50%;
      left: 12px;
      color: var(--ink-500);
      transform: translateY(-50%);
      pointer-events: none;
    }
    .search .ui-input {
      padding-left: 38px;
      padding-right: 44px;
      border: 1.5px solid var(--green-600);
    }
    .search .ui-input:focus-visible {
      border-color: var(--green-800);
    }
    .search .ui-input::-webkit-search-cancel-button {
      display: none;
      -webkit-appearance: none;
    }
    kbd {
      position: absolute;
      top: 50%;
      right: 10px;
      padding: 1px 7px;
      border: 1px solid var(--line);
      border-radius: 6px;
      color: var(--ink-500);
      font: inherit;
      font-size: 11px;
      transform: translateY(-50%);
    }
    .clear {
      position: absolute;
      top: 50%;
      right: 8px;
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border: 0;
      border-radius: 7px;
      background: none;
      color: var(--ink-500);
      cursor: pointer;
      transform: translateY(-50%);
      --ui-icon-size: 16px;
    }
    .clear:hover {
      background: var(--green-50);
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1 1 auto;
      max-height: calc(100vh - 300px);
      min-height: 200px;
      margin-inline: -8px;
      padding-inline: 8px;
      overflow-y: auto;
    }
    .group {
      margin: 8px 4px 2px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-300);
    }
    .none {
      margin: 0;
      padding: 8px 4px;
      font-size: 13px;
      color: var(--ink-500);
    }
    .who {
      display: grid;
      grid-template-columns: 40px minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      width: 100%;
      padding: 10px;
      border: 1px solid transparent;
      border-radius: 12px;
      background: none;
      color: var(--ink-900);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .who:hover {
      background: var(--green-50);
    }
    .who[aria-current='true'] {
      border-color: var(--green-300);
      background: var(--green-100);
    }
    .who:focus-visible,
    .hit:focus-visible,
    .clear:focus-visible {
      outline: 2px solid var(--green-600);
      outline-offset: 2px;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--green-100);
      color: var(--green-ink);
      font-size: 13px;
      font-weight: 700;
    }
    .who[aria-current='true'] .avatar {
      background: linear-gradient(135deg, var(--action-from), var(--action-to));
      color: var(--on-action);
    }
    .text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .text strong {
      font-size: 13.5px;
      font-weight: 600;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    small {
      font-size: 12px;
      color: var(--ink-500);
    }
    .end {
      display: grid;
      justify-items: end;
      gap: 4px;
    }
    .ring {
      width: 34px;
      height: 34px;
    }
    .ring__track,
    .ring__arc {
      fill: none;
      stroke-width: 4;
    }
    .ring__track {
      stroke: var(--line);
    }
    .ring__arc {
      stroke: var(--chart-green);
      stroke-linecap: round;
    }
    .ring text {
      fill: var(--ink-900);
      font-size: 9px;
      font-weight: 700;
    }
    .hit {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
      padding: 10px;
      border: 0;
      border-radius: 12px;
      background: none;
      color: var(--ink-900);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .hit:hover {
      background: var(--green-50);
    }
    .hit strong {
      font-size: 13.5px;
      font-weight: 600;
    }
    @media (max-width: 960px) {
      .list {
        flex: none;
        max-height: 360px;
      }
    }
  `,
})
export class RealisationTeam {
  readonly team = input.required<readonly TechnicianTracking[]>();
  readonly selectedId = input<string>();
  /** Activités du technicien consulté : la recherche de plan porte sur elles. */
  readonly plansOf = input<readonly PlanHit[]>([]);

  readonly pick = output<TechnicianTracking>();
  readonly plan = output<string>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Hauteur minimale pour descendre jusqu'au bas de l'écran, comme la barre latérale ; 0 en une colonne. */
  protected readonly minHeight = signal(0);

  constructor() {
    afterNextRender(() => {
      const update = (): void => {
        if (window.innerWidth <= STACKED_BELOW_PX) {
          this.minHeight.set(0);
          return;
        }
        const top = this.hostEl.getBoundingClientRect().top + window.scrollY;
        this.minHeight.set(Math.max(0, Math.round(window.innerHeight - top - BOTTOM_GAP_PX)));
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(document.body);
      window.addEventListener('resize', update);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        window.removeEventListener('resize', update);
      });
    });
  }

  protected readonly field = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly query = signal('');
  protected readonly radius = RING_RADIUS;

  protected readonly term = computed(() => normalize(this.query().trim()));

  protected readonly people = computed(() => {
    const term = this.term();
    const list = [...this.team()].sort((a, b) => fullName(a).localeCompare(fullName(b), 'fr'));
    return term
      ? list.filter((t) =>
          normalize(
            `${fullName(t)} ${t.matricule ?? ''} ${posteLabel(t.profile)} ${t.profile}`,
          ).includes(term),
        )
      : list;
  });

  protected readonly plans = computed(() => {
    const term = this.term();
    return term ? this.plansOf().filter((p) => normalize(p.label).includes(term)) : [];
  });

  protected readonly selectedName = computed(() => {
    const selected = this.team().find((t) => t.accountId === this.selectedId());
    return selected ? fullName(selected) : 'la personne choisie';
  });

  protected readonly countLabel = computed(() =>
    this.term() ? `${this.people().length} / ${this.team().length}` : String(this.team().length),
  );

  protected readonly name = fullName;
  protected readonly initials = initialsOf;
  protected readonly poste = (t: TechnicianTracking): string => posteLabel(t.profile);

  protected percent(t: TechnicianTracking): number {
    return t.planned ? Math.round((t.done * 100) / t.planned) : 0;
  }

  protected dash(t: TechnicianTracking): string {
    const length = (RING_LENGTH * this.percent(t)) / 100;
    return `${length} ${RING_LENGTH - length}`;
  }

  protected clear(): void {
    this.query.set('');
    this.field()?.nativeElement.focus();
  }

  /** « / » met le curseur dans la recherche ; Échap l'efface. */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const typing = !!target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    if (event.key === '/' && !typing) {
      event.preventDefault();
      this.field()?.nativeElement.focus();
    } else if (event.key === 'Escape' && this.query()) {
      this.query.set('');
    }
  }
}
