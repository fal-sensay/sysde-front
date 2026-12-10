import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { CurrentUser } from '@core/auth/current-user';
import { IconComponent } from '@shared/ui/icon/icon.component';

/** Rappel du périmètre du chef secteur : son secteur, ses lots et l'opérateur à qui ils sont confiés. */
@Component({
  selector: 'sysde-perimeter-note',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (user.isSectorHead() && lots().length > 0) {
      <p class="note">
        <ui-icon name="pin" />
        <span>
          {{ sector() }} · {{ lots().length > 1 ? 'lots' : 'lot' }}
          <b>{{ lots().join(', ') }}</b> confiés à <b>{{ user.user().operator.acronym }}</b
          >.
        </span>
      </p>
    }
  `,
  styles: `
    .note {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 12px;
      padding: 10px 12px;
      border-radius: var(--radius-md);
      background: var(--green-50);
      color: var(--ink-700);
      font-size: 12.5px;
      --ui-icon-size: 16px;
    }
  `,
})
export class PerimeterNote {
  protected readonly user = inject(CurrentUser);
  /** Numéros des lots du chef secteur. */
  readonly numbers = input.required<readonly number[]>();

  protected readonly lots = computed(() => [...this.numbers()].sort((a, b) => a - b));
  protected readonly sector = computed(() => {
    const s = this.user.user().sector;
    return s ? `Secteur ${s.code} · ${s.name}` : 'Votre secteur';
  });
}
