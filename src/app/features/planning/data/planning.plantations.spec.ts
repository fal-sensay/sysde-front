import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PlantationChoices } from './planning.plantations';

describe('PlantationChoices', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      choices: TestBed.inject(PlantationChoices),
      http: TestBed.inject(HttpTestingController),
    };
  }

  it('propose les plantations du lot, sans les détruites', () => {
    const { choices, http } = setup();
    let result: unknown;
    choices.forLot(2).subscribe((r) => (result = r));
    const req = http.expectOne((r) => r.url === '/plantations');
    expect(req.request.params.get('lot')).toBe('2');
    req.flush([
      { id: 'a', code: 'PL-1', name: 'Plantation un', planterName: 'Kouassi', stage: 'SAIGNEE' },
      { id: 'b', code: 'PL-2', planterName: 'Adjoua', stage: 'DETRUITE' },
      { id: 'c', code: 'PL-3', stage: 'JEUNE' },
    ]);
    expect(result).toEqual([
      { id: 'a', name: 'Plantation un', label: 'PL-1 · Kouassi' },
      { id: 'c', name: 'PL-3', label: 'PL-3' },
    ]);
  });

  it('renvoie une liste vide si le serveur ne répond pas', () => {
    const { choices, http } = setup();
    let result: unknown = 'non reçu';
    choices.forLot(2).subscribe((r) => (result = r));
    http
      .expectOne((r) => r.url === '/plantations')
      .flush(null, { status: 500, statusText: 'Erreur' });
    expect(result).toEqual([]);
  });
});
