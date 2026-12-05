import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { toApiError } from '@core/http/api-error';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';

import type { ImportReport } from './data/plantations.models';
import { reasonInFrench } from './data/plantations.import';
import { PlantationsStore } from './state/plantations.store';

export interface PlantationImportData {
  /** Fichier envoyé au back (CSV ou GeoJSON ; un classeur Excel y arrive déjà converti en CSV). */
  readonly file: File;
  /** Nom du fichier choisi par l'utilisateur, quand il diffère de `file` (classeur Excel converti). */
  readonly source?: string;
}

/**
 * Import de plantations : le fichier est d'abord **simulé** (rien n'est enregistré, le rapport est celui d'un vrai import),
 * puis l'utilisateur confirme. Les lignes refusées n'empêchent pas d'importer les autres.
 */
@Component({
  selector: 'sysde-plantation-import-dialog',
  imports: [ButtonComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      title="Importer des plantations"
      subtitle="Modèle d’import (Excel), CSV, ou GeoJSON avec le contour."
    >
      <p class="file">
        <strong>{{ name }}</strong>
        <span>{{ size }}</span>
      </p>
      @if (running()) {
        <p class="state" role="status">
          {{ confirming() ? 'Import en cours…' : 'Simulation en cours…' }}
        </p>
      }
      @if (error()) {
        <p class="ui-form__error" role="alert">{{ error() }}</p>
      }
      @if (report(); as r) {
        <p class="note">Simulation : rien n’est encore enregistré.</p>
        <div class="stats">
          <div class="stat ok">
            <span>Créées</span><strong>{{ r.created }}</strong>
          </div>
          <div class="stat">
            <span>Mises à jour</span><strong>{{ r.updated }}</strong>
          </div>
          <div class="stat" [class.bad]="r.rejected > 0">
            <span>Rejetées</span><strong>{{ r.rejected }}</strong>
          </div>
        </div>
        @if (r.rejections.length > 0) {
          <table>
            <caption>
              Lignes rejetées
            </caption>
            <thead>
              <tr>
                <th scope="col">Ligne</th>
                <th scope="col">Motif</th>
              </tr>
            </thead>
            <tbody>
              @for (x of r.rejections; track x.line) {
                <tr>
                  <td>{{ x.line }}</td>
                  <td>{{ reason(x.reason) }}</td>
                </tr>
              }
            </tbody>
          </table>
        }
        @for (w of r.warnings; track w) {
          <p class="ui-form__note">{{ w }}</p>
        }
      }
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Annuler</button>
        <button
          ui-button
          variant="primary"
          type="button"
          [disabled]="valid() === 0 || running()"
          [loading]="confirming()"
          (click)="confirm()"
        >
          {{ valid() === 0 ? 'Rien à importer' : 'Importer les ' + valid() + ' lignes valides' }}
        </button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .file {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      font-size: 14px;
    }
    .file span,
    .state,
    .note {
      font-size: 13px;
      color: var(--ink-500);
    }
    .state,
    .note {
      margin-top: 12px;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin: 12px 0;
    }
    .stat {
      display: grid;
      gap: 6px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-500);
    }
    .stat strong {
      font-size: 24px;
      line-height: 1.2;
      color: var(--ink-900);
    }
    .stat.ok strong {
      color: var(--ok-700);
    }
    .stat.bad strong {
      color: var(--red-700);
    }
    table {
      width: 100%;
      margin-bottom: 12px;
      border-collapse: collapse;
      font-size: 13px;
    }
    caption {
      padding: 10px 14px;
      text-align: left;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--on-action);
      background: linear-gradient(135deg, var(--action-from), var(--action-to));
      border-radius: var(--radius-md) var(--radius-md) 0 0;
    }
    th {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    td {
      padding: 10px 14px;
      border: 1px solid var(--line);
      border-top: 0;
      vertical-align: top;
    }
    td:first-child {
      width: 72px;
      font-weight: 600;
      white-space: nowrap;
    }
  `,
})
export class PlantationImportDialog {
  private readonly data = inject<PlantationImportData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  private readonly store = inject(PlantationsStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly file = this.data.file;
  protected readonly name = this.data.source ?? this.data.file.name;
  protected readonly reason = reasonInFrench;
  protected readonly size = `${Math.max(1, Math.round(this.data.file.size / 1024)).toLocaleString('fr-FR')} Ko`;
  protected readonly report = signal<ImportReport | null>(null);
  protected readonly running = signal(true);
  protected readonly confirming = signal(false);
  protected readonly error = signal('');
  /** Lignes que le vrai import enregistrerait. */
  protected readonly valid = computed(() => {
    const r = this.report();
    return r ? r.created + r.updated : 0;
  });

  constructor() {
    this.store
      .importFile(this.file, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.report.set(r);
          this.running.set(false);
        },
        error: (e: unknown) => {
          this.error.set(toApiError(e).message);
          this.running.set(false);
        },
      });
  }

  protected confirm(): void {
    this.running.set(true);
    this.confirming.set(true);
    this.error.set('');
    this.store
      .importFile(this.file, false)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.store.imported(r);
          this.ref.close(r);
        },
        error: (e: unknown) => {
          this.error.set(toApiError(e).message);
          this.running.set(false);
          this.confirming.set(false);
        },
      });
  }
}
