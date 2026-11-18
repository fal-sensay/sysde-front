import type { SessionUser } from './current-user';

export interface Credentials {
  readonly email: string;
  readonly password: string;
}

/** Session ouverte : jeton d'accès (envoyé au back) et profil de l'utilisateur. */
export interface Session {
  readonly token: string;
  readonly user: SessionUser;
  /** Jeton de rafraîchissement (back réel) : échangé contre un nouveau jeton d'accès quand celui-ci expire. */
  readonly refreshToken?: string;
  /** Mot de passe temporaire à remplacer avant tout usage de l'application. */
  readonly mustChangePassword?: boolean;
}

/** Demande de changement de mot de passe de l'utilisateur connecté. */
export interface PasswordChange {
  readonly currentPassword: string;
  readonly newPassword: string;
  /** Adresse du compte : n'est utilisée que par le mode démonstration (le back identifie par le jeton). */
  readonly email: string;
  /** Jeton de rafraîchissement de la session courante : le back la conserve et révoque les autres sessions. */
  readonly refreshToken?: string;
}
