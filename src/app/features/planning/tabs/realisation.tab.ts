import { CdkMenu, CdkMenuGroup, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import type { TechnicianTracking } from '../data/realisation.models';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationActivities } from '../ui/realisation-activities.component';
import { RealisationDashboard } from '../ui/realisation-dashboard.component';

const posteLabel = (code: string): string => POSTE_LABEL[code as Poste] ?? code;

const fullName = (t: TechnicianTracking): string => `${t.lastName} ${t.firstName}`;

const initials = (t: TechnicianTracking): string =>
  `${t.lastName.charAt(0)}${t.firstName.charAt(0)}`.toUpperCase();

/**
 * Onglet Réalisation. Un technicien voit ses activités ; le chef secteur et la secrétaire ouvrent
 * directement sur le tableau de bord d'un technicien et passent de l'un à l'autre.
 */
@Component({
  selector: 'sysde-realisation-tab',
  imports: [
    ButtonComponent,
    CardComponent,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItemRadio,
    CdkMenuTrigger,
    EmptyStateComponent,
    IconComponent,
    RealisationActivities,
    RealisationDashboard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!supervisor()) {
      <sysde-realisation-activities heading="Mes réalisations" />
    } @else if (store.teamStatus() === 'error') {
      <ui-card>
        <ui-empty-state
          icon="alert"
          tone="red"
          title="Chargement impossible"
          [description]="store.teamError()"
        >
          <button ui-button variant="primary" type="button" (click)="reload()">Réessayer</button>
        </ui-empty-state>
      </ui-card>
    } @else if (store.teamStatus() === 'ready' && !team().length) {
      <ui-card>
        <ui-empty-state
          icon="users"
          title="Aucun technicien"
          description="Aucun technicien n'est affecté à votre secteur."
        />
      </ui-card>
    } @else {
      <header class="switcher">
        <p class="hint">
          Ce que le technicien a remonté de la tablette, comparé à son planning
          {{ planning.year() }}.
        </p>
        <div class="switcher__controls">
          <button
            ui-button
            type="button"
            variant="secondary"
            aria-label="Technicien précédent"
            [disabled]="!previous()"
            (click)="go(previous())"
          >
            <ui-icon name="chevronLeft" />
          </button>
          <button
            type="button"
            class="who"
            [cdkMenuTriggerFor]="menu"
            [disabled]="!team().length"
            [attr.aria-label]="'Technicien : ' + (selected() ? name(selected()!) : 'chargement')"
          >
            @if (selected(); as s) {
              <span class="who__avatar" aria-hidden="true">{{ initials(s) }}</span>
              <span class="who__text">
                <strong>{{ name(s) }}{{ s.self ? ' (moi)' : '' }}</strong>
                <span>{{ detail(s) }}</span>
              </span>
            } @else {
              <span class="who__text"><strong>Chargement…</strong></span>
            }
            <ui-icon name="chevronDown" />
          </button>
          <button
            ui-button
            type="button"
            variant="secondary"
            aria-label="Technicien suivant"
            [disabled]="!next()"
            (click)="go(next())"
          >
            <ui-icon name="chevronRight" />
          </button>
        </div>
      </header>

      <ng-template #menu>
        <div class="ui-menu who__menu" cdkMenu>
          <div cdkMenuGroup>
            @for (t of team(); track t.accountId) {
              <button
                type="button"
                class="ui-menu__item"
                cdkMenuItemRadio
                [cdkMenuItemChecked]="t.accountId === selectedId()"
                (cdkMenuItemTriggered)="go(t)"
              >
                <span class="who__text">
                  <strong>{{ name(t) }}{{ t.self ? ' (moi)' : '' }}</strong>
                  <span>{{ detail(t) }} · {{ t.late }} en retard</span>
                </span>
                @if (t.accountId === selectedId()) {
                  <ui-icon name="check" />
                }
              </button>
            }
          </div>
        </div>
      </ng-template>

      @if (selectedId(); as id) {
        <sysde-realisation-dashboard [accountId]="id" />
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .switcher {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .hint {
      margin: 0;
      font-size: 13px;
      color: var(--ink-500);
    }
    .switcher__controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .who {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 320px;
      min-height: 52px;
      padding: 0 14px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      background: var(--paper);
      color: var(--ink-900);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .who:focus-visible {
      outline: 2px solid var(--green-600);
      outline-offset: 2px;
    }
    .who__avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 999px;
      background: var(--green-100);
      color: var(--green-ink);
      font-size: 13px;
      font-weight: 700;
    }
    .who__text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    .who__text strong {
      font-size: 14px;
      font-weight: 600;
    }
    .who__text span {
      font-size: 11px;
      color: var(--ink-500);
    }
    .who__menu {
      min-width: 340px;
      max-height: 60vh;
      overflow-y: auto;
    }
  `,
})
export class RealisationTab {
  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);
  private readonly router = inject(Router);
  private readonly currentUser = inject(CurrentUser);

  protected readonly supervisor = computed(
    () => this.currentUser.isSectorHead() || this.currentUser.isSecretary(),
  );

  private readonly routeUserId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('userId') ?? undefined)),
  );

  protected readonly team = computed(() => this.store.team());

  /** Le technicien de l'adresse, sinon le premier de la liste (le chef secteur passe après son équipe). */
  protected readonly selectedId = computed(() => {
    const team = this.team();
    const wanted = this.routeUserId();
    if (wanted && team.some((t) => t.accountId === wanted)) {
      return wanted;
    }
    return (team.find((t) => !t.self) ?? team[0])?.accountId;
  });

  protected readonly selected = computed(() =>
    this.team().find((t) => t.accountId === this.selectedId()),
  );

  private readonly index = computed(() =>
    this.team().findIndex((t) => t.accountId === this.selectedId()),
  );
  protected readonly previous = computed(() => this.team()[this.index() - 1]);
  protected readonly next = computed(() => this.team()[this.index() + 1]);

  protected readonly name = fullName;
  protected readonly initials = initials;
  protected readonly detail = (t: TechnicianTracking): string =>
    [t.matricule, posteLabel(t.profile)].filter(Boolean).join(' · ');

  constructor() {
    effect(() => {
      this.planning.year();
      untracked(() => {
        if (this.supervisor()) {
          this.reload();
        }
      });
    });
  }

  protected reload(): void {
    this.store.loadTeam(this.planning.year());
  }

  protected go(target: TechnicianTracking | undefined): void {
    if (target) {
      void this.router.navigate(['/planning/realisation', target.accountId]);
    }
  }
}
