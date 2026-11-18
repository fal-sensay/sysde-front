import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { AuthService } from '@core/auth/auth.service';
import { CurrentUser } from '@core/auth/current-user';

import { NotificationsApi } from './notifications.api';
import { ToastService, type ToastTone } from './toast.service';

export interface AppNotification {
  readonly id: string;
  /** E-mail du destinataire. */
  readonly to: string;
  readonly title: string;
  readonly message: string;
  readonly tone: ToastTone;
  readonly createdAt: string;
  readonly read: boolean;
}

const KEY = 'sysde.notifications';
/** Intervalle de relecture des notifications du back (le serveur ne pousse rien). */
const POLL_MS = 60_000;

function load(): readonly AppNotification[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AppNotification[]) : [];
  } catch {
    return [];
  }
}

/**
 * Notifications de l'application. En démo elles sont gardées dans le navigateur. Avec le back réel, elles viennent de
 * `GET /notifications` (destinataire déduit du jeton), relues toutes les minutes tant que la session est ouverte ; c'est le
 * serveur qui les crée (validation d'un planning, etc.) : {@link notify} ne fait alors rien.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly currentUser = inject(CurrentUser);
  private readonly toast = inject(ToastService);
  private readonly api = inject(NotificationsApi);
  private readonly remote = this.api.remote;
  /** Seulement avec le back réel : l'état de la session décide du moment où lire les notifications. */
  private readonly auth = this.remote ? inject(AuthService) : null;
  private readonly all = signal<readonly AppNotification[]>(this.remote ? [] : load());
  private announcedFor = '';

  /** Qui est connecté, pour annoncer une fois par connexion ; vide si personne. */
  private readonly identity = computed(() =>
    this.auth ? (this.auth.session() ? 'session' : '') : this.currentUser.user().email,
  );

  /** Notifications du collaborateur connecté, les plus récentes d'abord. */
  readonly mine = computed(() =>
    this.all()
      .filter((n) => this.remote || n.to === this.currentUser.user().email)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  readonly unread = computed(() => this.mine().filter((n) => !n.read).length);

  constructor() {
    // À la connexion, prévient une fois si des notifications attendent.
    effect(() => {
      const identity = this.identity();
      const count = this.unread();
      if (!identity) {
        this.announcedFor = '';
      } else if (identity !== this.announcedFor && count > 0) {
        this.announcedFor = identity;
        this.toast.show(
          count === 1
            ? 'Vous avez une nouvelle notification.'
            : `Vous avez ${count} nouvelles notifications.`,
          'info',
          6000,
        );
      }
    });

    // Avec le back : lecture à l'ouverture de la session, puis toutes les minutes ; vidées à la déconnexion.
    if (this.auth) {
      const signedIn = computed(() => this.auth?.session() !== null);
      effect((onCleanup) => {
        if (!signedIn()) {
          this.all.set([]);
          return;
        }
        untracked(() => this.reload());
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || !document.hidden) {
            this.reload();
          }
        }, POLL_MS);
        onCleanup(() => clearInterval(timer));
      });
    }
  }

  /** Relit les notifications du back ; en cas d'échec on garde la liste affichée (rien à signaler à l'utilisateur). */
  reload(): void {
    this.api.list().subscribe({
      next: (list) => this.all.set(list.map((n) => ({ ...n, to: '' }))),
      error: () => undefined,
    });
  }

  /** Envoie une notification au destinataire (identifié par son e-mail). */
  notify(to: string, title: string, message: string, tone: ToastTone = 'info'): void {
    if (this.remote || !to) {
      return;
    }
    const item: AppNotification = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      to,
      title,
      message,
      tone,
      createdAt: new Date().toISOString(),
      read: false,
    };
    this.save([item, ...this.all()].slice(0, 200));
  }

  markAllRead(): void {
    const email = this.currentUser.user().email;
    this.save(this.all().map((n) => (this.remote || n.to === email ? { ...n, read: true } : n)));
    if (this.remote) {
      this.api.markAllRead().subscribe({ error: () => this.reload() });
    }
  }

  markRead(id: string): void {
    this.save(this.all().map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (this.remote) {
      this.api.markRead(id).subscribe({ error: () => this.reload() });
    }
  }

  private save(list: readonly AppNotification[]): void {
    this.all.set(list);
    if (this.remote) {
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // Stockage indisponible : les notifications valent pour cette session seulement.
    }
  }
}
