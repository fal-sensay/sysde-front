import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter, type RouterStateSnapshot } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthApi } from './auth.api';
import { authGuard } from './auth.guard';
import type { Session } from './auth.models';
import { AuthService } from './auth.service';

const temporary: Session = {
  token: 't',
  mustChangePassword: true,
  user: {
    firstName: 'A',
    lastName: 'B',
    email: '',
    role: 'Chef secteur',
    administrator: false,
    operator: { acronym: 'SAPH', name: 'SAPH' },
  },
};

describe('authGuard avec mot de passe par défaut', () => {
  it('ne bloque rien : l’utilisateur est averti, pas enfermé sur « Mon compte »', () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthApi,
          useValue: { login: () => of(temporary), changePassword: () => of(undefined) },
        },
      ],
    });
    const auth = TestBed.inject(AuthService);
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    const run = (url: string) =>
      TestBed.runInInjectionContext(() => authGuard({} as never, { url } as RouterStateSnapshot));

    // Le drapeau reste levé (l'avertissement s'affiche) mais toutes les routes restent ouvertes.
    expect(auth.mustChangePassword()).toBe(true);
    expect(run('/planning')).toBe(true);
    expect(run('/compte')).toBe(true);

    auth.changePassword('sysde', 'Nouveau2026!').subscribe();
    expect(auth.mustChangePassword()).toBe(false);
    expect(run('/planning')).toBe(true);
  });

  it('renvoie toujours vers la connexion quand personne n’est connecté', () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthApi, useValue: {} }],
    });
    const blocked = TestBed.runInInjectionContext(() =>
      authGuard({} as never, { url: '/planning' } as RouterStateSnapshot),
    );
    expect(blocked).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(blocked as UrlTree)).toContain('/connexion');
  });
});
