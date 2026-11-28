import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { inject, signal } from '@angular/core';
import type { FormGroup } from '@angular/forms';
import { of, switchMap, type Observable } from 'rxjs';

import { ToastService } from '@core/notifications/toast.service';
import { toApiError } from '@core/http/api-error';

import { TemporaryPasswordHold } from '../data/temporary-password.hold';
import { SettingsStore, type EntityState } from '../state/settings.store';
import { ResetPasswordDialog } from './reset-password.dialog';
import { TemporaryPasswordDialog } from './temporary-password.dialog';

export interface EntityDialogData<T> {
  /** Élément à modifier ; `null` pour une création. */
  readonly item: T | null;
}

/** Comportement commun des fenêtres de création / modification. */
export abstract class EntityDialog<T extends { readonly id: string }, I> {
  protected readonly store = inject(SettingsStore);
  protected readonly toast = inject(ToastService);
  private readonly dialogs = inject(Dialog);
  private readonly passwords = inject(TemporaryPasswordHold);
  protected readonly ref = inject<DialogRef<T>>(DialogRef);
  protected readonly item = inject<EntityDialogData<T>>(DIALOG_DATA).item;

  protected readonly editing = this.item !== null;
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);

  protected abstract readonly state: EntityState<T, I>;
  protected abstract readonly form: FormGroup;
  protected abstract readonly successMessage: string;
  protected abstract toInput(): I;

  /** Étape qui suit l'enregistrement (un fichier à envoyer, par exemple) ; elle ne doit pas échouer. */
  protected afterSave(saved: T): Observable<T> {
    return of(saved);
  }

  protected submit(): void {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }
    this.saving.set(true);
    const request = this.state
      .save(this.item?.id ?? null, this.toInput())
      .pipe(switchMap((saved) => this.afterSave(saved)));
    request.subscribe({
      next: (saved) => {
        // Un compte créé est annoncé avec son matricule (celui que le serveur vient d'attribuer).
        const matricule =
          !this.editing && 'matricule' in saved ? String(saved.matricule ?? '') : '';
        this.toast.show(
          matricule ? `${this.successMessage} Matricule : ${matricule}.` : this.successMessage,
          'success',
        );
        this.ref.close();
        // Un compte créé : le mot de passe temporaire n'est montré qu'une fois, on l'affiche à celui qui l'a créé.
        const password = this.passwords.take(saved.id);
        if (password) {
          const matricule = 'matricule' in saved ? String(saved.matricule) : '';
          this.dialogs.open(TemporaryPasswordDialog, {
            data: { matricule, password },
            panelClass: 'ui-dialog-panel',
            width: 'min(480px, calc(100vw - 32px))',
            backdropClass: 'ui-dialog-backdrop',
          });
        }
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.toast.show(toApiError(error).message, 'error');
      },
    });
  }

  /** Réinitialisation du mot de passe d'un compte existant et actif (fenêtre de confirmation). */
  protected resetPassword(): void {
    if (this.item && 'matricule' in this.item) {
      this.dialogs.open(ResetPasswordDialog, {
        data: { user: this.item },
        panelClass: 'ui-dialog-panel',
        width: 'min(480px, calc(100vw - 32px))',
        backdropClass: 'ui-dialog-backdrop',
      });
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  /** Message d'une règle métier portée par le formulaire entier (affiché après une tentative). */
  protected formError(): string {
    const errors = this.form.errors;
    const first = errors ? Object.values(errors).find((v) => typeof v === 'string') : undefined;
    return this.submitted() && typeof first === 'string' ? first : '';
  }
}
