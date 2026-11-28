import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { HttpOperatorLogoApi } from '../data/operator-logo.api';
import type { Operator } from '../data/settings.models';
import { logoError } from '../data/settings.rules';

const operator: Operator = {
  id: 'op1',
  acronym: 'SAPH',
  name: 'SAPH',
  type: 'TECHNIQUE',
  email: '',
  phone: '',
  active: true,
};

describe('logo d’un opérateur', () => {
  it('refuse un autre format ou un fichier trop lourd', () => {
    expect(logoError({ type: 'image/png', size: 2000 })).toBe('');
    expect(logoError({ type: 'image/svg+xml', size: 10 })).toBe(
      'Choisissez une image PNG ou JPEG.',
    );
    expect(logoError({ type: 'image/jpeg', size: 1024 * 1024 + 1 })).toBe('Le logo dépasse 1 Mo.');
  });

  it('envoie le fichier lui-même avec son type et lit la nouvelle version', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpOperatorLogoApi],
    });
    const api = TestBed.inject(HttpOperatorLogoApi);
    const file = new Blob(['x'], { type: 'image/png' });
    let saved: Operator | undefined;
    api.upload(operator, file).subscribe((o) => (saved = o));

    const request = TestBed.inject(HttpTestingController).expectOne('/operateurs/op1/logo');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toBe(file);
    expect(request.request.headers.get('Content-Type')).toBe('image/png');
    request.flush({ ...operator, logoVersion: 'abc' });
    expect(saved?.logoVersion).toBe('abc');
  });
});
