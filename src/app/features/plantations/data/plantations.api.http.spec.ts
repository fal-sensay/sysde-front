import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { HttpPlantationsApi } from './plantations.api';
import type { PlantationDetailDto, PlantationDto } from './plantations.models';

const DTO: PlantationDto = {
  id: 'p1',
  code: 'PL-001',
  planterName: 'Kouassi',
  operator: 'SAPH',
  sectorCode: '01',
  sectorName: 'Dabou',
  lot: 1,
  section: '',
  hectares: 12,
  stage: 'SAIGNEE',
  geolocated: true,
};

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), HttpPlantationsApi],
  });
  return { api: TestBed.inject(HttpPlantationsApi), http: TestBed.inject(HttpTestingController) };
}

describe('HttpPlantationsApi', () => {
  it('liste et convertit les plantations', () => {
    const { api, http } = setup();
    let rows: unknown;
    api.list().subscribe((r) => (rows = r));
    const req = http.expectOne('/plantations');
    expect(req.request.method).toBe('GET');
    req.flush([DTO, { ...DTO, id: 'p2', stage: 'DETRUITE', destroyedYear: 2025 }]);
    expect(rows).toMatchObject([
      { id: 'p1' },
      { id: 'p2', stage: 'DETRUITE', destroyedYear: 2025 },
    ]);
  });

  it('lit le détail avec la version, le contact et la pièce masquée', () => {
    const { api, http } = setup();
    let detail: unknown;
    api.detail('p1').subscribe((d) => (detail = d));
    const body: PlantationDetailDto = {
      ...DTO,
      version: 4,
      planterContact: '0700000000',
      idCardType: 'CNI',
      idCardNumberMasked: '••••5678',
    };
    http.expectOne('/plantations/p1').flush(body);
    expect(detail).toMatchObject({
      version: 4,
      contact: '0700000000',
      idCardType: 'CNI',
      idCardNumberMasked: '••••5678',
    });
  });

  it('crée, modifie et supprime', () => {
    const { api, http } = setup();
    const input = { name: 'Nouvelle', lotId: 'lot1', plantedYear: 2012 };
    api.create(input).subscribe();
    const post = http.expectOne('/plantations');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(input);
    post.flush({ ...DTO, version: 0 });

    api.update('p1', { ...input, expectedVersion: 0 }).subscribe();
    const put = http.expectOne('/plantations/p1');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toMatchObject({ expectedVersion: 0 });
    put.flush({ ...DTO, version: 1 });

    api.remove('p1').subscribe();
    const del = http.expectOne('/plantations/p1');
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
  });

  it('envoie le fichier d’import avec le mode simulation', () => {
    const { api, http } = setup();
    let report: unknown;
    const file = new File(['nom_plantation;ref_lot\nA;1\n'], 'plantations.csv', {
      type: 'text/csv',
    });
    api.importFile(file, true).subscribe((r) => (report = r));
    const req = http.expectOne((r) => r.url === '/plantations/import');
    expect(req.request.method).toBe('POST');
    expect(req.request.params.get('simulation')).toBe('true');
    expect(req.request.body).toBeInstanceOf(FormData);
    expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
    req.flush({
      simulation: true,
      total: 1,
      created: 1,
      updated: 0,
      rejected: 0,
      rejections: [],
      warnings: [],
    });
    expect(report).toMatchObject({ simulation: true, created: 1 });
  });

  it('affecte une plantation à une section', () => {
    const { api, http } = setup();
    api.assign('p1', 's1').subscribe();
    const req = http.expectOne('/plantations/p1/section');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ sectionId: 's1' });
    req.flush(DTO);
  });
});
