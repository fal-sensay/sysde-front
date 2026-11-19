import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
} from '@angular/core';

import { ToastService } from '@core/notifications/toast.service';

import { IconComponent } from '../icon/icon.component';

/**
 * Zone d'affichage des toasts ; `aria-live` annonce les nouveaux messages.
 *
 * Les fenêtres, panneaux latéraux et menus (CDK Overlay 22) s'ouvrent dans la « couche supérieure » du navigateur (API
 * `popover`), qui passe au-dessus de tout `z-index`. Pour qu'un message ne soit jamais caché par l'un d'eux, la zone des
 * messages est elle aussi un popover, et **se replace au-dessus** (dernier arrivé dans la couche supérieure) à chaque
 * nouveau message et à chaque ouverture d'un overlay. Sans l'API `popover`, le `z-index` seul s'applique.
 */
@Component({
  selector: 'ui-toast-host',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-toast-host', popover: 'manual' },
  template: `
    <div class="stack" role="status" aria-live="polite">
      @for (toast of toasts.toasts(); track toast.id) {
        <div class="toast" [attr.data-tone]="toast.tone">
          <span class="message">{{ toast.message }}</span>
          <button
            type="button"
            class="close"
            aria-label="Fermer la notification"
            (click)="toasts.dismiss(toast.id)"
          >
            <ui-icon name="close" />
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      /* Le popover du navigateur est centré et encadré par défaut : on le pose en bas à droite, sans cadre ni fond. */
      position: fixed;
      inset: auto 20px 20px auto;
      z-index: 2000;
      width: auto;
      height: auto;
      max-width: min(380px, calc(100vw - 40px));
      margin: 0;
      padding: 0;
      border: 0;
      overflow: visible;
      background: transparent;
      color: inherit;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .toast {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      border-left-width: 4px;
      background: var(--paper);
      box-shadow: var(--shadow-pop);
      font-size: 14px;
    }
    .toast[data-tone='success'] {
      border-color: var(--green-600);
      background: var(--ok-100);
      color: var(--ok-700);
    }
    .toast[data-tone='warning'] {
      border-color: var(--amber-700);
      background: var(--amber-100);
      color: var(--amber-700);
    }
    .toast[data-tone='error'] {
      border-color: var(--red-700);
      background: var(--red-100);
      color: var(--red-700);
    }
    .toast[data-tone='info'] {
      border-left-color: var(--violet-ink);
    }
    .message {
      flex: 1;
    }
    .toast[data-tone='success'] .close,
    .toast[data-tone='warning'] .close,
    .toast[data-tone='error'] .close {
      color: inherit;
    }
    .close {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-500);
      cursor: pointer;
      --ui-icon-size: 14px;
    }
    .close:hover {
      background: var(--green-50);
    }
    .close:focus-visible {
      outline: 2px solid var(--green-600);
      outline-offset: 1px;
    }
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private shown = 0;

  constructor() {
    afterNextRender(() => {
      this.promote();
      this.followOverlays();
    });
    // Un nouveau message passe au-dessus d'un panneau déjà ouvert.
    effect(() => {
      const count = this.toasts.toasts().length;
      if (count > this.shown) {
        this.promote();
      }
      this.shown = count;
    });
  }

  /** Replace la zone au sommet de la couche supérieure du navigateur (sans effet sans l'API `popover`). */
  private promote(): void {
    const el = this.host as HTMLElement & { showPopover?: () => void; hidePopover?: () => void };
    if (typeof el.showPopover !== 'function') {
      return;
    }
    try {
      if (el.matches(':popover-open')) {
        el.hidePopover?.();
      }
      el.showPopover();
    } catch {
      // Navigateur sans popover, ou élément pas encore dans la page : le z-index prend le relais.
    }
  }

  /** Quand un overlay (fenêtre, panneau, menu) s'ouvre, il entre dans la couche supérieure : on repasse au-dessus. */
  private followOverlays(): void {
    const view = this.document.defaultView;
    if (!view || typeof view.MutationObserver !== 'function') {
      return;
    }
    const overlays = new view.MutationObserver(() => this.promote());
    const watch = (container: Element): void => overlays.observe(container, { childList: true });
    const existing = this.document.querySelector('.cdk-overlay-container');
    const appeared = new view.MutationObserver(() => {
      const container = this.document.querySelector('.cdk-overlay-container');
      if (container) {
        appeared.disconnect();
        watch(container);
        // Le conteneur est créé avec le premier overlay, déjà ouvert : on repasse au-dessus tout de suite.
        this.promote();
      }
    });
    if (existing) {
      watch(existing);
    } else {
      appeared.observe(this.document.body, { childList: true });
    }
    this.destroyRef.onDestroy(() => {
      overlays.disconnect();
      appeared.disconnect();
    });
  }
}
