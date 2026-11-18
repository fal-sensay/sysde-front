import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { AccountDto } from './settings.mapper';
import type { UserInput } from './settings.models';
import { TemporaryPasswordHold } from './temporary-password.hold';
import { HttpUsers } from './users.http';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const hold = TestBed.inject(TemporaryPasswordHold);
  const http = TestBed.inject(HttpTestingController);
  return { users: new HttpUsers(TestBed.inject(HttpClient), hold), hold, http };
}

const account = (over: Partial<AccountDto> = {}): AccountDto => ({
  id: 'a1',
  matricule: 'SAPH-00348',
  number: '00348',
  profile: 'MO',
  operatorId: 'op1',
  lastName: 'Koné',
  firstName: 'Awa',
  status: 'ACTIF',
  ...over,
});

const INPUT: UserInput = {
  lastName: 'Koné',
  firstName: 'Awa',
  email: 'awa@saph.ci',
  phone: '',
  operatorId: 'op1',
  poste: 'MO',
  matricule: 'SAPH-00348',
  sectorId: 's1',
  lot: 4,
  section: 'Nord',
  active: true,
};

describe('HttpUsers', () => {
  it('crée un compte, ses affectations, et garde le mot de passe temporaire à part', () => {
    const { users, hold, http } = setup();
    let created: unknown;
    users.create(INPUT).subscribe((u) => (created = u));

    http.expectOne('/lots').flush([{ id: 'l4', sectorId: 's1', number: 4 }]);
    http.expectOne('/sections').flush([{ id: 'sc1', lotId: 'l4', name: 'nord' }]);
    const post = http.expectOne('/comptes');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toMatchObject({
      profile: 'MO',
      operatorId: 'op1',
      number: '00348',
      email: 'awa@saph.ci',
    });
    expect(post.request.body).not.toHaveProperty('phone');
    post.flush({ account: account(), temporaryPassword: 'Tmp-Passe-1' });
    const place = http.expectOne('/comptes/a1/affectations');
    expect(place.request.body).toEqual({ sectorId: 's1', lotId: 'l4', sectionId: 'sc1' });
    place.flush({});
    http
      .expectOne('/comptes/a1')
      .flush(account({ sectorId: 's1', lotNumber: 4, sections: 'Nord' }));

    expect(created).toMatchObject({ id: 'a1', poste: 'MO', matricule: 'SAPH-00348', lot: 4 });
    expect(created).not.toHaveProperty('temporaryPassword');
    expect(hold.take('a1')).toBe('Tmp-Passe-1');
    expect(hold.take('a1')).toBeNull(); // lu une fois, oublié
    http.verify();
  });

  it('refuse une section inconnue sans créer de compte à moitié', () => {
    const { users, http } = setup();
    let message = '';
    users.create(INPUT).subscribe({ error: (e: Error) => (message = e.message) });
    http.expectOne('/lots').flush([{ id: 'l4', sectorId: 's1', number: 4 }]);
    http.expectOne('/sections').flush([]);
    expect(message).toContain('« Nord »');
    http.expectNone('/comptes');
    http.verify();
  });

  it('ne touche ni au profil, ni au territoire, ni à l’activation quand rien ne change', () => {
    const { users, http } = setup();
    users.update('a1', { ...INPUT }).subscribe();
    const current = account({ sectorId: 's1', lotNumber: 4, sections: 'Nord' });
    http.expectOne((r) => r.method === 'GET' && r.url === '/comptes/a1').flush(current);
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === '/comptes/a1');
    expect(put.request.body).toEqual({ lastName: 'Koné', firstName: 'Awa', email: 'awa@saph.ci' });
    put.flush({});
    http.expectOne((r) => r.method === 'GET' && r.url === '/comptes/a1').flush(current); // relecture
    http.verify();
  });

  it('change le profil, clôt l’ancien territoire, ouvre le nouveau et désactive', () => {
    const { users, http } = setup();
    users.update('a1', { ...INPUT, poste: 'CO', lot: 5, section: '', active: false }).subscribe();
    const current = account({ sectorId: 's1', lotNumber: 4, sections: 'Nord' });
    http.expectOne((r) => r.method === 'GET' && r.url === '/comptes/a1').flush(current);
    http.expectOne((r) => r.method === 'PUT' && r.url === '/comptes/a1').flush({});
    const profile = http.expectOne('/comptes/a1/profil');
    expect(profile.request.body).toMatchObject({ profile: 'CO' });
    profile.flush({});
    http.expectOne('/lots').flush([{ id: 'l5', sectorId: 's1', number: 5 }]);
    http.expectOne('/comptes/a1/affectations').flush([{ id: 'af1', state: 'ACTIVE' }]);
    http.expectOne('/comptes/a1/affectations/af1/cloture').flush({});
    const place = http.expectOne(
      (r) => r.method === 'POST' && r.url === '/comptes/a1/affectations',
    );
    expect(place.request.body).toEqual({ sectorId: 's1', lotId: 'l5' });
    place.flush({});
    http.expectOne('/comptes/a1/desactivation').flush({});
    http.expectOne((r) => r.method === 'GET' && r.url === '/comptes/a1').flush(current);
    http.verify();
  });

  it('réinitialise le mot de passe d’un compte et rend le mot de passe temporaire', () => {
    const { users, http } = setup();
    let password = '';
    users.resetPassword('a1').subscribe((p) => (password = p));
    const req = http.expectOne('/comptes/a1/reinitialisation');
    expect(req.request.method).toBe('POST');
    req.flush({ account: account(), temporaryPassword: 'Tmp-1234-abcd' });
    expect(password).toBe('Tmp-1234-abcd');
    http.verify();
  });
});
