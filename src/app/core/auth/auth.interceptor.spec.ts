import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthApi } from './auth.api';
import { authInterceptor } from './auth.interceptor';
import type { Session } from './auth.models';
import { AuthService } from './auth.service';

const USER = {
  firstName: 'Awa',
  lastName: 'Koné',
  email: '',
  role: 'Chef secteur',
  administrator: false,
  operator: { acronym: 'SAPH', name: 'SAPH' },
};
const session = (token: string, refreshToken?: string): Session => ({
  token,
  user: USER,
  ...(refreshToken ? { refreshToken } : {}),
});

function setup(api: Partial<AuthApi>) {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'connexion', children: [] }]),
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthApi, useValue: api },
    ],
  });
  return {
    auth: TestBed.inject(AuthService),
    http: TestBed.inject(HttpClient),
    ctl: TestBed.inject(HttpTestingController),
  };
}

describe('authInterceptor', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('renouvelle la session sur un 401 et rejoue l’appel avec le nouveau jeton', () => {
    const refresh = vi.fn(() => of(session('neuf', 'rafraichi-2')));
    const { auth, http, ctl } = setup({
      login: () => of(session('vieux', 'rafraichi-1')),
      refresh,
    });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    let result: unknown;
    http.get('/plantations').subscribe((r) => (result = r));
    ctl
      .expectOne('/plantations')
      .flush({ message: 'expiré' }, { status: 401, statusText: 'Unauthorized' });
    const retry = ctl.expectOne('/plantations');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer neuf');
    retry.flush(['ok']);
    expect(result).toEqual(['ok']);
    expect(refresh).toHaveBeenCalledWith('rafraichi-1');
    expect(auth.session()?.refreshToken).toBe('rafraichi-2');
  });

  it('ne fait qu’un échange quand plusieurs appels expirent ensemble', () => {
    const refresh = vi.fn(() => of(session('neuf', 'rafraichi-2')));
    const { auth, http, ctl } = setup({
      login: () => of(session('vieux', 'rafraichi-1')),
      refresh,
    });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    http.get('/a').subscribe();
    http.get('/b').subscribe();
    for (const url of ['/a', '/b']) {
      ctl.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    expect(refresh).toHaveBeenCalledTimes(1);
    ctl.expectOne('/a').flush({});
    ctl.expectOne('/b').flush({});
  });

  it('ferme la session si le renouvellement échoue', () => {
    const { auth, http, ctl } = setup({
      login: () => of(session('vieux', 'rafraichi-1')),
      refresh: () => throwError(() => new Error('expirée')),
      logout: () => of(undefined),
    });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    let failed = false;
    http.get('/a').subscribe({ error: () => (failed = true) });
    ctl.expectOne('/a').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
    // règle rules/session-expiree.md : la session expirée ramène à la page de connexion
    expect(navigate).toHaveBeenCalledWith(['/connexion']);
  });

  it('ferme la session sur un 401 quand il n’y a pas de jeton de rafraîchissement', () => {
    const { auth, http, ctl } = setup({ login: () => of(session('seul')) });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    http.get('/a').subscribe({ error: () => undefined });
    ctl.expectOne('/a').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/connexion']);
  });

  it('révoque la session côté serveur à la déconnexion', () => {
    const logout = vi.fn(() => of(undefined));
    const { auth } = setup({ login: () => of(session('t', 'r1')), logout });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    auth.logout();
    expect(logout).toHaveBeenCalledWith('r1');
    expect(auth.isAuthenticated()).toBe(false);
  });
});
