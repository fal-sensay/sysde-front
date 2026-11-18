import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';

import { MapApi } from '../data/map.api';
import { MapStore } from './map.store';

describe('MapStore', () => {
  it('affiche le message du back quand les plantations ne se chargent pas', () => {
    const shown: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        MapStore,
        { provide: ToastService, useValue: { show: (m: string) => shown.push(m) } },
        {
          provide: MapApi,
          useValue: {
            catalog: () => throwError(() => new ApiError(503, 'Source indisponible.')),
            plantations: () => throwError(() => new ApiError(403, 'Accès refusé.')),
            contour: () => of(null),
          },
        },
      ],
    });
    const store = TestBed.inject(MapStore);
    store.loadCatalog();
    store.apply({ operatorId: 'o1' });
    expect(shown).toEqual(['Source indisponible.', 'Accès refusé.']);
    expect(store.plantations()).toEqual([]);
    expect(store.loading()).toBe(false);
  });

  it('garde le contour avec les plantations, et le retire à la réinitialisation', () => {
    const contour = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPolygon', coordinates: [] },
    };
    TestBed.configureTestingModule({
      providers: [
        MapStore,
        { provide: ToastService, useValue: { show: () => undefined } },
        {
          provide: MapApi,
          useValue: {
            catalog: () => of([]),
            plantations: () => of([]),
            contour: () => of(contour),
          },
        },
      ],
    });
    const store = TestBed.inject(MapStore);
    store.apply({ operatorId: 'o1', sectorId: 's1' });
    expect(store.contour()).toEqual(contour);
    store.reset();
    expect(store.contour()).toBeNull();
  });
});
