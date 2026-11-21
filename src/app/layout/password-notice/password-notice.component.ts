import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '@core/auth/auth.service';
import { IconComponent } from '@shared/ui/icon/icon.component';

/**
 * Avertissement permanent « mot de passe à changer », tant que le compte a encore son mot de passe par défaut.
 * C'est une invitation et non une obligation : rien n'est bloqué, le message disparaît dès que le mot de passe
 * est changé (page « Mon compte »).
 */
@Component({
  selector: 'sysde-password-notice',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[hidden]': '!auth.mustChangePassword()' },
  template: `
    @if (auth.mustChangePassword()) {
      <a class="notice" routerLink="/compte" role="status">
        <ui-icon name="alert" />
        <span class="text">
          <b>Mot de passe à changer.</b>
          <span class="detail">Vous utilisez le mot de passe par défaut.</span>
        </span>
        <span class="action">Changer</span>
      </a>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      margin-right: auto;
    }
    :host([hidden]) {
      display: none;
    }
    .notice {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      max-width: 100%;
      padding: 7px 12px;
      border-radius: 10px;
      background: var(--amber-100);
      color: var(--amber-700);
      font-size: 13px;
      line-height: 1.3;
      text-decoration: none;
    }
    .notice:hover .action {
      text-decoration: underline;
    }
    .notice:focus-visible {
      outline: 2px solid var(--green-700);
      outline-offset: 2px;
    }
    .text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .detail {
      margin-left: 6px;
    }
    .action {
      flex: none;
      font-weight: 600;
    }
    @media (max-width: 640px) {
      .detail {
        display: none;
      }
    }
  `,
})
export class PasswordNoticeComponent {
  protected readonly auth = inject(AuthService);
}
