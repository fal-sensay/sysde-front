import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { delay, map, of, throwError } from 'rxjs';

import { APP_CONFIG } from '@core/config/app-config';
import { ApiError } from '@core/http/api-error';
import { toActivityRows, toOperator, type ActivityDto, type OperatorDto } from './settings.mapper';

import {
  DEFAULT_GRANTS,
  DEMO_CATALOG,
  type PermissionCatalog,
  type PermissionGrants,
} from './permissions.catalog';
import { toPermissionCatalog, type PermissionCatalogDto } from './permissions.mapper';
import { TemporaryPasswordHold } from './temporary-password.hold';
import { HttpUsers } from './users.http';
import {
  DEMO_ACTIVITIES,
  DEMO_ATTRIBUTIONS,
  DEMO_CONTRACTS,
  DEMO_EXERCISES,
  DEMO_LOTS,
  DEMO_OPERATORS,
  DEMO_GROUPS,
  DEMO_SECTIONS,
  DEMO_SECTORS,
  DEMO_USERS,
} from './settings.demo';
import type {
  Activity,
  ActivityInput,
  Attribution,
  AttributionInput,
  Contract,
  ContractInput,
  Exercise,
  Lot,
  LotInput,
  ExerciseInput,
  Operator,
  OperatorInput,
  Group,
  GroupInput,
  Section,
  SectionInput,
  Sector,
  SectorInput,
  User,
  UserPage,
  UserQuery,
  UserInput,
} from './settings.models';

/** Opérations communes à toutes les ressources de l'écran Paramètres. */
export interface Crud<T extends { readonly id: string }, I> {
  list(): Observable<readonly T[]>;
  create(input: I): Observable<T>;
  update(id: string, input: I): Observable<T>;
}

/** Les comptes : lecture / écriture, et réinitialisation du mot de passe. */
export interface UsersResource extends Crud<User, UserInput> {
  /** Une page de comptes, filtrée et paginée côté serveur (`GET /comptes`). */
  search(query: UserQuery): Observable<UserPage>;
  /** Remet un mot de passe temporaire au compte (ses sessions sont coupées) et le renvoie : il ne sera plus montré. */
  resetPassword(id: string): Observable<string>;
}

/** Lecture et enregistrement des droits de chaque poste (un seul bloc, enregistré d'un coup). */
export interface PermissionsResource {
  /** Profils, sections et droits de la grille. */
  catalog(): Observable<PermissionCatalog>;
  load(): Observable<PermissionGrants>;
  save(grants: PermissionGrants): Observable<PermissionGrants>;
}

/**
 * Contrat d'accès aux données ; deux implémentations interchangeables (démo et HTTP), fournies à la
 * racine pour que Paramètres, Tâches et Plantations partagent les mêmes données de démonstration.
 */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG).useDemoData ? inject(DemoSettingsApi) : inject(HttpSettingsApi),
})
export abstract class SettingsApi {
  abstract readonly operators: Crud<Operator, OperatorInput>;
  abstract readonly contracts: Crud<Contract, ContractInput>;
  abstract readonly attributions: Crud<Attribution, AttributionInput>;
  abstract readonly exercises: Crud<Exercise, ExerciseInput>;
  abstract readonly users: UsersResource;
  /**
   * `true` (démo) : toute la liste des comptes est chargée avec l'écran, les données étant en mémoire. `false` (back) : les comptes
   * se lisent par pages, à la demande (un tableau, la liste des moniteurs d'un secteur…).
   */
  abstract readonly eagerUsers: boolean;
  abstract readonly sectors: Crud<Sector, SectorInput>;
  abstract readonly lots: Crud<Lot, LotInput>;
  abstract readonly sections: Crud<Section, SectionInput>;
  abstract readonly groups: Crud<Group, GroupInput>;
  abstract readonly activities: Crud<Activity, ActivityInput>;
  abstract readonly permissions: PermissionsResource;
}

class HttpPermissions implements PermissionsResource {
  constructor(private readonly http: HttpClient) {}

  catalog(): Observable<PermissionCatalog> {
    return this.http
      .get<PermissionCatalogDto>('/permissions/catalogue')
      .pipe(map(toPermissionCatalog));
  }

  load(): Observable<PermissionGrants> {
    return this.http.get<PermissionGrants>('/permissions');
  }

