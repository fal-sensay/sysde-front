import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@core/http/api-error';

import type { UsersResource } from '../data/settings.api';
import type { User, UserPage, UserQuery } from '../data/settings.models';
import { UsersListing } from './users-listing';

const user = (id: string): User => ({
  id,
  lastName: 'Traoré',
  firstName: 'Awa',
  email: '',
  phone: '',
  operatorId: 'op1',
  poste: 'CO',
  active: true,
});

function setup(search: UsersResource['search']) {
  const shown: string[] = [];
  const loaded: User[] = [];
  const listing = TestBed.runInInjectionContext(
    () =>
      new UsersListing(
        { search } as unknown as UsersResource,
        { show: (m: string) => shown.push(m) } as never,
        TestBed.inject(DestroyRef),
        (users) => loaded.push(...users),
      ),
  );
  return { listing, shown, loaded };
}

describe('UsersListing', () => {
  it('garde la page lue, le total et remet les comptes au store', () => {
    const { listing, loaded } = setup(() =>
      of<UserPage>({ items: [user('a'), user('b')], total: 42 }),
    );
    expect(listing.initialLoading()).toBe(true);
    listing.load({ page: 0, size: 10 });
    expect(listing.rows().map((u) => u.id)).toEqual(['a', 'b']);
    expect(listing.total()).toBe(42);
    expect(listing.initialLoading()).toBe(false);
    expect(loaded.length).toBe(2);
  });

  it('recharge la dernière demande', () => {
    const queries: UserQuery[] = [];
    const { listing } = setup((q) => {
      queries.push(q);
      return of<UserPage>({ items: [], total: 0 });
    });
    listing.reload();
    expect(queries.length).toBe(0);
    listing.load({ q: 'koua', page: 1, size: 25 });
    listing.reload();
    expect(queries.map((q) => q.q)).toEqual(['koua', 'koua']);
  });

  it('ignore la réponse d’une demande remplacée par une plus récente', () => {
    const first = new Subject<UserPage>();
    const { listing } = setup((q) =>
      q.page === 0 ? first : of<UserPage>({ items: [user('recent')], total: 1 }),
    );
    listing.load({ page: 0, size: 10 });
    listing.load({ page: 1, size: 10 });
    first.next({ items: [user('ancienne')], total: 99 });
    expect(listing.rows().map((u) => u.id)).toEqual(['recent']);
    expect(listing.total()).toBe(1);
  });

  it('affiche le message du back en cas d’erreur et garde la page précédente', () => {
    let fail = false;
    const { listing, shown } = setup(() =>
      fail
        ? throwError(() => new ApiError(403, 'Accès refusé.'))
        : of<UserPage>({ items: [user('a')], total: 1 }),
    );
    listing.load({ page: 0, size: 10 });
    fail = true;
    listing.load({ page: 1, size: 10 });
    expect(shown).toEqual(['Accès refusé.']);
    expect(listing.rows().map((u) => u.id)).toEqual(['a']);
  });
});
