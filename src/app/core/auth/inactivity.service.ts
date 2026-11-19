import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, untracked } from '@angular/core';

import { AuthService } from './auth.service';
import { lastActivity, markActivity, msBeforeExpiry } from './inactivity';

/** Actions de l'utilisateur qui prouvent sa présence. Les appels réseau de fond (notifications…) n'en font pas partie. */
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'];
/** Une activité continue n'écrit dans le stockage partagé qu'à cette cadence. */
const WRITE_EVERY_MS = 5_000;
/** Marge ajoutée à l'attente pour ne pas se réveiller une milliseconde trop tôt. */
const SLACK_MS = 50;

/**
 * Ferme la session après 15 minutes sans action (règle `rules/session-inactivite.md`). Surveille tant qu'une session est
 * ouverte : un seul minuteur, réglé sur l'échéance, qui relit l'activité au réveil (donc sans coût à chaque mouvement de souris).
 * L'activité est partagée entre onglets, et une session retrouvée à l'ouverture du navigateur est contrôlée tout de suite.
 */
@Injectable({ providedIn: 'root' })
export class InactivityService {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);

  private seen = 0;
  private written = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect((onCleanup) => {
      if (!this.auth.isAuthenticated()) {
        return;
      }
      onCleanup(untracked(() => this.watch()));
    });
  }

  /** Commence la surveillance ; rend la fonction qui l'arrête. */
  private watch(): () => void {
    const now = Date.now();
    // Session retrouvée : on se fie à la dernière activité enregistrée ; sans elle (session antérieure à la règle), on part de maintenant.
    this.seen = lastActivity() ?? now;
    this.written = 0;

    const onActivity = (): void => {
      const at = Date.now();
      this.seen = at;
      if (at - this.written >= WRITE_EVERY_MS) {
        this.written = at;
        markActivity(at);
      }
    };
    const onVisible = (): void => {
      // Un onglet en arrière-plan ou un ordinateur en veille retarde les minuteurs : on contrôle au retour.
      if (!this.document.hidden) {
        this.check();
      }
    };

    const target = this.document.defaultView;
    for (const name of ACTIVITY_EVENTS) {
      target?.addEventListener(name, onActivity, { passive: true, capture: true });
    }
    this.document.addEventListener('visibilitychange', onVisible);
    this.check();

    return () => {
      for (const name of ACTIVITY_EVENTS) {
        target?.removeEventListener(name, onActivity, { capture: true });
      }
      this.document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(this.timer);
    };
  }

  /** Ferme la session si l'échéance est passée ; sinon règle le minuteur sur ce qu'il en reste. */
  private check(): void {
    clearTimeout(this.timer);
    // Le dernier onglet actif fait foi : on prend l'activité la plus récente, en mémoire ou partagée.
    const latest = Math.max(this.seen, lastActivity() ?? 0);
    const left = msBeforeExpiry(latest);
    if (left <= 0) {
      this.auth.expire();
      return;
    }
    this.timer = setTimeout(() => this.check(), left + SLACK_MS);
  }
}
