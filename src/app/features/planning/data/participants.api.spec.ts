import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { DemoParticipantsApi, HttpParticipantsApi, SEARCH_LIMIT } from './participants.api';

describe('DemoParticipantsApi', () => {
  it('cherche par nom ou village, sans tenir compte de la casse ni des accents', async () => {
    const api = new DemoParticipantsApi();
    const byName = await firstValueFrom(api.search('kouame'));
    expect(byName.map((p) => p.lastName)).toEqual(['KOUAME']);
    const byVillage = await firstValueFrom(api.search('YAOKRO'));
    expect(byVillage.length).toBeGreaterThan(1);
    expect(byVillage.every((p) => p.village === 'Yaokro')).toBe(true);
  });

  it('trie par nom et limite le nombre de résultats', async () => {
    const api = new DemoParticipantsApi();
    const all = await firstValueFrom(api.search(''));
    expect(all.length).toBeLessThanOrEqual(SEARCH_LIMIT);
    const names = all.map((p) => p.lastName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')));
  });

  it('crée un participant retrouvable ensuite', async () => {
    const api = new DemoParticipantsApi();
    const created = await firstValueFrom(
      api.create({ lastName: ' diomande ', firstName: 'Awa', village: 'Bonoua' }),
    );
    expect(created).toMatchObject({ lastName: 'DIOMANDE', firstName: 'Awa', village: 'Bonoua' });
    const found = await firstValueFrom(api.search('diomande'));
    expect(found.map((p) => p.id)).toEqual([created.id]);
  });
});

describe('HttpParticipantsApi', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      api: TestBed.inject(HttpParticipantsApi),
      http: TestBed.inject(HttpTestingController),
    };
  }

  it('cherche dans /participants et lit la page du back', () => {
    const { api, http } = setup();
    let found: unknown;
    api.search(' kou ').subscribe((list) => (found = list));
    const req = http.expectOne((r) => r.url === '/participants');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('q')).toBe('kou');
    expect(req.request.params.get('size')).toBe(String(SEARCH_LIMIT));
    req.flush({
      content: [{ id: 'p1', lastName: 'KOUAME', firstName: 'Jean', village: 'Siporex' }],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });
    expect(found).toEqual([
      { id: 'p1', lastName: 'KOUAME', firstName: 'Jean', village: 'Siporex' },
    ]);
  });

  it('n’envoie pas q pour une recherche vide', () => {
    const { api, http } = setup();
    api.search('  ').subscribe();
    const req = http.expectOne((r) => r.url === '/participants');
    expect(req.request.params.has('q')).toBe(false);
    req.flush({ content: [] });
  });

  it('crée un participant sans champs vides', () => {
    const { api, http } = setup();
    let created: unknown;
    api
      .create({ lastName: ' KONE ', firstName: ' Awa ', phone: ' ', village: 'Bonoua' })
      .subscribe((p) => (created = p));
    const req = http.expectOne('/participants');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ lastName: 'KONE', firstName: 'Awa', village: 'Bonoua' });
    req.flush({ id: 'p9', lastName: 'KONE', firstName: 'Awa', village: 'Bonoua' });
    expect(created).toEqual({ id: 'p9', lastName: 'KONE', firstName: 'Awa', village: 'Bonoua' });
  });
});
