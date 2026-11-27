import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import { RealisationStore } from '../state/realisation.store';
import { RealisationActivities } from '../ui/realisation-activities.component';

/** Réalisations d'un technicien, ouvertes depuis la synthèse (chef secteur et secrétaire). */
@Component({
  selector: 'sysde-realisation-person-page',
  imports: [RealisationActivities, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="crumbs" aria-label="Fil d'Ariane">
      <a routerLink="/planning/realisation">← Réalisation</a>
      @if (person(); as p) {
        <span aria-hidden="true">/</span>
        <span>{{ p.name }} · {{ p.poste }}</span>
      }
    </nav>
    <sysde-realisation-activities [accountId]="userId()" [heading]="heading()" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .crumbs {
      display: flex;
      gap: 8px;
      font-size: 13px;
      color: var(--ink-500);
    }
    .crumbs a {
      font-weight: 600;
    }
  `,
})
export class RealisationPersonPage {
  private readonly store = inject(RealisationStore);
  protected readonly userId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('userId') ?? undefined)),
  );

  protected readonly person = computed(() => {
    const account = this.store.tracking()?.account;
    return account && account.accountId === this.userId()
      ? {
          name: `${account.lastName} ${account.firstName}`,
          poste: POSTE_LABEL[account.profile as Poste] ?? account.profile,
        }
      : null;
  });

  protected readonly heading = computed(() => {
    const person = this.person();
    return person ? `Réalisations de ${person.name}` : 'Réalisations';
  });
}
