import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { catchError, delay, map, of, switchMap } from 'rxjs';

import { buildCatalog, buildPlantations } from './map.demo';
import type { MapContour, MapFilter, MapOperatorOption, MapPlantation } from './map.models';

/** Contrat d'accès aux données de la carte ; deux implémentations interchangeables. */
export abstract class MapApi {
  abstract catalog(): Observable<readonly MapOperatorOption[]>;
  abstract plantations(filter: MapFilter): Observable<readonly MapPlantation[]>;
  /** Contour du lot choisi, sinon du secteur ; `null` s'il n'y en a pas (ou pas de secteur choisi). */
  abstract contour(filter: MapFilter): Observable<MapContour | null>;
}

@Injectable()
export class HttpMapApi extends MapApi {
  private readonly http = inject(HttpClient);

  catalog(): Observable<readonly MapOperatorOption[]> {
    return this.http.get<readonly MapOperatorOption[]>('/carte/catalogue');
  }

  plantations(filter: MapFilter): Observable<readonly MapPlantation[]> {
    let params = new HttpParams().set('operatorId', filter.operatorId);
    if (filter.sectorId) {
      params = params.set('sectorId', filter.sectorId);
    }
    if (filter.lot !== undefined) {
      params = params.set('lot', filter.lot);
    }
    if (filter.section) {
      params = params.set('section', filter.section);
    }
    return this.http.get<readonly MapPlantation[]>('/carte/plantations', { params });
  }

  contour(filter: MapFilter): Observable<MapContour | null> {
    const sectorId = filter.sectorId;
    if (!sectorId) {
      return of(null);
    }
    const lot = filter.lot;
    const url$ =
      lot === undefined
        ? of(`/secteurs/${sectorId}/contour`)
        : this.http.get<readonly { id: string; sectorId: string; number: number }[]>('/lots').pipe(
            map((lots) => lots.find((l) => l.sectorId === sectorId && l.number === lot)),
            map((found) => (found ? `/lots/${found.id}/contour` : null)),
          );
    // Le contour est un plus : sans contour importé (404) ou en cas d'erreur, on affiche les plantations seules.
    return url$.pipe(
      switchMap((url) => (url ? this.http.get<MapContour>(url) : of(null))),
      catchError(() => of(null)),
    );
  }
}

@Injectable()
export class DemoMapApi extends MapApi {
  contour(): Observable<MapContour | null> {
    return of(null);
  }

  catalog(): Observable<readonly MapOperatorOption[]> {
    return of(buildCatalog()).pipe(delay(200));
  }

  plantations(filter: MapFilter): Observable<readonly MapPlantation[]> {
    return of(buildPlantations()).pipe(
      delay(250),
      map((all) =>
        all.filter(
          (p) =>
            p.operatorId === filter.operatorId &&
            (!filter.sectorId || p.sectorId === filter.sectorId) &&
            (filter.lot === undefined || p.lot === filter.lot) &&
            (!filter.section || p.section === filter.section),
        ),
      ),
    );
  }
}