  save(grants: PermissionGrants): Observable<PermissionGrants> {
    return this.http.put<PermissionGrants>('/permissions', grants);
  }
}

class HttpCrud<T extends { readonly id: string }, I> implements Crud<T, I> {
  constructor(
    private readonly http: HttpClient,
    private readonly path: string,
  ) {}

  list(): Observable<readonly T[]> {
    return this.http.get<readonly T[]>(this.path);
  }

  create(input: I): Observable<T> {
    return this.http.post<T>(this.path, input);
  }

  update(id: string, input: I): Observable<T> {
    return this.http.put<T>(`${this.path}/${id}`, input);
  }
}

/** Opérateurs : l'e-mail et le téléphone absents du back deviennent des chaînes vides. */
class HttpOperators implements Crud<Operator, OperatorInput> {
  constructor(private readonly http: HttpClient) {}

  list(): Observable<readonly Operator[]> {
    return this.http
      .get<readonly OperatorDto[]>('/operateurs')
      .pipe(map((rows) => rows.map(toOperator)));
  }

  create(input: OperatorInput): Observable<Operator> {
    return this.http.post<OperatorDto>('/operateurs', input).pipe(map(toOperator));
  }

  update(id: string, input: OperatorInput): Observable<Operator> {
    return this.http.put<OperatorDto>(`/operateurs/${id}`, input).pipe(map(toOperator));
  }
}

/**
 * Activités : le back a une activité **partagée entre profils** ; le front une ligne par poste. Lecture aplatie, **lecture seule**
 * en attendant de reprendre l'écran sur le modèle du back.
 */
class HttpActivities implements Crud<Activity, ActivityInput> {
  constructor(private readonly http: HttpClient) {}

  list(): Observable<readonly Activity[]> {
    return this.http.get<readonly ActivityDto[]>('/activites').pipe(map(toActivityRows));
  }

  create(): Observable<Activity> {
    return throwError(
      () =>
        new ApiError(
          501,
          'L’édition des activités sera reprise sur le modèle du back (activité partagée entre profils).',
        ),
    );
  }

  update(): Observable<Activity> {
    return this.create();
  }
}

/** Exercices : générés par le back à partir du contrat ; seule la date de clôture se modifie. */
class HttpExercises implements Crud<Exercise, ExerciseInput> {
  constructor(private readonly http: HttpClient) {}

  list(): Observable<readonly Exercise[]> {
    return this.http.get<readonly Exercise[]>('/exercices');
  }

  create(): Observable<Exercise> {
    return throwError(
      () =>
        new ApiError(
          409,
          'Les exercices sont générés avec le contrat : on ne les crée pas à la main.',
        ),
    );
  }

  update(id: string, input: ExerciseInput): Observable<Exercise> {
    return this.http.put<Exercise>(`/exercices/${id}`, { closingDate: input.closingDate });
  }
}

/** Appelle la passerelle Spring Boot : `GET/POST {apiBaseUrl}/operateurs`, `PUT …/operateurs/{id}`, `GET/PUT …/permissions`, etc. */
@Injectable({ providedIn: 'root' })
export class HttpSettingsApi extends SettingsApi {
  private readonly http = inject(HttpClient);

  readonly operators = new HttpOperators(this.http);
  readonly contracts = new HttpCrud<Contract, ContractInput>(this.http, '/contrats');
  readonly attributions = new HttpCrud<Attribution, AttributionInput>(this.http, '/attributions');
  readonly exercises = new HttpExercises(this.http);
  readonly users = new HttpUsers(this.http, inject(TemporaryPasswordHold));
  readonly eagerUsers = false;
  readonly sectors = new HttpCrud<Sector, SectorInput>(this.http, '/secteurs');
  readonly lots = new HttpCrud<Lot, LotInput>(this.http, '/lots');
  readonly sections = new HttpCrud<Section, SectionInput>(this.http, '/sections');
  readonly groups = new HttpCrud<Group, GroupInput>(this.http, '/groupes');
  readonly activities = new HttpActivities(this.http);
  readonly permissions = new HttpPermissions(this.http);
}

const LATENCY_MS = 250;

function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

class MemoryCrud<T extends { readonly id: string }, I> implements Crud<T, I> {
  private items: T[];
  private counter: number;

