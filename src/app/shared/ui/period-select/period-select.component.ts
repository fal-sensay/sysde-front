import { CdkMenu, CdkMenuGroup, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';
import type { IconName } from '../icon/icon.registry';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** Texte secondaire aligné à droite (un nombre, par exemple). */
  readonly hint?: string;
  /** Filet sous cette entrée. */
  readonly dividerAfter?: boolean;
}

/** Liste déroulante à choix unique, basée sur le menu du CDK (clavier et ARIA inclus). */
@Component({
  selector: 'ui-period-select',
  imports: [
    ButtonComponent,
    IconComponent,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItemRadio,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-period-select', '[class.is-labelled]': 'labelled()' },
  styles: `
    :host(.is-labelled) {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-500);
    }
  `,
  template: `
    @if (labelled()) {
      <span class="field-label" aria-hidden="true">{{ label() }}</span>
    }
    <button
      ui-button
      type="button"
      variant="secondary"
      [cdkMenuTriggerFor]="menu"
      [disabled]="disabled()"
      [attr.aria-label]="label() + ' : ' + shownLabel()"
    >
      <ui-icon [name]="icon()" />
      {{ shownLabel() }}
      <ui-icon name="chevronDown" />
    </button>

    <ng-template #menu>
      <div class="ui-menu" cdkMenu [style.min-width.px]="menuWidth()">
        <div cdkMenuGroup>
          @for (option of options(); track option.value) {
            <button
              type="button"
              class="ui-menu__item"
              cdkMenuItemRadio
              [cdkMenuItemChecked]="option.value === value()"
              (cdkMenuItemTriggered)="value.set(option.value)"
            >
              <span class="ui-menu__label">{{ option.label }}</span>
              @if (option.hint) {
                <span class="ui-menu__hint">{{ option.hint }}</span>
              }
              @if (option.value === value()) {
                <ui-icon name="check" />
              }
            </button>
            @if (option.dividerAfter) {
              <div class="ui-menu__divider" role="separator"></div>
            }
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class PeriodSelectComponent {
  readonly options = input.required<readonly SelectOption[]>();
  /** Nom du champ, annoncé par les lecteurs d'écran. */
  readonly label = input('Période');
  readonly value = model.required<string>();
  /** Pictogramme du bouton (le calendrier, pour une période). */
  readonly icon = input<IconName>('calendar');
  readonly disabled = input(false);
  /** Affiche le nom du champ au-dessus du bouton. */
  readonly labelled = input(false);
  /** Largeur minimale du menu ouvert, en pixels (200 par défaut). */
  readonly menuWidth = input<number | null>(null);
  /** Texte affiché à la place du choix quand la liste est inactive. */
  readonly placeholder = input('');

  protected readonly currentLabel = computed(
    () => this.options().find((o) => o.value === this.value())?.label ?? '',
  );

  protected readonly shownLabel = computed(() =>
    this.disabled() && this.placeholder() ? this.placeholder() : this.currentLabel(),
  );
}
