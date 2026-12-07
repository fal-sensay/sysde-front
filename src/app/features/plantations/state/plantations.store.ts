import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { forkJoin, type Observable } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';

import { SettingsApi } from '../../settings/data/settings.api';
import { PlantationsApi } from '../data/plantations.api';
import type {
  ImportReport,
  Plantation,
  PlantationDetail,
  PlantationInput,
} from '../data/plantations.models';
import {
  sectionsFor,
  type LotRef,
  type SectionRef,
  type SectorRef,
} from '../data/plantations.rules';

/** Plantations visibles par l'utilisateur ; fourni au niveau de la route. */
@Injectable()
export class PlantationsStore {
  private readonly api = inject(PlantationsApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settings = inject(SettingsApi);
  private readonly currentUser = inject(CurrentUser);
  private readonly toast = inject(ToastService);

  private readonly _rows = signal<readonly Plantation[]>([]);
  private readonly _loading = signal(false);
  private readonly _failed = signal(false);
  private readonly _saving = signal(false);
  private readonly _sections = signal<readonly SectionRef[]>([]);
  private readonly _lots = signal<readonly LotRef[]>([]);
  private readonly _sectors = signal<readonly SectorRef[]>([]);
  private readonly _operatorRefs = signal<readonly string[]>([]);
  /** Secteurs du référentiel dans le périmètre du chef de département (même sans plantation). */
  private readonly _sectorCatalog = signal<readonly { code: string; name: string }[]>([]);
  /** Lots du référentiel dans le périmètre du chef de département, avec le code de leur secteur. */
  private readonly _catalogLots = signal<readonly { sectorCode: string; number: number }[]>([]);

  readonly rows = this._rows.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly failed = this._failed.asReadonly();
  readonly saving = this._saving.asReadonly();
  /** Seul le chef secteur affecte les plantations aux sections. */
  readonly canAssign = computed(() => this.currentUser.isSectorHead());
  /**
   * Créer, modifier, supprimer et importer des plantations : administrateurs et chefs secteur (dans leurs lots) ;
   * le serveur applique le droit réel et le périmètre.
   */
  readonly canManage = computed(
    () => this.currentUser.isAdministrator() || this.currentUser.isSectorHead(),
  );
  readonly sections = this._sections.asReadonly();
  readonly lots = this._lots.asReadonly();
  readonly sectorRefs = this._sectors.asReadonly();
  readonly catalogLots = this._catalogLots.asReadonly();
  readonly sectionNames = computed(() =>
    [...new Set(this._sections().map((s) => s.name))].sort((a, b) => a.localeCompare(b, 'fr')),
  );

  /**
   * Opérateurs proposés au filtre : pour qui voit tout, ceux du référentiel (même sans plantation) ;
   * sinon ceux des plantations reçues.
   */
  readonly operators = computed(() =>
    [...new Set([...this._operatorRefs(), ...this._rows().map((p) => p.operator)])].sort((a, b) =>
      a.localeCompare(b, 'fr'),
    ),
  );
  readonly sectors = computed(() => {
    const seen = new Map<string, { operator: string; code: string; name: string }>();
    for (const p of this._rows()) {
      seen.set(`${p.operator}/${p.sectorCode}`, {
        operator: p.operator,
        code: p.sectorCode,
        name: p.sectorName,
      });
    }
    // Le chef de département voit tous les secteurs de son opérateur, y compris ceux sans plantation.
    const own = this.currentUser.user().operator.acronym;
    for (const c of this._sectorCatalog()) {
      const key = `${own}/${c.code}`;
      if (!seen.has(key)) {
        seen.set(key, { operator: own, code: c.code, name: c.name });
      }
    }
    return [...seen.entries()]
      .map(([key, s]) => ({ key, ...s }))
      .sort((a, b) => a.key.localeCompare(b.key));
  });

  load(): void {
    this._loading.set(true);
    this._failed.set(false);
    this.api
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this._rows.set(rows);
          this._loading.set(false);
        },
        error: () => {
          this._rows.set([]);
          this._failed.set(true);
          this._loading.set(false);
        },
      });
  }

  /** Charge les secteurs et les lots de l'opérateur du chef de département (le serveur limite à son périmètre). */
  loadSectorCatalog(): void {
    if (!this.currentUser.isDepartmentHead()) {
      return;
    }
    forkJoin({ sectors: this.settings.sectors.list(), lots: this.settings.lots.list() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ sectors, lots }) => {
          this._sectorCatalog.set(sectors.map((x) => ({ code: x.code, name: x.name })));
          const codeOf = new Map(sectors.map((x) => [x.id, x.code]));
          this._catalogLots.set(
            lots.flatMap((l) => {
              const sectorCode = codeOf.get(l.sectorId);
              return sectorCode ? [{ sectorCode, number: l.number }] : [];
            }),
          );
        },
        // Sans le référentiel, les listes se limitent aux secteurs et lots des plantations reçues.
        error: () => {
          this._sectorCatalog.set([]);
          this._catalogLots.set([]);
        },
      });
  }

  /** Charge les opérateurs techniques du référentiel (administrateur et profils nationaux). */
  loadOperators(): void {
    if (!this.currentUser.hasGlobalView()) {
      return;
    }
    this.settings.operators
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (operators) =>
          this._operatorRefs.set(
            operators.filter((o) => o.type === 'TECHNIQUE' && o.active).map((o) => o.acronym),
          ),
        // Sans la liste du référentiel, le filtre garde les opérateurs des plantations reçues.
        error: () => this._operatorRefs.set([]),
      });
  }

  /** Sections où la plantation peut être affectée (celles de son lot). */
  sectionsOf(plantation: Plantation): readonly SectionRef[] {
    return sectionsFor(plantation, this._sections(), this._lots(), this._sectors());
  }

  /** Charge les sections, lots et secteurs (chef secteur seulement). */
  loadSections(): void {
    if (!this.canAssign()) {
      return;
    }
    forkJoin({
      sections: this.settings.sections.list(),
      lots: this.settings.lots.list(),
      sectors: this.settings.sectors.list(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this._sections.set(data.sections);
          this._lots.set(data.lots);
          this._sectors.set(data.sectors);
        },
        error: () => this.toast.show('Les sections n’ont pas pu être chargées.', 'error'),
      });
  }

  /** Détail d'une plantation : contact et pièce (masquée) du planteur pour qui gère son lot. */
  detail(id: string): Observable<PlantationDetail> {
    return this.api.detail(id);
  }

  /** Crée une plantation ; `done` est appelé en cas de succès, `fail` avec le message du serveur sinon. */
  create(input: PlantationInput, done: () => void, fail: (message: string) => void): void {
    this.write(this.api.create(input), 'Plantation créée.', done, fail, (saved) =>
      this._rows.update((rows) => [saved.plantation, ...rows]),
    );
  }

  update(
    id: string,
    input: PlantationInput,
    done: () => void,
    fail: (message: string) => void,
  ): void {
    this.write(this.api.update(id, input), 'Plantation modifiée.', done, fail, (saved) =>
      this._rows.update((rows) => rows.map((p) => (p.id === id ? saved.plantation : p))),
    );
  }

  /** Suppression logique ; le serveur la refuse tant qu'un planning ou une réalisation cite la plantation. */
  remove(plantation: Plantation, done: () => void, fail: (message: string) => void): void {
    this._saving.set(true);
    this.api
      .remove(plantation.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this._rows.update((rows) => rows.filter((p) => p.id !== plantation.id));
          this._saving.set(false);
          this.toast.show('Plantation supprimée.', 'success');
          done();
        },
        error: (error: unknown) => {
          this._saving.set(false);
          fail(toApiError(error).message);
        },
      });
  }

  /** Import : simulation d'abord (rien n'est enregistré), puis vrai import ; la liste est rechargée après un vrai import. */
  importFile(file: File, simulation: boolean): Observable<ImportReport> {
    return this.api.importFile(file, simulation);
  }

  /** À appeler après un vrai import. */
  imported(report: ImportReport): void {
    const n = report.created + report.updated;
    this.toast.show(
      `${n} plantation${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.`,
      report.rejected > 0 ? 'warning' : 'success',
    );
    this.load();
  }

  /** Affecte (ou retire) une plantation d'une section ; `done` est appelé en cas de succès. */
  assign(plantation: Plantation, sectionId: string | null, done: () => void): void {
    this._saving.set(true);
    this.api
      .assign(plantation.id, sectionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (changed) => {
          this._rows.update((rows) => rows.map((p) => (p.id === changed.id ? changed : p)));
          this._saving.set(false);
          this.toast.show(sectionId ? 'Plantation affectée.' : 'Affectation retirée.', 'success');
          done();
        },
        error: (error: unknown) => {
          this._saving.set(false);
          this.toast.show(toApiError(error).message, 'error');
        },
      });
  }

  private write(
    request: Observable<PlantationDetail>,
    message: string,
    done: () => void,
    fail: (message: string) => void,
    apply: (saved: PlantationDetail) => void,
  ): void {
    this._saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        apply(saved);
        this._saving.set(false);
        this.toast.show(message, 'success');
        done();
      },
      error: (error: unknown) => {
        this._saving.set(false);
        fail(toApiError(error).message);
      },
    });
  }
}
