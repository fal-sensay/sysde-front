import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CurrentUser } from '@core/auth/current-user';

import { RealisationApi } from '../data/realisation.api';
import { PlanningStore } from '../state/planning.store';
import { RealisationStore } from '../state/realisation.store';
import { RealisationTab } from './realisation.tab';

const technician = { accountId: 'c1', profile: 'CF', lastName: 'Kra', firstName: 'Estelle' };

const api: Partial<RealisationApi> = {
  tracking: () =>
    of({
      account: technician,
      year: 2026,
      activities: [
        {
          lineId: 'l1',
          realisationId: 'r1',
          spontaneous: false,
          activityId: 'a1',
          activity: 'Contrôle de saignée',
          category: 'VISITE',
          plannedOn: '2026-03-04',
          plannedEnd: '2026-03-04',
          lotNumber: 3,
          state: 'REALISEE',
          doneOn: '2026-03-04',
          anomaly: 'SANS_GEO',
          hasPosition: false,
          photoCount: 2,
          presentCount: 0,
        },
      ],
    }),
  team: () =>
    of([
      {
        ...technician,
        self: false,
        planned: 12,
        done: 10,
        late: 2,
        toCheck: 1,
        spontaneous: 0,
        lots: [],
      },
    ]),
};

async function render(sectorHead: boolean): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      RealisationStore,
      { provide: RealisationApi, useValue: api },
      { provide: PlanningStore, useValue: { year: signal(2026) } },
      {
        provide: CurrentUser,
        useValue: { isSectorHead: signal(sectorHead), isSecretary: signal(false) },
      },
    ],
  });
  const fixture = TestBed.createComponent(RealisationTab);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('RealisationTab', () => {
  it('montre au technicien ses activités, avec anomalie et preuves', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-20T12:00:00Z'));
    const text = await render(false);
    vi.useRealTimers();
    expect(text).toContain('Mes réalisations 2026');
    expect(text).toContain('Réalisées 1 sur 1');
    expect(text).toContain('Contrôle de saignée');
    expect(text).toContain('Sans position GPS');
    expect(text).toContain('2 photos');
    expect(text).toContain('Mars');
    expect(text).toContain('Voir');
  });

  it('ouvre le chef secteur sur le tableau de bord d’un technicien', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-20T12:00:00Z'));
    const text = await render(true);
    vi.useRealTimers();
    expect(text).toContain('Kra Estelle');
    expect(text).toContain('Contrôleur de saignée');
    expect(text).toContain('Avancement du planning 2026');
    expect(text).toContain('100 %');
    expect(text).toContain('Tâches du jour');
    expect(text).toContain('Activités par catégorie');
    expect(text).toContain('Tâches terminées');
    expect(text).toContain('Rechercher un collaborateur ou un plan');
    expect(text).toContain('Visite');
    expect(text).toContain('1 / 1');
    expect(text).not.toContain('Mes réalisations');
  });
});
