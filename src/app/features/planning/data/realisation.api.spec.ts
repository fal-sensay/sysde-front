import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { HttpRealisationApi } from './realisation.api';

describe('HttpRealisationApi', () => {
  const setup = () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpRealisationApi],
    });
    return {
      api: TestBed.inject(HttpRealisationApi),
      http: TestBed.inject(HttpTestingController),
    };
  };

  it('demande les siennes sans compte, celles d’un collaborateur avec', () => {
    const { api, http } = setup();
    api.tracking(2026).subscribe();
    api.tracking(2026, 'c1').subscribe();
    api.team(2026).subscribe();
    const urls = http.match(() => true).map((r) => r.request.urlWithParams);
    expect(urls).toEqual([
      '/realisations/suivi?annee=2026',
      '/realisations/suivi?annee=2026&accountId=c1',
      '/realisations/suivi/equipe?annee=2026',
    ]);
  });

  it('demande le dernier rapport puis le fichier de sa version', () => {
    const { api, http } = setup();
    api.report('r1').subscribe();
    api.reportPdf('r1', 2).subscribe();
    const requests = http.match(() => true);
    expect(requests.map((r) => r.request.url)).toEqual([
      '/realisations/r1/rapport',
      '/realisations/r1/rapport/2/pdf',
    ]);
    expect(requests[1].request.responseType).toBe('blob');
  });
});
