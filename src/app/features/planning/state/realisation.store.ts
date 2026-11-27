import { Injectable, inject, signal } from '@angular/core';
import type { Subscription } from 'rxjs';

import { toApiError } from '@core/http/api-error';

import { RealisationApi } from '../data/realisation.api';
import type { AccountTracking, TechnicianTracking } from '../data/realisation.models';
import type { PlanLoadStatus } from './planning.store';

/** Synthèse de l'équipe et activités d'un technicien. Une nouvelle demande abandonne la précédente. */
@Injectable()
export class RealisationStore {
  private readonly api = inject(RealisationApi);

  readonly team = signal<readonly TechnicianTracking[]>([]);
  readonly teamStatus = signal<PlanLoadStatus>('loading');
  readonly teamError = signal('');

  readonly tracking = signal<AccountTracking | null>(null);
  readonly status = signal<PlanLoadStatus>('loading');
  readonly error = signal('');

  private teamRequest?: Subscription;
  private trackingRequest?: Subscription;

  loadTeam(year: number): void {
    this.teamRequest?.unsubscribe();
    this.teamStatus.set('loading');
    this.teamRequest = this.api.team(year).subscribe({
      next: (team) => {
        this.team.set(team);
        this.teamStatus.set('ready');
      },
      error: (e: unknown) => {
        this.teamError.set(toApiError(e).message);
        this.teamStatus.set('error');
      },
    });
  }

  load(year: number, accountId?: string): void {
    this.trackingRequest?.unsubscribe();
    this.status.set('loading');
    // Jamais les activités d'une autre personne pendant le chargement.
    this.tracking.set(null);
    this.trackingRequest = this.api.tracking(year, accountId).subscribe({
      next: (tracking) => {
        this.tracking.set(tracking);
        this.status.set('ready');
      },
      error: (e: unknown) => {
        this.error.set(toApiError(e).message);
        this.status.set('error');
      },
    });
  }
}
