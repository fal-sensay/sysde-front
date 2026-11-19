import { describe, expect, it } from 'vitest';

import { entryPathFor, redirectDirectAccess } from './direct-access';

function fakeLocation(path: string) {
  const state = { path, replaced: [] as string[] };
  return {
    state,
    path: () => state.path,
    replaceState: (next: string) => {
      state.replaced.push(next);
      state.path = next;
    },
  };
}

describe('accès direct aux pages', () => {
  it.each([
    ['', '/'],
    ['/', '/'],
    ['/connexion', '/connexion'],
    ['/connexion/', '/connexion'],
    ['/connexion?retour=/planning/elaboration', '/connexion'],
    ['/tableau-de-bord', '/'],
    ['/planning/elaboration', '/'],
    ['/planning/equipe/0192-abc', '/'],
    ['/parametres/operateurs?x=1', '/'],
    ['/taches#haut', '/'],
    ['/page-qui-n-existe-pas', '/'],
  ])('l’adresse « %s » devient « %s »', (typed, entry) => {
    expect(entryPathFor(typed)).toBe(entry);
  });

  it('ramène à la racine une page interne ouverte par son adresse', () => {
    const location = fakeLocation('/planning/equipe/0192-abc?retour=/x');
    expect(redirectDirectAccess(location)).toBe(true);
    expect(location.state.replaced).toEqual(['/']);
  });

  it('retire le paramètre de retour collé sur l’adresse de connexion', () => {
    const location = fakeLocation('/connexion?retour=/parametres/permissions');
    expect(redirectDirectAccess(location)).toBe(true);
    expect(location.state.replaced).toEqual(['/connexion']);
  });

  it('ne touche pas à l’accueil, ni à la connexion telle quelle', () => {
    for (const path of ['', '/', '/connexion']) {
      const location = fakeLocation(path);
      expect(redirectDirectAccess(location)).toBe(false);
      expect(location.state.replaced).toEqual([]);
    }
  });
});
