import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';

import { IconComponent } from '../icon/icon.component';
import type { IconName } from '../icon/icon.registry';

export interface OptionItem {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
}

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
];

/** Bouton « Options » ouvrant un petit menu d'actions (navigation au clavier : ↑ ↓ Échap). */
@Component({
  selector: 'ui-options-menu',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="trigger"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      [class.trigger--primary]="variant() === 'primary'"
      [class.trigger--secondary]="variant() === 'secondary'"
      [disabled]="disabled()"
      [attr.aria-label]="ariaLabel() || label()"
      (click)="open.set(!open())"
    >
      @if (icon(); as name) {
        <ui-icon [name]="name" />
      }
      {{ label() }}
      <ui-icon name="chevronDown" />
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="onOutside($event, origin)"
      (overlayKeydown)="onKey($event)"
      (attach)="focusFirst()"
      (detach)="open.set(false)"
    >
      <div class="ui-menu" role="menu" [attr.aria-label]="label()">
        @for (item of items(); track item.id) {
          <button
            #entry
            type="button"
            role="menuitem"
            class="ui-menu__item"
            (click)="choose(item.id)"
          >
            <span class="item"><ui-icon [name]="item.icon" /> {{ item.label }}</span>
          </button>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: inline-block;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 10px 0 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--paper);
      color: var(--ink-900);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      --ui-icon-size: 14px;
    }
    .trigger:hover {
      border-color: var(--green-300);
      background: var(--green-50);
    }
    .trigger:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .trigger:focus-visible {
      outline: 2px solid var(--spark-green);
      outline-offset: 1px;
    }
    .trigger--primary {
      height: 42px;
      padding: 0 14px 0 16px;
      font-size: 14px;
      gap: 8px;
      border: 0;
      border-radius: var(--radius-md);
      background: linear-gradient(135deg, var(--action-from), var(--action-to));
      color: var(--on-action);
      box-shadow: var(--shadow-cta);
      --ui-icon-size: 16px;
    }
    /* Même gabarit que le bouton secondaire, pour se ranger à côté des autres boutons d’une barre d’outils. */
    .trigger--secondary {
      height: 42px;
      padding: 0 14px 0 16px;
      font-size: 14px;
      gap: 8px;
      border: 1.5px solid var(--green-600);
      box-shadow: var(--shadow-sm);
      --ui-icon-size: 16px;
    }
    .trigger--secondary:hover:not(:disabled) {
      background: var(--green-50);
      border-color: var(--green-600);
    }
    .trigger--primary:hover:not(:disabled) {
      background: linear-gradient(135deg, var(--action-from), var(--action-to));
      filter: brightness(1.07);
      transform: translateY(-1px);
    }
    .item {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      --ui-icon-size: 16px;
    }
  `,
})
export class OptionsMenuComponent {
  readonly items = input.required<readonly OptionItem[]>();
  readonly label = input('Options');
  /** Intitulé accessible du bouton, par exemple « Options de Conférence thématique ». */
  readonly ariaLabel = input('');
  /** Désactive le bouton (rien à exporter, chargement en cours…). */
  readonly disabled = input(false);
  /** `primary` : bouton principal vert ; `secondary` : même gabarit qu'un bouton secondaire (barre d'outils). */
  readonly variant = input<'default' | 'primary' | 'secondary'>('default');
  /** Icône avant le libellé (facultative). */
  readonly icon = input<IconName | null>(null);
  readonly chosen = output<string>();

  protected readonly open = signal(false);
  protected readonly positions = POSITIONS;
  private readonly entries = viewChildren<ElementRef<HTMLButtonElement>>('entry');

  protected choose(id: string): void {
    this.open.set(false);
    this.chosen.emit(id);
  }

  protected onOutside(event: MouseEvent, origin: CdkOverlayOrigin): void {
    if (!origin.elementRef.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  protected focusFirst(): void {
    queueMicrotask(() => this.entries()[0]?.nativeElement.focus());
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.open.set(false);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    const buttons = this.entries().map((e) => e.nativeElement);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  }
}
