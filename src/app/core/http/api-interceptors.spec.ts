import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthApi } from '@core/auth/auth.api';
import type { Session } from '@core/auth/auth.models';
import { AuthService } from '@core/auth/auth.service';
import { APP_CONFIG } from '@core/config/app-config';

import { ApiError } from './api-error';
import { API_INTERCEPTORS } from './api-interceptors';

const session = (token: string, refreshToken: string): Session => ({
  token,
  refreshToken,
  user: {
    firstName: 'Awa',
    lastName: 'Koné',
    email: '',
    role: 'Chef secteur',
    administrator: false,
    operator: { acronym: 'SAPH', name: 'SAPH' },
  },
});

/**
 * La chaîne réelle de l'application (`API_INTERCEPTORS`), et non l'intercepteur de session seul : c'est l'ordre des
 * intercepteurs qui garantit qu'un 401 est reconnu avant d'être transformé en message lisible.
 */
function setup(api: Partial<AuthApi>) {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'connexion', children: [] }]),
      provideHttpClient(withInterceptors(API_INTERCEPTORS)),
      provideHttpClientTesting(),
      {
        provide: APP_CONFIG,
        useValue: { production: false, apiBaseUrl: 'http://api', useDemoData: false },
      },
      { provide: AuthApi, useValue: api },
    ],
  });
  return {
    auth: TestBed.inject(AuthService),
    http: TestBed.inject(HttpClient),
    ctl: TestBed.inject(HttpTestingController),
  };
}

describe('chaîne des intercepteurs de l’API', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('session révoquée : le renouvellement échoue, la session est fermée et on revient à la connexion', () => {
    const { auth, http, ctl } = setup({
      login: () => of(session('vieux', 'r1')),
      refresh: () => throwError(() => new Error('révoquée')),
      logout: () => of(undefined),
    });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    let error: unknown;
    http.get('/plantations').subscribe({ error: (e: unknown) => (error = e) });
    ctl.expectOne('http://api/plantations').flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/connexion']);
    expect(error).toBeInstanceOf(ApiError);
  });

  it('plusieurs appels refusés ensemble : un seul renouvellement, puis chacun est rejoué', () => {
    const refresh = vi.fn(() => of(session('neuf', 'r2')));
    const { auth, http, ctl } = setup({ login: () => of(session('vieux', 'r1')), refresh });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();

    http.get('/a').subscribe();
    http.get('/b').subscribe();
    for (const path of ['a', 'b']) {
      ctl.expectOne(`http://api/${path}`).flush({}, { status: 401, statusText: 'Unauthorized' });
    }

    expect(refresh).toHaveBeenCalledTimes(1);
    for (const path of ['a', 'b']) {
      const retry = ctl.expectOne(`http://api/${path}`);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer neuf');
      retry.flush({});
    }
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('un 403 n’est pas une expiration : l’utilisateur reste connecté et voit l’erreur', () => {
    const { auth, http, ctl } = setup({ login: () => of(session('t', 'r1')) });
    auth.login({ email: 'a', password: 'b' }, false).subscribe();

    let error: unknown;
    http.get('/comptes').subscribe({ error: (e: unknown) => (error = e) });
    ctl.expectOne('http://api/comptes').flush({}, { status: 403, statusText: 'Forbidden' });

    expect(auth.isAuthenticated()).toBe(true);
    expect(error).toBeInstanceOf(ApiError);
  });
});
