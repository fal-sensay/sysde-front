import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';

import { AuthService } from './auth.service';
import { CurrentUser } from './current-user';

/** Réserve une route aux utilisateurs connectés ; sinon renvoie vers la connexion. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/connexion'], { queryParams: { retour: state.url } });
  }
  // Mot de passe temporaire : seule la page « Mon compte » reste ouverte, le temps de le changer.
  return auth.mustChangePassword() && !state.url.startsWith('/compte')
    ? router.createUrlTree(['/compte'])
    : true;
};

/** Évite d'afficher la connexion à quelqu'un qui est déjà connecté. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isAuthenticated() ? router.createUrlTree(['/']) : true;
};

/** Réserve une route aux administrateurs ; les autres sont renvoyés à l'accueil. */
export const adminGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(CurrentUser).isAdministrator() ? true : router.createUrlTree(['/']);
};

/** Ouvre les paramètres aux administrateurs et aux chefs secteur ; les autres vont à l'accueil. */
export const settingsGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(CurrentUser).canSettings() ? true : router.createUrlTree(['/']);
};

/** Réserve le reporting aux administrateurs, aux superviseurs et aux chefs de département et de secteur. */
export const reportingGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(CurrentUser).canReport() ? true : router.createUrlTree(['/']);
};

/** Le menu Tâches n'est pas ouvert au superviseur ni aux postes CF, CO, FS, MO, ES et SE : renvoi vers l'accueil. */
export const tasksGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(CurrentUser).canTask() ? true : router.createUrlTree(['/']);
};

/** Réserve le planning aux postes CS, CF, CO, FS, MO et ES. */
export const planningGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(CurrentUser).canPlan() ? true : router.createUrlTree(['/']);
};

/** N'accepte que des chemins internes pour la redirection après connexion. */
export function safeReturnUrl(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    ? value
    : '/';
}
