import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';

import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';

import { SettingsApi } from '../data/settings.api';
import {
  withPermission,
  type PermissionCatalog,
  type PermissionGrants,
} from '../data/permissions.catalog';
import { LOCKED_FOR_ADMINISTRATOR } from '../data/permissions.mapper';

export type PermissionsStatus = 'loading' | 'ready' | 'error';

const EMPTY_CATALOG: PermissionCatalog = { profiles: [], sections: [], permissions: [] };

/** Droits par profil : catalogue, version enregistrée, version en cours d'édition et enregistrement. */
@Injectable()
export class PermissionsStore {
  private readonly api = inject(SettingsApi).permissions;
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _catalog = signal<PermissionCatalog>(EMPTY_CATALOG);
  private readonly _saved = signal<PermissionGrants | null>(null);
  private readonly _draft = signal<PermissionGrants | null>(null);
  private readonly _status = signal<PermissionsStatus>('loading');
  private readonly _error = signal('');
  private readonly _saving = signal(false);

  readonly status = this._status.asReadonly();
  readonly error = this._error.asReadonly();
  readonly saving = this._saving.asReadonly();

  /** Colonnes de la grille. */
  readonly profiles = computed(() => this._catalog().profiles);
  /** Lignes de la grille, groupées par section. */
  readonly groups = computed(() => {
    const { sections, permissions } = this._catalog();
    return sections.map((section) => ({
      ...section,
      permissions: permissions.filter((permission) => permission.section === section.id),
    }));
  });
  readonly total = computed(() => this._catalog().permissions.length);

  /** Cases modifiées depuis le dernier enregistrement, au format « profil|code ». */
  readonly changed = computed(() => {
    const saved = this._saved();
    const draft = this._draft();
    const cells = new Set<string>();
    if (!saved || !draft) {
      return cells;
    }
    const { profiles, permissions } = this._catalog();
    for (const { code: profile } of profiles) {
      const before = new Set(saved[profile] ?? []);
      const after = new Set(draft[profile] ?? []);
      for (const { code } of permissions) {
        if (before.has(code) !== after.has(code)) {
          cells.add(key(profile, code));
        }
      }
    }
    return cells;
  });
  readonly changeCount = computed(() => this.changed().size);
  readonly dirty = computed(() => this.changeCount() > 0);

  /** Nombre de droits accordés à chaque profil (en-têtes de colonnes). */
  readonly counts = computed<Readonly<Record<string, number>>>(() => {
    const draft = this._draft();
    return Object.fromEntries(
      this._catalog().profiles.map((p) => [p.code, draft?.[p.code]?.length ?? 0]),
    );
  });

  has(profile: string, code: string): boolean {
    return this._draft()?.[profile]?.includes(code) ?? false;
  }

  isChanged(profile: string, code: string): boolean {
    return this.changed().has(key(profile, code));
  }

  /** L'administrateur ne peut pas se retirer la gestion des droits ni du référentiel (le back le refuserait). */
  isLocked(profile: string, code: string): boolean {
    return profile === 'AD' && LOCKED_FOR_ADMINISTRATOR.has(code);
  }

  toggle(profile: string, code: string): void {
    const draft = this._draft();
    if (!draft || this.isLocked(profile, code)) {
      return;
    }
    this._draft.set({
      ...draft,
      [profile]: withPermission(
        draft[profile] ?? [],
        code,
        !this.has(profile, code),
        this._catalog().permissions,
      ),
    });
  }

  /** Abandonne les modifications non enregistrées. */
  discard(): void {
    this._draft.set(this._saved());
  }

  load(): void {
    this._status.set('loading');
    forkJoin({ catalog: this.api.catalog(), grants: this.api.load() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ catalog, grants }) => {
          this._catalog.set(catalog);
          this._saved.set(grants);
          this._draft.set(grants);
          this._status.set('ready');
        },
        error: (error: unknown) => {
          this._error.set(toApiError(error).message);
          this._status.set('error');
        },
      });
  }

  save(): void {
    const draft = this._draft();
    if (!draft || !this.dirty() || this._saving()) {
      return;
    }
    this._saving.set(true);
    this.api
      .save(draft)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (grants) => {
          this._saved.set(grants);
          this._draft.set(grants);
          this._saving.set(false);
          this.toast.show('Les droits ont été enregistrés.', 'success');
        },
        error: (error: unknown) => {
          this._saving.set(false);
          this.toast.show(toApiError(error).message, 'error');
        },
      });
  }
}

function key(profile: string, code: string): string {
  return `${profile}|${code}`;
}
