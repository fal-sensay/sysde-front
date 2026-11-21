import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuthApi } from '@core/auth/auth.api';
import type { Session } from '@core/auth/auth.models';
import { AuthService } from '@core/auth/auth.service';

import { PasswordNoticeComponent } from './password-notice.component';

function session(mustChangePassword: boolean): Session {
  return {
    token: 't',
    ...(mustChangePassword ? { mustChangePassword: true } : {}),
    user: {
      firstName: 'A',
      lastName: 'B',
      email: '',
      role: 'Chef secteur',
      administrator: false,
      operator: { acronym: 'SAPH', name: 'SAPH' },
    },
  };
}

function setup(mustChange: boolean) {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthApi,
        useValue: { login: () => of(session(mustChange)), changePassword: () => of(undefined) },
      },
    ],
  });
  const auth = TestBed.inject(AuthService);
  auth.login({ email: 'a', password: 'b' }, false).subscribe();
  const fixture = TestBed.createComponent(PasswordNoticeComponent);
  fixture.detectChanges();
  return { auth, fixture, el: fixture.nativeElement as HTMLElement };
}

describe('PasswordNoticeComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('avertit tant que le mot de passe est celui par défaut, avec un lien vers « Mon compte »', () => {
    const { el } = setup(true);
    expect(el.textContent).toContain('Mot de passe à changer');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/compte');
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.hidden).toBe(false);
  });

  it('n’affiche rien quand le mot de passe est déjà personnel', () => {
    const { el } = setup(false);
    expect(el.querySelector('a')).toBeNull();
    expect(el.hidden).toBe(true);
  });

  it('disparaît dès que le mot de passe est changé', () => {
    const { auth, fixture, el } = setup(true);
    auth.changePassword('sysde', 'Nouveau2026!').subscribe();
    fixture.detectChanges();
    expect(el.querySelector('a')).toBeNull();
    expect(el.hidden).toBe(true);
  });
});
