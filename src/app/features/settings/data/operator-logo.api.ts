import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, map, of, throwError, type Observable } from 'rxjs';

import { APP_CONFIG } from '@core/config/app-config';
import { ApiError } from '@core/http/api-error';

import { toOperator, type OperatorDto } from './settings.mapper';
import type { Operator } from './settings.models';

/** Logo d'un opérateur ou d'un organisme, repris en tête des rapports. */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG).useDemoData ? inject(DemoOperatorLogoApi) : inject(HttpOperatorLogoApi),
})
export abstract class OperatorLogoApi {
  /** Le fichier : il passe par `HttpClient`, qui seul ajoute le jeton. */
  abstract get(operatorId: string): Observable<Blob>;
  abstract upload(operator: Operator, file: Blob): Observable<Operator>;
  abstract remove(operator: Operator): Observable<Operator>;
}

@Injectable({ providedIn: 'root' })
export class HttpOperatorLogoApi extends OperatorLogoApi {
  private readonly http = inject(HttpClient);

  get(operatorId: string): Observable<Blob> {
    return this.http.get(`/operateurs/${operatorId}/logo`, { responseType: 'blob' });
  }

  upload(operator: Operator, file: Blob): Observable<Operator> {
    return this.http
      .put<OperatorDto>(`/operateurs/${operator.id}/logo`, file, {
        headers: { 'Content-Type': file.type },
      })
      .pipe(map(toOperator));
  }

  remove(operator: Operator): Observable<Operator> {
    return this.http.delete<OperatorDto>(`/operateurs/${operator.id}/logo`).pipe(map(toOperator));
  }
}

const LATENCY_MS = 200;

/** Démonstration : les logos restent en mémoire le temps de la visite. */
@Injectable({ providedIn: 'root' })
export class DemoOperatorLogoApi extends OperatorLogoApi {
  private readonly files = new Map<string, Blob>();
  private version = 0;

  get(operatorId: string): Observable<Blob> {
    const file = this.files.get(operatorId);
    return file ? of(file) : throwError(() => new ApiError(404, "Cet opérateur n'a pas de logo."));
  }

  upload(operator: Operator, file: Blob): Observable<Operator> {
    this.files.set(operator.id, file);
    return of({ ...operator, logoVersion: `demo-${++this.version}` }).pipe(delay(LATENCY_MS));
  }

  remove(operator: Operator): Observable<Operator> {
    this.files.delete(operator.id);
    return of({ ...operator, logoVersion: undefined }).pipe(delay(LATENCY_MS));
  }
}
