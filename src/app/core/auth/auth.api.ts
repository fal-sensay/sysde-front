import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';

import { toSession, type LoginResponseDto } from './auth.mapper';
import type { Credentials, PasswordChange, Session } from './auth.models';

/** Accès à l'authentification ; deux implémentations interchangeables (démo et HTTP). */
export abstract class AuthApi {
  abstract login(credentials: Credentials): Observable<Session>;
  abstract changePassword(change: PasswordChange): Observable<void>;
  /** Échange le jeton de rafraîchissement contre une nouvelle session (le back le fait tourner : il ne sert qu'une fois). */
  abstract refresh(refreshToken: string): Observable<Session>;
  /** Révoque le jeton de rafraîchissement et sa famille. */
  abstract logout(refreshToken: string): Observable<void>;
}

/**
 * Appelle le back Spring Boot : `POST {apiBaseUrl}/auth/login` → `{ token, user }` et
 * `POST {apiBaseUrl}/auth/mot-de-passe` avec `{ currentPassword, newPassword }` (réponse 204).
 */
@Injectable()
export class HttpAuthApi extends AuthApi {
  private readonly http = inject(HttpClient);

  /**
   * Le back identifie par **matricule** (ex. SAPH-CS-00001), pas par e-mail : un e-mail peut être partagé par plusieurs comptes
   * d'une même personne. Le champ `email` des identifiants porte donc le matricule en mode HTTP.
   */
  login({ email, password }: Credentials): Observable<Session> {
    return this.http
      .post<LoginResponseDto>('/auth/login', { matricule: email.trim(), password })
      .pipe(map(toSession));
  }

  changePassword({ currentPassword, newPassword, refreshToken }: PasswordChange): Observable<void> {
    return this.http.post<void>('/auth/mot-de-passe', {
      currentPassword,
      newPassword,
      ...(refreshToken ? { refreshToken } : {}),
    });
  }

  refresh(refreshToken: string): Observable<Session> {
    return this.http.post<LoginResponseDto>('/auth/refresh', { refreshToken }).pipe(map(toSession));
  }

  logout(refreshToken: string): Observable<void> {
    return this.http.post<void>('/auth/logout', { refreshToken });
  }
}
