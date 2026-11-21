import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, map, of, type Observable } from 'rxjs';

import { APP_CONFIG } from '@core/config/app-config';
import { uniqueId } from '@shared/util/ids';

import { DEMO_PARTICIPANTS } from './participants.demo';
import { toInvitee, type InviteeDto } from './planning.mapper';
import type { Invitee } from './planning.models';
import { normalizeText } from './planning.rules';

/** Personne à créer : seuls le nom et les prénoms sont obligatoires. */
export interface NewParticipant {
  readonly lastName: string;
  readonly firstName: string;
  readonly phone?: string;
  readonly village?: string;
}

/** Nombre maximal de résultats d'une recherche : on affine par la saisie plutôt que de défiler. */
export const SEARCH_LIMIT = 20;

/**
 * Participants de l'opérateur (saigneurs, planteurs…), pour choisir les invités d'une activité planifiée. Le back
 * limite déjà la liste à l'opérateur de l'utilisateur connecté.
 */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG).useDemoData ? inject(DemoParticipantsApi) : inject(HttpParticipantsApi),
})
export abstract class ParticipantsApi {
  /** Participants dont le nom ou le village contient le texte (triés par nom), au plus `SEARCH_LIMIT`. */
  abstract search(query: string): Observable<readonly Invitee[]>;
  abstract create(person: NewParticipant): Observable<Invitee>;
}

/** Réponse paginée du back (`common.Page`). */
interface PageDto<T> {
  readonly content: readonly T[];
}

@Injectable({ providedIn: 'root' })
export class HttpParticipantsApi extends ParticipantsApi {
  private readonly http = inject(HttpClient);

  search(query: string): Observable<readonly Invitee[]> {
    const q = query.trim();
    return this.http
      .get<PageDto<InviteeDto>>('/participants', {
        params: { ...(q ? { q } : {}), size: SEARCH_LIMIT, page: 0 },
      })
      .pipe(map((page) => page.content.map(toInvitee)));
  }

  create(person: NewParticipant): Observable<Invitee> {
    return this.http
      .post<InviteeDto>('/participants', {
        lastName: person.lastName.trim(),
        firstName: person.firstName.trim(),
        ...(person.phone?.trim() ? { phone: person.phone.trim() } : {}),
        ...(person.village?.trim() ? { village: person.village.trim() } : {}),
      })
      .pipe(map(toInvitee));
  }
}

const LATENCY_MS = 200;

@Injectable({ providedIn: 'root' })
export class DemoParticipantsApi extends ParticipantsApi {
  private readonly people: Invitee[] = [...DEMO_PARTICIPANTS];

  search(query: string): Observable<readonly Invitee[]> {
    const needle = normalizeText(query);
    const found = this.people
      .filter(
        (p) =>
          needle === '' ||
          normalizeText(`${p.lastName} ${p.firstName}`).includes(needle) ||
          normalizeText(p.village ?? '').includes(needle),
      )
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, 'fr') ||
          a.firstName.localeCompare(b.firstName, 'fr'),
      )
      .slice(0, SEARCH_LIMIT);
    return of(found).pipe(delay(LATENCY_MS));
  }

  create(person: NewParticipant): Observable<Invitee> {
    const created: Invitee = {
      id: uniqueId('dp'),
      lastName: person.lastName.trim().toUpperCase(),
      firstName: person.firstName.trim(),
      ...(person.phone?.trim() ? { phone: person.phone.trim() } : {}),
      ...(person.village?.trim() ? { village: person.village.trim() } : {}),
    };
    this.people.push(created);
    return of(created).pipe(delay(LATENCY_MS));
  }
}
