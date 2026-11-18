import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';

import { SettingsApi } from '../data/settings.api';
import type { User } from '../data/settings.models';
import { TemporaryPasswordDialog } from './temporary-password.dialog';

export interface ResetPasswordData {
  readonly user: User;
}

/** Confirmation de la réinitialisation du mot de passe d'un compte, puis affichage unique du mot de passe temporaire. */
@Component({
  selector: 'sysde-reset-password-dialog',
  imports: [ButtonComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      title="Réinitialiser le mot de passe"
      [subtitle]="
        user.firstName + ' ' + user.lastName + (user.matricule ? ' · ' + user.matricule : '')
      "
    >
      <p class="ui-form__note">
        Un nouveau mot de passe temporaire sera généré et affiché une seule fois. Toutes les
        sessions ouvertes de ce compte seront coupées, et la personne devra choisir un mot de passe
        personnel à sa prochaine connexion.
      </p>
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Annuler</button>
        <button ui-button variant="primary" type="button" [loading]="busy()" (click)="confirm()">
          Réinitialiser
        </button>
      </div>
    </ui-dialog-shell>
  `,
})
export class ResetPasswordDialog {
  private readonly api = inject(SettingsApi);
  private readonly dialogs = inject(Dialog);
  private readonly toast = inject(ToastService);
  protected readonly ref = inject(DialogRef);
  protected readonly user = inject<ResetPasswordData>(DIALOG_DATA).user;
  protected readonly busy = signal(false);

  protected confirm(): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.users.resetPassword(this.user.id).subscribe({
      next: (password) => {
        this.ref.close();
        this.dialogs.open(TemporaryPasswordDialog, {
          data: { matricule: this.user.matricule ?? '', password, reset: true },
          panelClass: 'ui-dialog-panel',
          width: 'min(480px, calc(100vw - 32px))',
          backdropClass: 'ui-dialog-backdrop',
        });
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.toast.show(toApiError(error).message, 'error');
      },
    });
  }
}
