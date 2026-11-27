import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { delay, forkJoin, map, of, switchMap, throwError } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { ApiError } from '@core/http/api-error';

import { SettingsApi } from '../../settings/data/settings.api';
import { buildDemoPlantations } from './plantations.demo';
import { toDetail, toPlantation } from './plantations.mapper';
import type {
  ImportReport,
  Plantation,
  PlantationDetail,
  PlantationDetailDto,
  PlantationDto,
  PlantationInput,
} from './plantations.models';
import { sectionsFor } from './plantations.rules';

/**
 * Accès aux plantations de SysDE. L'étendue visible (organisme, opérateur, secteur) est appliquée côté serveur ;
 * l'écriture (création, modification, suppression, import) est réservée à qui gère les plantations
 * (administrateur, chef secteur dans ses lots) ; l'affectation à une section est celle du chef secteur.
 */
export abstract class PlantationsApi {
  abstract list(): Observable<readonly Plantation[]>;
  /** Détail : contact et pièce (masquée) du planteur seulement pour qui gère les plantations de ce lot. */
  abstract detail(id: string): Observable<PlantationDetail>;
  abstract create(input: PlantationInput): Observable<PlantationDetail>;
  abstract update(id: string, input: PlantationInput): Observable<PlantationDetail>;
  /** Suppression logique ; refusée tant qu'une ligne de planning ou une réalisation la cite. */
  abstract remove(id: string): Observable<void>;
  /** Import CSV ou GeoJSON ; en simulation, rien n'est enregistré et le rapport est celui d'un vrai import. */
  abstract importFile(file: File, simulation: boolean): Observable<ImportReport>;
  /** Affecte une plantation à une section de son lot (chef secteur de son secteur seulement). */
  abstract assign(plantationId: string, sectionId: string | null): Observable<Plantation>;
}

