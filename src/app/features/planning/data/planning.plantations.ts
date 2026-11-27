import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { catchError, map, of } from 'rxjs';

/** Une plantation proposée pour une visite. */
export interface PlantationChoice {
  readonly id: string;
  readonly name: string;
  /** « code · planteur », affiché dans la liste. */
  readonly label: string;
}

interface PlantationRow {
  readonly id: string;
  readonly code: string;
  readonly name?: string | null;
  readonly planterName?: string | null;
  readonly stage: string;
}

/**
 * Plantations qu'une visite peut citer (back réel) : celles du lot choisi, sans les plantations détruites
 * (le serveur refuse de toute façon une visite sur une plantation détruite).
 */
@Injectable({ providedIn: 'root' })
export class PlantationChoices {
  private readonly http = inject(HttpClient);

  /** Les numéros de lot sont uniques de 1 à 55 sur tout le territoire. */
  forLot(lotNumber: number): Observable<readonly PlantationChoice[]> {
    return this.http
      .get<readonly PlantationRow[]>('/plantations', {
        params: new HttpParams().set('lot', lotNumber),
      })
      .pipe(
        map((rows) =>
          rows
            .filter((r) => r.stage !== 'DETRUITE')
            .map((r) => ({
              id: r.id,
              name: r.name?.trim() || r.code,
              label: r.planterName ? `${r.code} · ${r.planterName}` : r.code,
            })),
        ),
        catchError(() => of([])),
      );
  }
}
