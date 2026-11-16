import { Injectable } from '@angular/core';

/**
 * Mot de passe temporaire d'un compte qui vient d'être créé : le back ne le montre **qu'une fois**, à la création. Il passe de
 * l'adaptateur à la fenêtre de création par ici, sans entrer dans les données de la liste, et se retire dès qu'il est lu.
 */
@Injectable({ providedIn: 'root' })
export class TemporaryPasswordHold {
  private readonly held = new Map<string, string>();

  put(accountId: string, password: string): void {
    this.held.set(accountId, password);
  }

  /** Lit puis oublie. */
  take(accountId: string): string | null {
    const password = this.held.get(accountId) ?? null;
    this.held.delete(accountId);
    return password;
  }
}