@Injectable()
export class HttpPlantationsApi extends PlantationsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<readonly Plantation[]> {
    return this.http
      .get<readonly PlantationDto[]>('/plantations')
      .pipe(map((rows) => rows.map(toPlantation)));
  }

  detail(id: string): Observable<PlantationDetail> {
    return this.http.get<PlantationDetailDto>(`/plantations/${id}`).pipe(map(toDetail));
  }

  create(input: PlantationInput): Observable<PlantationDetail> {
    return this.http.post<PlantationDetailDto>('/plantations', input).pipe(map(toDetail));
  }

  update(id: string, input: PlantationInput): Observable<PlantationDetail> {
    return this.http.put<PlantationDetailDto>(`/plantations/${id}`, input).pipe(map(toDetail));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/plantations/${id}`);
  }

  importFile(file: File, simulation: boolean): Observable<ImportReport> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http.post<ImportReport>('/plantations/import', body, {
      params: new HttpParams().set('simulation', simulation),
    });
  }

  assign(plantationId: string, sectionId: string | null): Observable<Plantation> {
    return this.http
      .put<PlantationDto>(`/plantations/${plantationId}/section`, { sectionId })
      .pipe(map(toPlantation));
  }
}

@Injectable()
export class DemoPlantationsApi extends PlantationsApi {
  private readonly currentUser = inject(CurrentUser);
  private readonly settings = inject(SettingsApi);
  /** Affectations enregistrées (plantation → section), le temps de la session. */
  private readonly assignments = new Map<string, string>();
  /** Plantations créées, modifiées ou supprimées, le temps de la session. */
  private readonly created: Plantation[] = [];
  private readonly edited = new Map<string, Plantation>();
  private readonly removed = new Set<string>();
  private readonly versions = new Map<string, number>();

  private visible(): readonly Plantation[] {
    const user = this.currentUser.user();
    const all = [...buildDemoPlantations(), ...this.created]
      .filter((p) => !this.removed.has(p.id))
      .map((p) => this.edited.get(p.id) ?? p);
    return this.currentUser.hasGlobalView()
      ? all
      : this.currentUser.isDepartmentHead()
        ? all.filter((p) => p.operator === user.operator.acronym)
        : all.filter(
            (p) => p.operator === user.operator.acronym && p.sectorCode === user.sector?.code,
          );
  }

  /** Plantations visibles, avec leur affectation (si la section existe encore). */
  private withSections(): Observable<readonly Plantation[]> {
    return this.settings.sections.list().pipe(
      map((sections) => {
        const names = new Map(sections.map((s) => [s.id, s.name]));
        return this.visible().map((p) => {
          const sectionId = this.assignments.get(p.id);
          const sectionName = sectionId ? names.get(sectionId) : undefined;
          return sectionId && sectionName !== undefined
            ? { ...p, section: sectionName, sectionId, sectionName }
            : p;
        });
      }),
    );
  }

  private manager(): boolean {
    return this.currentUser.isAdministrator() || this.currentUser.isSectorHead();
  }

  private refuse(): Observable<never> {
    return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
  }

  list(): Observable<readonly Plantation[]> {
    return this.withSections().pipe(delay(250));
  }

  detail(id: string): Observable<PlantationDetail> {
    return this.withSections().pipe(
      map((rows) => {
        const plantation = rows.find((p) => p.id === id);
        if (!plantation) {
          throw new ApiError(404, 'La ressource demandée est introuvable.');
        }
        return { plantation, version: this.versions.get(id) ?? 0 };
      }),
      delay(150),
    );
  }

  create(input: PlantationInput): Observable<PlantationDetail> {
    if (!this.manager()) {
      return this.refuse();
    }
    return this.place(input.lotId).pipe(
      map((place) => {
        const id = `demo-${Date.now()}-${this.created.length}`;
        const plantation = this.build(id, input, place);
        this.created.push(plantation);
        this.versions.set(id, 0);
        return { plantation, version: 0 };
      }),
      delay(250),
    );
  }

  update(id: string, input: PlantationInput): Observable<PlantationDetail> {
    if (!this.manager()) {
      return this.refuse();
    }
    return this.place(input.lotId).pipe(
      map((place) => {
        const plantation = this.build(id, input, place);
        const version = (this.versions.get(id) ?? 0) + 1;
        this.edited.set(id, plantation);
        this.versions.set(id, version);
        return { plantation, version };
      }),
      delay(250),
    );
  }

  remove(id: string): Observable<void> {
    if (!this.manager()) {
      return this.refuse();
    }
    this.removed.add(id);
    return of(undefined).pipe(delay(250));
  }

  importFile(): Observable<ImportReport> {
    return throwError(
      () =>
        new ApiError(400, "L'import de plantations n'est pas disponible en mode démonstration."),
    );
  }

  assign(plantationId: string, sectionId: string | null): Observable<Plantation> {
    if (!this.currentUser.isSectorHead()) {
      return this.refuse();
    }
    return forkJoin({
      sections: this.settings.sections.list(),
      lots: this.settings.lots.list(),
      sectors: this.settings.sectors.list(),
    }).pipe(
      switchMap(({ sections, lots, sectors }) => {
        const plantation = this.visible().find((p) => p.id === plantationId);
        if (!plantation) {
          return throwError(() => new ApiError(404, 'La ressource demandée est introuvable.'));
        }
        if (
          sectionId !== null &&
          !sectionsFor(plantation, sections, lots, sectors).some((s) => s.id === sectionId)
        ) {
          return throwError(
            () => new ApiError(400, 'La requête est invalide. Vérifiez les informations saisies.'),
          );
        }
        if (sectionId === null) {
          this.assignments.delete(plantationId);
        } else {
          this.assignments.set(plantationId, sectionId);
        }
        return this.withSections().pipe(
          map((rows) => rows.find((p) => p.id === plantationId) as Plantation),
          delay(250),
        );
      }),
    );
  }

  /** Secteur et numéro du lot choisi (démonstration). */
  private place(
    lotId: string,
  ): Observable<{ operator: string; sectorCode: string; sectorName: string; lot: number }> {
    return forkJoin({
      lots: this.settings.lots.list(),
      sectors: this.settings.sectors.list(),
    }).pipe(
      map(({ lots, sectors }) => {
        const lot = lots.find((l) => l.id === lotId);
        const sector = sectors.find((s) => s.id === lot?.sectorId);
        if (!lot || !sector) {
          throw new ApiError(403, "Ce lot n'est pas dans votre périmètre.");
        }
        return {
          operator: this.currentUser.user().operator.acronym,
          sectorCode: sector.code,
          sectorName: sector.name,
          lot: lot.number,
        };
      }),
    );
  }

  private build(
    id: string,
    input: PlantationInput,
    place: { operator: string; sectorCode: string; sectorName: string; lot: number },
  ): Plantation {
    const year = new Date().getFullYear();
    const destroyed = input.destroyedYear;
    const tapping = input.tappingYear;
    return {
      id,
      code: input.code?.trim() || input.name,
      name: input.name,
      ...(input.nationalNumber ? { nationalNumber: input.nationalNumber } : {}),
      planter: {
        name: input.planterName ?? '',
        nationalNumber: input.planterNationalNumber || '—',
        ...(input.planterCode ? { code: input.planterCode } : {}),
      },
      village: input.village || '—',
      ...place,
      section: '',
      hectares: input.declaredHectares ?? 0,
      plantedYear: input.plantedYear ?? 0,
      ...(tapping ? { tappingYear: tapping } : {}),
      ...(destroyed ? { destroyedYear: destroyed } : {}),
      clone: input.clone || '—',
      stage:
        destroyed && destroyed <= year
          ? 'DETRUITE'
          : tapping && tapping <= year
            ? 'SAIGNEE'
            : 'JEUNE',
      geolocated: !!input.geometry,
      ...(input.geoCode ? { geoCode: input.geoCode } : {}),
    };
  }
}
