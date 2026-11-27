import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';

import type { Plantation } from './data/plantations.models';
import { PlantationsStore } from './state/plantations.store';

/** Confirmation de suppression ; le serveur la refuse tant qu'un planning ou une réalisation cite la plantation. */
@Component({
  selector: 'sysde-plantation-delete-dialog',
  imports: [ButtonComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell title="Supprimer la plantation" [subtitle]="p.code + ' · ' + p.planter.name">
      <p class="text">
        La plantation disparaît des listes et de la carte. Si elle n’existe plus sur le terrain,
        enregistrez plutôt son année de destruction : elle reste alors dans l’historique.
      </p>
      @if (error()) {
        <p class="ui-form__error" role="alert">{{ error() }}</p>
      }
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Annuler</button>
        <button
          ui-button
          variant="danger"
          type="button"
          [loading]="store.saving()"
          (click)="confirm()"
        >
          Supprimer
        </button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .text {
      margin-bottom: 12px;
      font-size: 14px;
      line-height: 1.5;
    }
  `,
})
export class PlantationDeleteDialog {
  protected readonly p = inject<Plantation>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly store = inject(PlantationsStore);
  protected readonly error = signal('');

  protected confirm(): void {
    this.store.remove(
      this.p,
      () => this.ref.close(),
      (message) => this.error.set(message),
    );
  }
}
