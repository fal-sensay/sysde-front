import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';

import { buildDashboard } from '../data/realisation.dashboard';
import type { TechnicianTracking } from '../data/realisation.models';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationActivities } from '../ui/realisation-activities.component';
import { RealisationDashboard } from '../ui/realisation-dashboard.component';
import { RealisationTeam, type PlanHit } from '../ui/realisation-team.component';

/**
 * Onglet Réalisation. Un technicien voit ses activités ; le chef secteur et la secrétaire ont l'équipe à gauche
 * (recherche d'un collaborateur ou d'un plan) et, à droite, le tableau de bord du technicien choisi.
 */
@Component({
  selector: 'sysde-realisation-tab',
  imports: [
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    RealisationActivities,
    RealisationDashboard,
    RealisationTeam,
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
      <p class="hint">
        Ce que le technicien a remonté de la tablette, comparé à son planning {{ planning.year() }}.
      </p>
      <div class="split">
        <sysde-realisation-team
          [team]="team()"
          [selectedId]="selectedId()"
          [plansOf]="plans()"
          (pick)="go($event)"
          (plan)="openPlan($event)"
        />
        @if (selectedId(); as id) {
          <sysde-realisation-dashboard
            [accountId]="id"
            [technician]="selected()"
            [previous]="previous()"
            [next]="next()"
            (go)="go($event)"
          />
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .hint {
      margin: 0;
      font-size: 13px;
      color: var(--ink-500);
    }
    .split {
      display: grid;
      grid-template-columns: 340px minmax(0, 1fr);
      gap: 18px;
      align-items: start;
    }
    sysde-realisation-team {
      position: sticky;
      top: 16px;
    }
    @media (max-width: 960px) {
      .split {
        grid-template-columns: minmax(0, 1fr);
      }
      sysde-realisation-team {
        position: static;
      }
    }
  `,
})
export class RealisationTab {
  protected readonly store = inject(RealisationStore);
  protected readonly planning = inject(PlanningStore);
  private readonly router = inject(Router);
  private readonly currentUser = inject(CurrentUser);

  private readonly dashboard = viewChild(RealisationDashboard);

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

  /** Plans (activités) du technicien consulté, pour la recherche de plan. */
  protected readonly plans = computed<readonly PlanHit[]>(() =>
    buildDashboard(this.store.tracking()?.activities ?? [], '').byActivity.map((a) => ({
      label: a.label,
      planned: a.planned,
      done: a.done,
      late: a.late,
    })),
  );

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

  protected openPlan(label: string): void {
    this.dashboard()?.openPlan(label);
  }
}
