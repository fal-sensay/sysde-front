/**
 * Règle de déconnexion automatique du web (voir `rules/session-inactivite.md`) : 15 minutes sans action de
 * l'utilisateur ferment la session. Ces fonctions ne dépendent pas d'Angular : `AuthService` et `InactivityService` les
 * partagent sans se référencer l'un l'autre.
 */

/** Durée d'inactivité au-delà de laquelle la session est fermée. */
export const INACTIVITY_LIMIT_MS = 15 * 60_000;

/** Message montré sur la page de connexion après une déconnexion pour inactivité. */
export const INACTIVITY_MESSAGE =
  'Vous avez été déconnecté pour cause de 15 minutes d’inactivité. Reconnectez-vous pour continuer.';

/** Dernière action de l'utilisateur, partagée entre les onglets (le plus récent des onglets décide). */
const ACTIVITY_KEY = 'sysde-last-activity';

/** Heure (ms) de la dernière action connue, ou `null` si elle n'a jamais été enregistrée. */
export function lastActivity(): number | null {
  try {
    const value = Number(localStorage.getItem(ACTIVITY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function markActivity(at = Date.now()): void {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(at));
  } catch {
    // Stockage indisponible : la règle s'applique alors par onglet, à partir de l'activité en mémoire.
  }
}

export function clearActivity(): void {
  try {
    localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // Rien à effacer.
  }
}

/** Millisecondes avant l'échéance depuis `lastSeen` ; négatif ou nul : l'inactivité est atteinte. */
export function msBeforeExpiry(lastSeen: number, now = Date.now()): number {
  return INACTIVITY_LIMIT_MS - (now - lastSeen);
}
