import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { EMPTY, catchError, finalize, shareReplay, tap, type Observable } from 'rxjs';

import { AuthApi } from './auth.api';
import type { Credentials, Session } from './auth.models';
import { INACTIVITY_MESSAGE, clearActivity, markActivity } from './inactivity';

const STORAGE_KEY = 'sysde-session';

function isSession(value: unknown): value is Session {
  const candidate = value as Partial<Session> | null;
  return !!candidate && typeof candidate.token === 'string' && !!candidate.user;
}

/** Où la session est conservée : « local » survit à la fermeture du navigateur, « session » s'arrête avec l'onglet. */
type StorageKind = 'local' | 'session';

function readStored(): { session: Session; kind: StorageKind } | null {
  for (const kind of ['local', 'session'] as const) {
    const storage = safeStorage(kind);
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (isSession(parsed)) {
        return { session: parsed, kind };
      }
    } catch {
      // Contenu illisible : on l'ignore.
    }
  }
  return null;
}

function safeStorage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? localStorage : sessionStorage;
  } catch {
    return null;
  }
}

/** Session de l'utilisateur : connexion, déconnexion et conservation entre deux visites. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);

  private readonly stored = readStored();
  private readonly _session = signal<Session | null>(this.stored?.session ?? null);
  private kind: StorageKind = this.stored?.kind ?? 'session';
  /** Rafraîchissement en cours : plusieurs appels refusés en même temps n'en déclenchent qu'un seul (le jeton ne sert qu'une fois). */
  private refreshing: Observable<Session> | null = null;

  /** Pourquoi la session s'est fermée sans que l'utilisateur l'ait demandé (affiché sur la page de connexion) ; vide sinon. */
  private readonly _notice = signal('');

  readonly session = this._session.asReadonly();
  readonly notice = this._notice.asReadonly();
  readonly isAuthenticated = computed(() => this._session() !== null);
  /** Mot de passe par défaut : un avertissement reste affiché tant qu'il n'est pas changé, sans rien bloquer. */
  readonly mustChangePassword = computed(() => this._session()?.mustChangePassword === true);

  /**
   * Ouvre une session. Avec « Rester connecté », elle survit à la fermeture du navigateur ;
   * sinon elle s'arrête avec l'onglet.
   */
  login(credentials: Credentials, remember: boolean): Observable<Session> {
    return this.api.login(credentials).pipe(
      tap((session) => {
        this.clearStorage();
        this.open(session, remember ? 'local' : 'session');
        // La connexion est une action : elle repart à zéro (sinon l'activité d'un utilisateur précédent déconnecterait aussitôt).
        markActivity();
        this._notice.set('');
      }),
    );
  }

  /** Change le mot de passe du compte connecté ; la session reste ouverte (les autres sont révoquées par le back). */
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    const session = this._session();
    return this.api
      .changePassword({
        currentPassword,
        newPassword,
        email: session?.user.email ?? '',
        ...(session?.refreshToken ? { refreshToken: session.refreshToken } : {}),
      })
      .pipe(
        tap(() => {
          const current = this._session();
          if (current?.mustChangePassword) {
            this.open({ ...current, mustChangePassword: false }, this.kind);
          }
        }),
      );
  }

  /** Vrai si la session peut être renouvelée sans repasser par la connexion. */
  canRefresh(): boolean {
    return !!this._session()?.refreshToken;
  }

  /**
   * Renouvelle le jeton d'accès avec le jeton de rafraîchissement. Un seul échange à la fois : les appels simultanés
   * partagent le même résultat. Un échec (jeton expiré, déjà utilisé, compte désactivé) laisse l'appelant fermer la session.
   */
  refresh(): Observable<Session> {
    const token = this._session()?.refreshToken;
    if (!token) {
      return EMPTY;
    }
    this.refreshing ??= this.api.refresh(token).pipe(
      tap((session) => this.open(session, this.kind)),
      finalize(() => (this.refreshing = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refreshing;
  }

  /** Ferme la session pour inactivité (règle des 15 minutes) et l'explique sur la page de connexion. */
  expire(): void {
    this._notice.set(INACTIVITY_MESSAGE);
    this.logout();
  }

  logout(): void {
    const token = this._session()?.refreshToken;
    if (token) {
      // Révoque la session côté serveur (le jeton d'accès est encore joint : on lance l'appel avant de l'effacer).
      this.api
        .logout(token)
        .pipe(catchError(() => EMPTY))
        .subscribe();
    }
    this.clearStorage();
    clearActivity();
    this._session.set(null);
    void this.router.navigate(['/connexion']);
  }

  private open(session: Session, kind: StorageKind): void {
    this.kind = kind;
    try {
      safeStorage(kind)?.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Stockage indisponible : la session reste en mémoire pour cette visite.
    }
    this._session.set(session);
  }

  private clearStorage(): void {
    for (const storage of [safeStorage('local'), safeStorage('session')]) {
      try {
        storage?.removeItem(STORAGE_KEY);
      } catch {
        // Rien à nettoyer.
      }
    }
  }
}
