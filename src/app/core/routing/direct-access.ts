import { Location } from '@angular/common';
import { inject, provideAppInitializer, type EnvironmentProviders } from '@angular/core';

/**
 * Accès direct aux pages (règle `rules/acces-direct.md`) : une page interne ne s'ouvre jamais parce que l'adresse a été tapée,
 * collée, ajoutée aux favoris ou actualisée ; seule la navigation de l'application (menus, boutons, précédent / suivant du
 * navigateur) y mène. Au chargement de l'application, toute adresse autre que l'accueil et la connexion est ramenée à la racine
 * avant que le routeur ne la lise. Les paramètres de l'adresse sont écartés (un `?retour=` collé ne doit pas rouvrir une page
 * interne après la connexion).
 */
export function entryPathFor(path: string): '/' | '/connexion' {
  const clean = path.split(/[?#]/)[0]?.replace(/\/+$/, '') ?? '';
  return clean === '/connexion' ? '/connexion' : '/';
}

/** Ramène l'adresse du navigateur à une entrée autorisée ; rend `true` si elle a été changée. */
export function redirectDirectAccess(location: Pick<Location, 'path' | 'replaceState'>): boolean {
  const current = location.path();
  const entry = entryPathFor(current);
  if (current === entry || (entry === '/' && current === '')) {
    return false;
  }
  location.replaceState(entry);
  return true;
}

/** Exécuté au démarrage, avant la première navigation du routeur. */
export function provideDirectAccessGuard(): EnvironmentProviders {
  return provideAppInitializer(() => {
    redirectDirectAccess(inject(Location));
  });
}
