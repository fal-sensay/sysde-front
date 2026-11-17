import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpReportingApi, monthsUntil, toDeviceSync, toFieldActivities } from './reporting.api';
import { deltaOf, joinRows, totalsOf } from './synthesis';

describe('toFieldActivities', () => {
  it('ne garde que les activités prévues et convertit catégorie et anomalie', () => {
    const list = toFieldActivities([
      {
        spontaneous: false,
        accountId: 'c1',
        lineId: 'l1',
        category: 'VISITE',
        plannedOn: '2026-03-02',
        doneOn: '2026-03-03',
        anomaly: 'SANS_GEO',
      },
      { spontaneous: true, accountId: 'c1', category: 'VISITE', doneOn: '2026-03-04' },
      { spontaneous: false, accountId: 'c2', category: 'FORMATION', plannedOn: '2026-03-05' },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      userId: 'c1',
      category: 'visite',
      doneOn: '2026-03-03',
      anomaly: 'sans-geo',
    });
    expect(list[1]).toMatchObject({ category: 'formation' });
    expect(list[1]!.doneOn).toBeUndefined();
  });
});

describe('toDeviceSync', () => {
  const now = new Date('2026-11-16T12:00:00Z');
  it('signale les appareils sans synchro récente et ignore ceux qui n’en ont pas', () => {
    const sync = toDeviceSync(
      [
        { accountId: 'a', name: 'Ama', devices: 1, lastSyncAt: '2026-11-16T09:00:00Z' },
        { accountId: 'b', name: 'Bao', devices: 1, lastSyncAt: '2026-11-10T09:00:00Z' },
        { accountId: 'c', name: 'Cia', devices: 0 },
      ],
      now,
    );
    expect(sync.total).toBe(2);
    expect(sync.upToDate).toBe(1);
    expect(sync.stale).toEqual([{ name: 'Bao', days: 6 }]);
  });
});

describe('synthèse', () => {
  const rows = [
    { id: 's1', planned: 10, done: 9, late: 1, toCheck: 0 },
    { id: 's2', planned: 10, done: 5, late: 3, toCheck: 2 },
  ];
  it('rattache les chiffres à chaque entité, zéros si absents', () => {
    const joined = joinRows([{ id: 's1' }, { id: 's3' }], rows);
    expect(joined[0]).toMatchObject({ planned: 10, progress: 'a-jour' });
    expect(joined[1]).toMatchObject({ planned: 0, rate: 1 });
  });
  it('totalise et compare au mois précédent', () => {
    const total = totalsOf(rows);
    expect(total).toMatchObject({ planned: 20, done: 14, toCheck: 2 });
    const months = {
      '2026-02': [{ id: 's1', planned: 10, done: 5, late: 0, toCheck: 0 }],
      '2026-03': rows,
    };
    expect(deltaOf(months, '2026-03', new Set(['s1']), totalsOf([rows[0]!]))).toEqual({
      points: 40,
      previous: '2026-02',
    });
    expect(deltaOf(months, '2026-01', new Set(['s1']), total)).toBeNull();
  });
  it('liste les mois de janvier au mois en cours', () => {
    expect(monthsUntil('2026-03-15')).toEqual(['2026-01', '2026-02', '2026-03']);
  });
});

describe('HttpReportingApi', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-02-10T10:00:00Z'));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('lit une synthèse par mois pour le département', () => {
    const api = TestBed.inject(HttpReportingApi);
    const http = TestBed.inject(HttpTestingController);
    let out: unknown;
    api.department().subscribe((r) => (out = r));
    http
      .expectOne((r) => r.url === '/reporting/departement/secteurs')
      .flush([
        {
          id: 's1',
          code: 'S1',
          name: 'Nord',
          collaborators: 3,
          plans: { validated: 1, submitted: 0, draft: 0 },
        },
      ]);
    for (const m of ['2026-01', '2026-02']) {
      http
        .expectOne(
          (r) =>
            r.url === '/reporting/departement/synthese' &&
            r.params.get('du') === m &&
            r.params.get('au') === m,
        )
        .flush({
          today: '2026-02-10',
          rows: [{ id: 's1', planned: 4, done: 2, late: 1, toVerify: 1 }],
        });
    }
    expect(out).toMatchObject({
      today: '2026-02-10',
      sectors: [{ id: 's1', chiefName: '—' }],
      months: { '2026-02': [{ id: 's1', planned: 4, done: 2, late: 1, toCheck: 1 }] },
    });
  });
});
