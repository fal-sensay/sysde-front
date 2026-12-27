import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, of, throwError, type Observable } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { APP_CONFIG } from '@core/config/app-config';
import { ApiError } from '@core/http/api-error';

import { DEMO_USERS } from '../../settings/data/settings.demo';
import type { User } from '../../settings/data/settings.models';
import {
  DEMO_CRITERIA,
  demoActivities,
  demoDetail,
  demoPhoto,
  demoPhotos,
  demoReport,
  demoReportPdf,
  demoSummary,
  demoTechnician,
} from './realisation.demo';
import type {
  AccountTracking,
  Criterion,
  Photo,
  RealisationDetail,
  TechnicianTracking,
  VisitReport,
} from './realisation.models';

/** Suivi des réalisations remontées du mobile (consultation seule). */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG).useDemoData ? inject(DemoRealisationApi) : inject(HttpRealisationApi),
})
export abstract class RealisationApi {
  /** Activités d'une année : les siennes, ou celles d'un collaborateur (`accountId`) pour le CS et la secrétaire. */
  abstract tracking(year: number, accountId?: string): Observable<AccountTracking>;
  /** Un technicien par ligne (chef secteur et secrétaire). */
  abstract team(year: number): Observable<readonly TechnicianTracking[]>;
  abstract detail(realisationId: string): Observable<RealisationDetail>;
  abstract photos(realisationId: string): Observable<readonly Photo[]>;
  /** Le fichier d'une photo : il passe par `HttpClient`, qui seul ajoute le jeton. */
  abstract photo(realisationId: string, photoId: string): Observable<Blob>;
  abstract criteria(): Observable<readonly Criterion[]>;
  /** La dernière version du rapport de visite. */
  abstract report(realisationId: string): Observable<VisitReport>;
  abstract reportPdf(realisationId: string, version: number): Observable<Blob>;
}

@Injectable({ providedIn: 'root' })
export class HttpRealisationApi extends RealisationApi {
  private readonly http = inject(HttpClient);

  tracking(year: number, accountId?: string): Observable<AccountTracking> {
    return this.http.get<AccountTracking>('/realisations/suivi', {
      params: { annee: year, ...(accountId ? { accountId } : {}) },
    });
  }

  team(year: number): Observable<readonly TechnicianTracking[]> {
    return this.http.get<readonly TechnicianTracking[]>('/realisations/suivi/equipe', {
      params: { annee: year },
    });
  }

  detail(realisationId: string): Observable<RealisationDetail> {
    return this.http.get<RealisationDetail>(`/realisations/${realisationId}`);
  }

  photos(realisationId: string): Observable<readonly Photo[]> {
    return this.http.get<readonly Photo[]>(`/realisations/${realisationId}/photos`);
  }

  photo(realisationId: string, photoId: string): Observable<Blob> {
    return this.http.get(`/realisations/${realisationId}/photos/${photoId}`, {
      responseType: 'blob',
    });
  }

  criteria(): Observable<readonly Criterion[]> {
    return this.http.get<readonly Criterion[]>('/plannings/criteres-evaluation');
  }

  report(realisationId: string): Observable<VisitReport> {
    return this.http.get<VisitReport>(`/realisations/${realisationId}/rapport`);
  }

  reportPdf(realisationId: string, version: number): Observable<Blob> {
    return this.http.get(`/realisations/${realisationId}/rapport/${version}/pdf`, {
      responseType: 'blob',
    });
  }
}

const LATENCY_MS = 200;
const FIELD_POSTES: ReadonlySet<string> = new Set(['CF', 'CO', 'FS', 'MO', 'ES']);

@Injectable({ providedIn: 'root' })
export class DemoRealisationApi extends RealisationApi {
  private readonly currentUser = inject(CurrentUser);

  private me(): User | undefined {
    const email = this.currentUser.user().email.toLowerCase();
    return DEMO_USERS.find((u) => u.email === email);
  }

  /** Les mêmes équipes que le back : le CS sans la secrétaire, elle avec le chef secteur, le CF les CF et FS de son lot. */
  private members(me: User): readonly User[] {
    if (me.poste === 'CF') {
      return DEMO_USERS.filter(
        (u) =>
          u.id !== me.id &&
          u.active &&
          u.operatorId === me.operatorId &&
          u.sectorId === me.sectorId &&
          (u.poste === 'CF' || u.poste === 'FS') &&
          (me.lot === undefined || u.lot === me.lot),
      );
    }
    if (me.poste === 'CO') {
      return DEMO_USERS.filter(
        (u) =>
          u.id !== me.id &&
          u.active &&
          u.operatorId === me.operatorId &&
          u.sectorId === me.sectorId &&
          (u.poste === 'CO' || u.poste === 'MO') &&
          (me.section === undefined || u.section === me.section),
      );
    }
    if (me.poste !== 'CS' && me.poste !== 'SE') {
      return [];
    }
    return DEMO_USERS.filter(
      (u) =>
        u.id !== me.id &&
        u.active &&
        u.operatorId === me.operatorId &&
        u.sectorId === me.sectorId &&
        (FIELD_POSTES.has(u.poste) || (me.poste === 'SE' && u.poste === 'CS')),
    );
  }

  tracking(year: number, accountId?: string): Observable<AccountTracking> {
    const me = this.me();
    const target =
      me && (!accountId || accountId === me.id)
        ? me
        : me && this.members(me).find((u) => u.id === accountId);
    if (!target) {
      return throwError(() => new ApiError(404, 'Collaborateur introuvable.'));
    }
    return of({
      account: demoTechnician(target),
      year,
      activities: demoActivities(target, year),
    }).pipe(delay(LATENCY_MS));
  }

  team(year: number): Observable<readonly TechnicianTracking[]> {
    const me = this.me();
    if (!me || (me.poste !== 'CS' && me.poste !== 'SE' && me.poste !== 'CF' && me.poste !== 'CO')) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const team = [
      ...(me.poste === 'CS' || me.poste === 'CF' || me.poste === 'CO' ? [me] : []),
      ...this.members(me),
    ];
    return of(
      team.map((u) => ({
        ...demoTechnician(u),
        ...demoSummary(u, year),
        self: u.id === me.id,
        lots: u.lot === undefined ? [] : [u.lot],
      })),
    ).pipe(delay(LATENCY_MS));
  }

  detail(realisationId: string): Observable<RealisationDetail> {
    return of(demoDetail(realisationId)).pipe(delay(LATENCY_MS));
  }

  photos(realisationId: string): Observable<readonly Photo[]> {
    return of(demoPhotos(realisationId)).pipe(delay(LATENCY_MS));
  }

  photo(_realisationId: string, photoId: string): Observable<Blob> {
    return of(demoPhoto(photoId)).pipe(delay(LATENCY_MS));
  }

  criteria(): Observable<readonly Criterion[]> {
    return of(DEMO_CRITERIA);
  }

  report(realisationId: string): Observable<VisitReport> {
    return of(demoReport(realisationId)).pipe(delay(LATENCY_MS));
  }

  reportPdf(_realisationId: string, _version: number): Observable<Blob> {
    return of(demoReportPdf()).pipe(delay(LATENCY_MS));
  }
}
