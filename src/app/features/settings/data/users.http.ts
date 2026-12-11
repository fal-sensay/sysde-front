import { HttpParams, type HttpClient } from '@angular/common/http';
import type { Observable } from 'rxjs';
import {
  EMPTY,
  catchError,
  concatMap,
  expand,
  forkJoin,
  map,
  of,
  reduce,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { ApiError } from '@core/http/api-error';

import { toUsers, type AccountDto, type PageDto } from './settings.mapper';
import type { UsersResource } from './settings.api';
import type { TemporaryPasswordHold } from './temporary-password.hold';
import type { User, UserInput, UserPage, UserQuery } from './settings.models';

interface LotDto {
  readonly id: string;
  readonly sectorId: string;
  readonly number: number;
}

interface SectionDto {
  readonly id: string;
  readonly lotId: string;
  readonly name: string;
}

interface AssignmentDto {
  readonly id: string;
  readonly state: string;
}

interface AccountWithPasswordDto {
  readonly account: AccountDto;
  readonly temporaryPassword: string;
}

/** Un territoire à affecter : un secteur, un lot de ce secteur, ou une section de ce lot. */
interface Place {
  readonly sectorId: string;
  readonly lotId?: string;
  readonly sectionId?: string;
}

const REASON = 'Modification depuis l’écran Tâches';

/** Compare des noms de section sans tenir compte de la casse, des accents ni des espaces de bord. */
function normalize(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

/**
 * Numéro d'un matricule (« SAPH-CS-00348 » → « 00348 »), pour savoir si le numéro d'un compte change. Le matricule, lui, part
 * en entier au back, qui contrôle toute la nomenclature (acronyme de l'opérateur, profil, numéro).
 */
function numberOf(matricule: string | undefined): string | null {
  const match = /-(\d{5,7})$/.exec(matricule ?? '');
  return match?.[1] ?? null;
}

function sections(text: string | undefined): readonly string[] {
  return (text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * « Utilisateurs » du front = comptes du back (`/comptes`, paginés : on lit toutes les pages). Une création ou une modification
 * enchaîne plusieurs appels : le compte, son profil, son matricule, ses affectations, son activation.
 * <ul>
 *   <li>à la création, le back remet un **mot de passe temporaire, montré une fois** : il est confié à {@link TemporaryPasswordHold} ;</li>
 *   <li>le territoire (secteur, lot, section) est résolu **avant** de créer quoi que ce soit : une section inconnue n'a pas de compte à moitié créé ;</li>
 *   <li>changer de territoire clôt les affectations en cours et en ouvre de nouvelles (l'historique est conservé).</li>
 * </ul>
 */
export class HttpUsers implements UsersResource {
  private static readonly PAGE = 100;

  constructor(
    private readonly http: HttpClient,
    private readonly hold: TemporaryPasswordHold,
  ) {}

  /** Une page de comptes : le serveur filtre (`q`, profils, statut, organisme) et pagine. */
  search(query: UserQuery): Observable<UserPage> {
    let params = new HttpParams().set('page', query.page).set('size', query.size);
    if (query.q) {
      params = params.set('q', query.q);
    }
    if (query.postes && query.postes.length > 0) {
      params = params.set('profile', query.postes.join(','));
    }
    if (query.active !== undefined) {
      params = params.set('status', query.active ? 'ACTIF' : 'DESACTIVE');
    }
    if (query.operatorId) {
      params = params.set('operatorId', query.operatorId);
    }
    if (query.matricule) {
      params = params.set('matricule', query.matricule);
    }
    if (query.email) {
      params = params.set('email', query.email);
    }
    if (query.name) {
      params = params.set('name', query.name);
    }
    if (query.sectorId) {
      params = params.set('sectorId', query.sectorId);
    }
    if (query.lot !== undefined) {
      params = params.set('lot', query.lot);
    }
    if (query.section) {
      params = params.set('section', query.section);
    }
    return this.http
      .get<PageDto<AccountDto>>('/comptes', { params })
      .pipe(
        map((p) => ({ items: toUsers(p.content), total: p.totalElements ?? p.content.length })),
      );
  }

  /** Nouveau mot de passe temporaire (montré une seule fois) ; le back coupe toutes les sessions du compte. */
  resetPassword(id: string): Observable<string> {
    return this.http
      .post<AccountWithPasswordDto>(`/comptes/${id}/reinitialisation`, {})
      .pipe(map((reset) => reset.temporaryPassword));
  }

  list(): Observable<readonly User[]> {
    const page = (n: number) =>
      this.http.get<PageDto<AccountDto>>('/comptes', { params: { page: n, size: HttpUsers.PAGE } });
    return page(0).pipe(
      expand((p) => (p.page + 1 < p.totalPages ? page(p.page + 1) : EMPTY)),
      reduce<PageDto<AccountDto>, readonly AccountDto[]>((all, p) => [...all, ...p.content], []),
      map(toUsers),
    );
  }

  create(input: UserInput): Observable<User> {
    return this.places(input).pipe(
      switchMap((places) =>
        this.http
          .post<AccountWithPasswordDto>('/comptes', {
            lastName: input.lastName,
            firstName: input.firstName,
            ...(input.email ? { email: input.email } : {}),
            ...(input.phone ? { phone: input.phone } : {}),
            operatorId: input.operatorId,
            profile: input.poste,
            ...(input.matricule?.trim() ? { matricule: input.matricule.trim().toUpperCase() } : {}),
          })
          .pipe(
            tap((created) => this.hold.put(created.account.id, created.temporaryPassword)),
            switchMap((created) =>
              this.assign(created.account.id, places).pipe(
                switchMap(() =>
                  input.active
                    ? of(null)
                    : this.http.post(`/comptes/${created.account.id}/desactivation`, {}),
                ),
                catchError((error: unknown) =>
                  throwError(
                    () =>
                      new ApiError(
                        error instanceof ApiError ? error.status : 400,
                        `Le compte ${created.account.matricule} a été créé (mot de passe temporaire : ${created.temporaryPassword}), mais : ${error instanceof Error ? error.message : 'l’affectation a échoué'}`,
                      ),
                  ),
                ),
                map(() => created.account.id),
              ),
            ),
          ),
      ),
      switchMap((id) => this.read(id)),
    );
  }

  update(id: string, input: UserInput): Observable<User> {
    return this.http.get<AccountDto>(`/comptes/${id}`).pipe(
      switchMap((current) =>
        this.http
          .put(`/comptes/${id}`, {
            lastName: input.lastName,
            firstName: input.firstName,
            ...(input.email ? { email: input.email } : {}),
            ...(input.phone ? { phone: input.phone } : {}),
          })
          .pipe(
            switchMap(() =>
              current.profile === input.poste
                ? of(null)
                : this.http.put(`/comptes/${id}/profil`, { profile: input.poste, reason: REASON }),
            ),
            switchMap(() => {
              const wanted = numberOf(input.matricule);
              return wanted && wanted !== current.number
                ? this.http.put(`/comptes/${id}/matricule`, {
                    matricule: (input.matricule ?? '').trim().toUpperCase(),
                    reason: REASON,
                  })
                : of(null);
            }),
            switchMap(() => this.moveTo(id, current, input)),
            switchMap(() => {
              const active = current.status === 'ACTIF';
              return active === input.active
                ? of(null)
                : this.http.post(
                    `/comptes/${id}/${input.active ? 'reactivation' : 'desactivation'}`,
                    {},
                  );
            }),
          ),
      ),
      switchMap(() => this.read(id)),
    );
  }

  // ------------------------------------------------------------------ territoire

  /** Le territoire de la demande a-t-il changé ? Sinon, on n'y touche pas. */
  private moveTo(id: string, current: AccountDto, input: UserInput): Observable<unknown> {
    const sameSector = (current.sectorId ?? '') === (input.sectorId ?? '');
    const sameLot = (current.lotNumber ?? null) === (input.lot ?? null);
    const same = (names: string) => sections(names).map(normalize).sort().join('|');
    const sameSections = same(current.sections ?? '') === same(input.section ?? '');
    if (sameSector && sameLot && sameSections) {
      return of(null);
    }
    return this.places(input).pipe(
      switchMap((places) =>
        this.http.get<readonly AssignmentDto[]>(`/comptes/${id}/affectations`).pipe(
          concatMap((open) => {
            const toClose = open.filter((a) => a.state !== 'CLOSE');
            return toClose.length === 0
              ? of(null)
              : forkJoin(
                  toClose.map((a) =>
                    this.http.post(`/comptes/${id}/affectations/${a.id}/cloture`, {}),
                  ),
                );
          }),
          switchMap(() => this.assign(id, places)),
        ),
      ),
    );
  }

  /** Résout secteur, lot (par numéro) et sections (par nom) en identifiants ; refuse ce qui n'existe pas. */
  private places(input: UserInput): Observable<readonly Place[]> {
    if (!input.sectorId) {
      return of([]);
    }
    const sectorId = input.sectorId;
    const names = sections(input.section);
    if (input.lot === undefined && names.length === 0) {
      return of([{ sectorId }]);
    }
    if (input.lot === undefined) {
      return throwError(() => new ApiError(400, 'Une section se donne avec son lot.'));
    }
    const lotNumber = input.lot;
    return forkJoin({
      lots: this.http.get<readonly LotDto[]>('/lots'),
      sections: names.length > 0 ? this.http.get<readonly SectionDto[]>('/sections') : of([]),
    }).pipe(
      switchMap(({ lots, sections: known }) => {
        const lot = lots.find((l) => l.sectorId === sectorId && l.number === lotNumber);
        if (!lot) {
          return throwError(
            () => new ApiError(400, `Le lot ${lotNumber} n'existe pas dans ce secteur.`),
          );
        }
        if (names.length === 0) {
          return of([{ sectorId, lotId: lot.id }]);
        }
        const places: Place[] = [];
        for (const name of names) {
          const section = known.find(
            (s) => s.lotId === lot.id && normalize(s.name) === normalize(name),
          );
          if (!section) {
            return throwError(
              () =>
                new ApiError(
                  400,
                  `La section « ${name} » n'existe pas dans le lot ${lotNumber} : créez-la d'abord (Paramètres › Références).`,
                ),
            );
          }
          places.push({ sectorId, lotId: lot.id, sectionId: section.id });
        }
        return of(places);
      }),
    );
  }

  private assign(id: string, places: readonly Place[]): Observable<unknown> {
    return places.length === 0
      ? of(null)
      : of(...places).pipe(
          concatMap((p) => this.http.post(`/comptes/${id}/affectations`, p)),
          reduce(() => null, null),
        );
  }

  private read(id: string): Observable<User> {
    return this.http.get<AccountDto>(`/comptes/${id}`).pipe(
      map((account) => {
        const [user] = toUsers([account]);
        if (!user) {
          throw new ApiError(500, 'Compte illisible.');
        }
        return user;
      }),
    );
  }
}
