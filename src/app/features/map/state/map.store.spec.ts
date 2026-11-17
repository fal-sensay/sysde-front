import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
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
});
