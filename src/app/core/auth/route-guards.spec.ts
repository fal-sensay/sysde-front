import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter, type RouterStateSnapshot } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { adminGuard, planningGuard, reportingGuard, settingsGuard, tasksGuard } from './auth.guard';
import { AuthService } from './auth.service';

/**
 * Accès aux sections par l'adresse : ce qu'un profil n'a pas dans son menu, il ne l'obtient pas en tapant l'URL. Les gardes
 * renvoient vers l'accueil. (Ce sont des gardes d'ergonomie : le serveur applique de toute façon les droits à chaque appel.)
 */
const POSTES = ['CD', 'CS', 'CF', 'CO', 'FS', 'MO', 'ES', 'SE', 'SU'] as const;
type Who = 'AD' | (typeof POSTES)[number];

function allowed(guard: typeof adminGuard, who: Who | undefined): boolean {
  const user =
    who === 'AD'
      ? { administrator: true, operator: { acronym: 'FIRCA', name: 'FIRCA' } }
      : {
          administrator: false,
          ...(who ? { poste: who } : {}),
          operator: { acronym: 'SAPH', name: 'SAPH' },
        };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { session: signal({ token: 't', user }) } },
    ],
  });
  const result = TestBed.runInInjectionContext(() =>
    guard({} as never, { url: '/x' } as RouterStateSnapshot),
  );
  if (result === true) {
    return true;
  }
  // Refusé : renvoi vers l'accueil, jamais vers une autre page protégée.
  expect(result).toBeInstanceOf(UrlTree);
  expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/');
  return false;
}

const ALL: readonly Who[] = ['AD', ...POSTES];
const MATRIX: readonly (readonly [string, typeof adminGuard, readonly Who[]])[] = [
  ['Tâches', tasksGuard, ['AD', 'CD', 'CS']],
  ['Planning', planningGuard, ['CS', 'CF', 'CO', 'FS', 'MO', 'ES', 'SE']],
  ['Reporting', reportingGuard, ['AD', 'SU', 'CD', 'CS', 'SE', 'CF', 'CO']],
  ['Paramètres', settingsGuard, ['AD', 'CS']],
  ['Administration (onglets des Paramètres)', adminGuard, ['AD']],
];

describe('gardes de routes : qui ouvre quelle section en tapant l’adresse', () => {
  for (const [section, guard, open] of MATRIX) {
    it.each(ALL)(`${section} : le profil %s`, (who) => {
      expect(allowed(guard, who)).toBe(open.includes(who));
    });
  }

  it('refuse tout à un compte sans poste qui n’est pas administrateur', () => {
    for (const [, guard] of MATRIX) {
      expect(allowed(guard, undefined)).toBe(false);
    }
  });
});
