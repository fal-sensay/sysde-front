import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';

export interface TemporaryPasswordData {
  readonly matricule: string;
  readonly password: string;
  /** Mot de passe remis à un compte existant (et non à un compte créé). */
  readonly reset?: boolean;
}

/**
 * Mot de passe remis avec un compte : le mot de passe par défaut d'un compte créé (« sysde »), ou le mot de passe aléatoire
 * d'une réinitialisation. À remettre à la personne, qui est invitée à le changer sans y être obligée.
 */
@Component({
  selector: 'sysde-temporary-password-dialog',
  imports: [ButtonComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="data.reset ? 'Mot de passe réinitialisé' : 'Compte créé'"
      subtitle="Remettez ces identifiants à la personne : le mot de passe ne sera plus affiché."
    >
      <dl class="creds">
        <dt>Matricule</dt>
        <dd>{{ data.matricule }}</dd>
        <dt>{{ data.reset ? 'Mot de passe temporaire' : 'Mot de passe par défaut' }}</dt>
        <dd class="secret">{{ data.password }}</dd>
      </dl>
      <p class="note">
        Un avertissement lui rappellera de choisir un mot de passe personnel, sans l’y obliger.
      </p>
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="copy()">
          {{ copied() ? 'Copié' : 'Copier le mot de passe' }}
        </button>
        <button ui-button variant="primary" type="button" (click)="ref.close()">Fermer</button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .creds {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 8px 16px;
      margin: 0 0 12px;
    }
    dt {
      color: var(--ink-500);
      font-size: 13px;
    }
    dd {
      margin: 0;
      font-weight: 600;
    }
    .secret {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.04em;
      user-select: all;
    }
    .note {
      margin: 0;
      color: var(--ink-500);
      font-size: 13px;
    }
  `,
})
export class TemporaryPasswordDialog {
  protected readonly data = inject<TemporaryPasswordData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly copied = signal(false);

  protected copy(): void {
    void navigator.clipboard?.writeText(this.data.password).then(() => this.copied.set(true));
  }
}
