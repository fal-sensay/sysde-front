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

describe('authGuard avec mot de passe temporaire', () => {
  it('ne laisse que « Mon compte » ouvert, puis tout après le changement', () => {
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

    const blocked = run('/planning');
    expect(blocked).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(blocked as UrlTree)).toBe('/compte');
    expect(run('/compte')).toBe(true);

    auth.changePassword('temp', 'Nouveau2026!').subscribe();
    expect(auth.mustChangePassword()).toBe(false);
    expect(run('/planning')).toBe(true);
  });
});
