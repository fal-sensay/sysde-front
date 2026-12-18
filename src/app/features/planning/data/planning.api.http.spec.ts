import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CurrentUser } from '@core/auth/current-user';

import { HttpPlanningApi } from './planning.api';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: CurrentUser,
        useValue: { user: () => ({ poste: 'MO', sector: { code: 'S1', name: 'Nord' } }) },
      },
    ],
  });
  return { api: TestBed.inject(HttpPlanningApi), http: TestBed.inject(HttpTestingController) };
}

const PLAN = {
  id: 'p1',
  account: { id: 'c1', profile: 'MO' },
  year: 2026,
  status: 'BROUILLON',
  lines: [],
};

describe('HttpPlanningApi', () => {
  it('cible le planning de l’utilisateur connecté sans userId', () => {
    const { api, http } = setup();
    api.mine(2026).subscribe();
    api.submit(2026).subscribe();
    expect(http.expectOne((r) => r.url === '/plannings/mon-planning').request.method).toBe('GET');
    expect(http.expectOne('/plannings/mon-planning/soumission?annee=2026').request.method).toBe(
      'POST',
    );
  });

  it('cible le planning d’un collaborateur quand la secrétaire passe un userId', () => {
    const { api, http } = setup();
    api.mine(2026, 'u7').subscribe();
    api.saveLines(2026, [], 'u7').subscribe();
    api.submit(2026, 'u7').subscribe();
    expect(http.expectOne('/plannings/collaborateurs/u7?annee=2026').request.method).toBe('GET');
    expect(http.expectOne('/plannings/collaborateurs/u7/lignes?annee=2026').request.method).toBe(
      'PUT',
    );
    expect(
      http.expectOne('/plannings/collaborateurs/u7/soumission?annee=2026').request.method,
    ).toBe('POST');
  });

  it('rouvre un planning validé par un appel POST sur le planning du titulaire ou du collaborateur', () => {
    const { api, http } = setup();
    api.reopen(2026).subscribe();
    api.reopen(2026, 'u7').subscribe();
    expect(http.expectOne('/plannings/mon-planning/reouverture?annee=2026').request.method).toBe(
      'POST',
    );
    expect(
      http.expectOne('/plannings/collaborateurs/u7/reouverture?annee=2026').request.method,
    ).toBe('POST');
  });

  it('enregistre les lignes avec lot, section et référence de plantation résolus', () => {
    const { api, http } = setup();
    let saved: unknown;
    api
      .saveLines(2026, [
        {
          date: '2026-03-02',
          endDate: '2026-03-02',
          activityId: 'a1:MO',
          place: 'Lot 3 · B',
          plantation: 'Plantation 9',
          plantationId: 'PL-9',
        },
      ])
      .subscribe((plan) => (saved = plan));
    http.expectOne('/secteurs').flush([
      { id: 'sec1', code: 'S1' },
      { id: 'sec2', code: 'S2' },
    ]);
    http.expectOne('/lots').flush([
      { id: 'lot3', sectorId: 'sec1', number: 3 },
      { id: 'autre', sectorId: 'sec2', number: 3 },
    ]);
    http.expectOne('/sections').flush([{ id: 'sb', lotId: 'lot3', name: 'B' }]);
    const put = http.expectOne('/plannings/mon-planning/lignes?annee=2026');
    expect(put.request.body).toEqual([
      {
        date: '2026-03-02',
        endDate: '2026-03-02',
        activityId: 'a1',
        lotId: 'lot3',
        sectionId: 'sb',
        plantationRef: 'PL-9',
      },
    ]);
    put.flush(PLAN);
    expect(saved).toMatchObject({ userId: 'c1', status: 'BROUILLON' });
  });

  it('envoie les identifiants des invités, et rien pour une ligne sans invité', () => {
    const { api, http } = setup();
    api
      .saveLines(2026, [
        {
          date: '2026-03-02',
          endDate: '2026-03-02',
          activityId: 'a1:MO',
          place: 'Lot 3',
          invitees: [
            { id: 'p1', lastName: 'KOUAME', firstName: 'Jean' },
            { id: 'p2', lastName: 'TRAORE', firstName: 'Issa' },
          ],
        },
        { date: '2026-03-09', endDate: '2026-03-09', activityId: 'a1:MO', place: 'Lot 3' },
      ])
      .subscribe();
    http.expectOne('/secteurs').flush([{ id: 'sec1', code: 'S1' }]);
    http.expectOne('/lots').flush([{ id: 'lot3', sectorId: 'sec1', number: 3 }]);
    http.expectOne('/sections').flush([]);
    const put = http.expectOne('/plannings/mon-planning/lignes?annee=2026');
    const body = put.request.body as readonly Record<string, unknown>[];
    expect(body[0]?.['inviteeIds']).toEqual(['p1', 'p2']);
    expect(body[1]).not.toHaveProperty('inviteeIds');
    put.flush(PLAN);
  });

  it('refuse un lieu inconnu avant tout envoi, avec le numéro de ligne', () => {
    const { api, http } = setup();
    let message = '';
    api
      .saveLines(2026, [
        { date: '2026-03-02', endDate: '2026-03-02', activityId: 'a1:MO', place: 'Lot 9' },
      ])
      .subscribe({ error: (e: Error) => (message = e.message) });
    http.expectOne('/secteurs').flush([{ id: 'sec1', code: 'S1' }]);
    http.expectOne('/lots').flush([{ id: 'lot3', sectorId: 'sec1', number: 3 }]);
    http.expectOne('/sections').flush([]);
    http.expectNone('/plannings/mon-planning/lignes?annee=2026');
    expect(message).toBe("Ligne 1 : le lot 9 n'existe pas dans votre secteur.");
  });

  it('rejette avec le motif sous la clé reason et retire le poste de l’activité', () => {
    const { api, http } = setup();
    api.decide('p1', { approve: false, reason: 'Dates' }).subscribe();
    api.decideActivity('p1', 'a1:MO', { approve: true }).subscribe();
    expect(http.expectOne('/plannings/p1/rejet').request.body).toEqual({ reason: 'Dates' });
    expect(http.expectOne('/plannings/p1/activites/a1/validation').request.method).toBe('POST');
  });

  it('fait contrôler le brouillon par le serveur et rend un résultat par activité du front', () => {
    const { api, http } = setup();
    let checks: ReadonlyMap<string, unknown> | null = null;
    api.checkDraft(2026, []).subscribe((c) => (checks = c));
    const req = http.expectOne('/plannings/mon-planning/controle?annee=2026');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual([]);
    req.flush([
      { activityId: 'a1', label: 'Visite', ok: false, expected: 36, actual: 1, issues: ['x'] },
      { activityId: 'a2', label: 'Groupe', ok: true, actual: 4, issues: [] },
    ]);
    expect(checks!.get('a1:MO')).toEqual({
      ok: false,
      expected: 36,
      actual: 1,
      issues: ['x'],
      warnings: [],
    });
    expect(checks!.get('a2:MO')).toEqual({
      ok: true,
      expected: null,
      actual: 4,
      issues: [],
      warnings: [],
    });
    http.verify();
  });

  it('fait contrôler par le serveur le planning enregistré d’un collaborateur', () => {
    const { api, http } = setup();
    let checks: ReadonlyMap<string, unknown> | null = null;
    api
      .checkPlan({
        id: 'p1',
        userId: 'c1',
        year: 2026,
        status: 'SOUMIS',
        lines: [],
        owner: { lastName: 'A', firstName: 'B', poste: 'CO' },
      })
      .subscribe((c) => (checks = c));
    const req = http.expectOne('/plannings/p1/controle');
    expect(req.request.method).toBe('GET');
    req.flush([{ activityId: 'a1', label: 'Visite', ok: true, actual: 3, issues: [] }]);
    expect([...checks!.keys()]).toEqual(['a1:CO']);
    http.verify();
  });
});
