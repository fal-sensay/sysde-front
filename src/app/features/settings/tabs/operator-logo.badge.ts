import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { OperatorLogoApi } from '../data/operator-logo.api';
import type { Operator } from '../data/settings.models';

/** Logo d'un opérateur dans son cadre ; sans logo, ses initiales. Le fichier passe par l'API (jeton). */
@Component({
  selector: 'sysde-operator-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compact]': 'compact()' },
  template: `
    @if (url()) {
      <img [src]="url()" [alt]="'Logo ' + operator().acronym" />
    } @else {
      <span class="initials" aria-hidden="true">{{ operator().acronym.slice(0, 2) }}</span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      place-items: center;
      overflow: hidden;
      height: 132px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: #fff;
    }
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      padding: 12px;
      object-fit: contain;
    }
    :host(.compact) {
      width: 38px;
      height: 38px;
      flex: none;
      border-radius: 10px;
    }
    :host(.compact) img {
      padding: 3px;
    }
    :host(.compact) .initials {
      font-size: 12px;
    }
    .initials {
      color: var(--green-800);
      font-size: 28px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }
  `,
})
export class OperatorLogoBadge {
  readonly operator = input.required<Operator>();
  /** Vignette de 38 px (listes) au lieu de la grande carte de 132 px. */
  readonly compact = input(false);

  private readonly api = inject(OperatorLogoApi);
  private readonly destroyRef = inject(DestroyRef);
  private objectUrl = '';

  protected readonly url = signal('');

  constructor() {
    this.destroyRef.onDestroy(() => this.release());
    // Recharge quand le fichier change (logoVersion) ou quand l'opérateur est remplacé.
    effect(() => {
      const operator = this.operator();
      this.release();
      this.url.set('');
      if (!operator.logoVersion) {
        return;
      }
      this.api
        .get(operator.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (blob) => {
            this.release();
            this.objectUrl = URL.createObjectURL(blob);
            this.url.set(this.objectUrl);
          },
          error: () => this.url.set(''),
        });
    });
  }

  private release(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = '';
    }
  }
}
