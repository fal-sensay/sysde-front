import type { OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ButtonComponent } from '@shared/ui/button/button.component';

import { OperatorLogoApi } from '../data/operator-logo.api';
import type { Operator } from '../data/settings.models';
import { logoError } from '../data/settings.rules';

/** Ce que la fenêtre doit faire à l'enregistrement : charger un fichier, retirer, ou rien. */
export type LogoChange = File | 'remove' | null;

/** Zone du logo dans la fenêtre d'un opérateur : aperçu, choix du fichier, retrait. */
@Component({
  selector: 'sysde-operator-logo-field',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="label" id="logo-label">Logo</span>
    <div class="zone">
      <div class="preview">
        @if (url()) {
          <img [src]="url()" alt="Aperçu du logo" />
        } @else {
          <span>{{ loading() ? 'Chargement…' : 'Aucun logo' }}</span>
        }
      </div>
      <div class="side">
        <p class="hint">
          PNG ou JPEG, 1 Mo au plus, de préférence sur fond blanc ou transparent. Il figurera en
          tête des rapports.
        </p>
        <div class="actions">
          <button ui-button type="button" aria-describedby="logo-label" (click)="file.click()">
            {{ url() ? 'Changer le logo' : 'Charger un logo' }}
          </button>
          @if (url()) {
            <button ui-button variant="ghost" type="button" (click)="remove()">Retirer</button>
          }
          <input #file type="file" accept="image/png,image/jpeg" hidden (change)="choose($event)" />
        </div>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .label {
      display: block;
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 600;
    }
    .zone {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
    }
    .preview {
      display: grid;
      place-items: center;
      width: 120px;
      height: 120px;
      padding: 8px;
      border: 1.5px dashed var(--green-600);
      border-radius: var(--radius-md);
      font-size: 12px;
      color: var(--ink-500);
    }
    img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .side {
      flex: 1;
      min-width: 200px;
    }
    .hint {
      margin: 0 0 10px;
      font-size: 12px;
      color: var(--ink-500);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .error {
      margin: 8px 0 0;
      font-size: 12px;
      color: var(--red-700);
    }
  `,
})
export class OperatorLogoField implements OnInit {
  /** Opérateur modifié ; `null` à la création. */
  readonly operator = input<Operator | null>(null);
  readonly changed = output<LogoChange>();

  private readonly api = inject(OperatorLogoApi);
  private readonly destroyRef = inject(DestroyRef);
  private objectUrl = '';

  protected readonly url = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  constructor() {
    this.destroyRef.onDestroy(() => this.release());
  }

  ngOnInit(): void {
    const operator = this.operator();
    if (!operator?.logoVersion) {
      return;
    }
    this.loading.set(true);
    this.api
      .get(operator.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.loading.set(false);
          // Un fichier choisi entre-temps l'emporte sur l'ancien logo.
          if (!this.url()) {
            this.show(blob);
          }
        },
        error: () => {
          this.loading.set(false);
          this.error.set("Le logo actuel n'a pas pu être affiché.");
        },
      });
  }

  protected choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    const message = logoError(file);
    this.error.set(message);
    if (!message) {
      this.show(file);
      this.changed.emit(file);
    }
  }

  protected remove(): void {
    this.release();
    this.url.set('');
    this.error.set('');
    // Sans logo enregistré, il n'y a qu'à oublier le fichier choisi.
    this.changed.emit(this.operator()?.logoVersion ? 'remove' : null);
  }

  private show(blob: Blob): void {
    this.release();
    this.objectUrl = URL.createObjectURL(blob);
    this.url.set(this.objectUrl);
  }

  private release(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = '';
    }
  }
}