  constructor(
    seed: readonly T[],
    private readonly prefix: string,
  ) {
    this.items = [...seed];
    this.counter = seed.length;
  }

  list(): Observable<readonly T[]> {
    return of([...this.items]).pipe(delay(LATENCY_MS));
  }

  create(input: I): Observable<T> {
    this.counter += 1;
    const item = { ...input, id: `${this.prefix}-${this.counter}` } as unknown as T;
    this.items.push(item);
    return of(item).pipe(delay(LATENCY_MS));
  }

  update(id: string, input: I): Observable<T> {
    const index = this.items.findIndex((item) => item.id === id);
    if (index < 0) {
      return throwError(() => new ApiError(404, 'La ressource demandée est introuvable.'));
    }
    const item = { ...input, id } as unknown as T;
    this.items[index] = item;
    return of(item).pipe(delay(LATENCY_MS));
  }
}

class MemoryPermissions implements PermissionsResource {
  private grants: PermissionGrants = DEFAULT_GRANTS;

  catalog(): Observable<PermissionCatalog> {
    return of(DEMO_CATALOG).pipe(delay(LATENCY_MS));
  }

  load(): Observable<PermissionGrants> {
    return of(this.grants).pipe(delay(LATENCY_MS));
  }

  save(grants: PermissionGrants): Observable<PermissionGrants> {
    this.grants = grants;
    return of(grants).pipe(delay(LATENCY_MS));
  }
}

/** Comptes de démonstration : la réinitialisation rend un mot de passe fictif. */
class MemoryUsers extends MemoryCrud<User, UserInput> implements UsersResource {
  search(query: UserQuery): Observable<UserPage> {
    const term = normalizeSearch(query.q ?? '');
    return this.list().pipe(
      map((all) => {
        const found = all.filter(
          (u) =>
            (!term ||
              normalizeSearch(`${u.lastName} ${u.firstName} ${u.matricule ?? ''}`).includes(
                term,
              )) &&
            (!query.postes || query.postes.includes(u.poste)) &&
            (query.active === undefined || u.active === query.active) &&
            (!query.operatorId || u.operatorId === query.operatorId) &&
            (!query.matricule ||
              normalizeSearch(u.matricule ?? '').includes(normalizeSearch(query.matricule))) &&
            (!query.name ||
              normalizeSearch(`${u.lastName} ${u.firstName}`).includes(
                normalizeSearch(query.name),
              )) &&
            (!query.sectorId || u.sectorId === query.sectorId) &&
            (query.lot === undefined || u.lot === query.lot) &&
            (!query.section ||
              normalizeSearch(u.section ?? '').includes(normalizeSearch(query.section))),
        );
        const start = query.page * query.size;
        return { items: found.slice(start, start + query.size), total: found.length };
      }),
    );
  }

  resetPassword(): Observable<string> {
    return of('Demo-' + Math.random().toString(36).slice(2, 10)).pipe(delay(LATENCY_MS));
  }
}

/** Données en mémoire : les modifications durent le temps de la session de navigation. */
@Injectable({ providedIn: 'root' })
export class DemoSettingsApi extends SettingsApi {
  readonly operators = new MemoryCrud<Operator, OperatorInput>(DEMO_OPERATORS, 'op');
  readonly contracts = new MemoryCrud<Contract, ContractInput>(DEMO_CONTRACTS, 'ct');
  readonly attributions = new MemoryCrud<Attribution, AttributionInput>(DEMO_ATTRIBUTIONS, 'at');
  readonly exercises = new MemoryCrud<Exercise, ExerciseInput>(DEMO_EXERCISES, 'ex');
  readonly users = new MemoryUsers(DEMO_USERS, 'us');
  readonly eagerUsers = true;
  readonly sectors = new MemoryCrud<Sector, SectorInput>(DEMO_SECTORS, 'sec');
  readonly lots = new MemoryCrud<Lot, LotInput>(DEMO_LOTS, 'lot');
  readonly sections = new MemoryCrud<Section, SectionInput>(DEMO_SECTIONS, 'sc');
  readonly groups = new MemoryCrud<Group, GroupInput>(DEMO_GROUPS, 'gr');
  readonly activities = new MemoryCrud<Activity, ActivityInput>(DEMO_ACTIVITIES, 'ac');
  readonly permissions = new MemoryPermissions();
}
