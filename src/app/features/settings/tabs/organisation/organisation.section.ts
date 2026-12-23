import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, concat, map, of, toArray } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { formatDecimal } from '@shared/util/format';
import { readTableFile, TABLE_FILE_ERROR, TABLE_FILE_PATTERN } from '@shared/util/table-file';

import { PlantationsApi } from '../../../plantations/data/plantations.api';
import type { Plantation } from '../../../plantations/data/plantations.models';
import { downloadGroupTemplate } from '../../data/groups.files';
import { parseGroupRows, type GroupImportItem } from '../../data/groups.import';
import {
  bucketSections,
  buildSectionViews,
  filterSections,
  matchReasons,
  orderSections,
  paginate,
  type GroupBy,
  type QuickFilter,
  type SectionView,
} from '../../data/organisation.rules';
import type { Group } from '../../data/settings.models';
import { freeMonitors, normalizeLabel } from '../../data/settings.rules';
import { SettingsStore } from '../../state/settings.store';
import { GroupDialog } from '../groups.dialog';
import { GroupsImportDialog, type GroupsImportData } from '../groups-import.dialog';
import { PerimeterNote } from '../perimeter-note';
import { SectionDialog } from '../sections.dialog';
import { ownLots } from '../sections.section';
import { SectionDetailComponent } from './section-detail.component';

const PAGE_SIZE = 6;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Rubrique « Sections » des références du chef secteur : une section est l'espace de travail d'un moniteur, avec ses
 * villages, ses groupes de vulgarisation et ses plantations. Liste recherchable et paginée à gauche, détail à droite.
 */
@Component({
  selector: 'sysde-organisation-section',
  imports: [ButtonComponent, CardComponent, IconComponent, PerimeterNote, SectionDetailComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
  templateUrl: './organisation.section.html',
  styleUrl: './organisation.section.scss',
})
export class OrganisationSection {
  protected readonly store = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);
  private readonly plantationsApi = inject(PlantationsApi);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('q');

  protected readonly pageSize = PAGE_SIZE;
  protected readonly query = signal('');
  protected readonly lot = signal<number | null>(null);
  protected readonly quick = signal<QuickFilter>('none');
  protected readonly groupBy = signal<GroupBy>('lot');
  protected readonly page = signal(1);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly plantations = signal<readonly Plantation[]>([]);
  protected readonly assigning = signal(false);
  protected readonly villageRefusal = signal('');
  protected readonly downloading = signal(false);
  protected readonly importing = signal(false);

  constructor() {
    // Moniteurs (nom, choix dans le formulaire) et plantations : lus à part de la liste des références.
    this.store.loadMonitors();
    this.plantationsApi
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.plantations.set(list),
        error: () => this.toast.show('Les plantations n’ont pas pu être chargées.', 'error'),
      });
  }

  private readonly lots = computed(() => ownLots(this.store, this.currentUser));
  protected readonly lotNumbers = computed(() => this.lots().map((l) => l.number));
  protected readonly sectorCode = computed(() => this.currentUser.user().sector?.code ?? '');

  /** Toutes les sections des lots du chef secteur, avec leurs chiffres. */
  protected readonly views = computed(() => {
    const lotIds = new Set(this.lots().map((l) => l.id));
    return buildSectionViews(
      this.store.sections.items().filter((s) => lotIds.has(s.lotId)),
      this.store.groups.items(),
      this.lots(),
      this.store.users.items(),
      this.plantations(),
    );
  });

  protected readonly filtered = computed(() =>
    orderSections(
      filterSections(this.views(), {
        query: this.query(),
        lot: this.lot(),
        quick: this.quick(),
      }),
      this.groupBy(),
    ),
  );
  protected readonly paged = computed(() => paginate(this.filtered(), this.page(), PAGE_SIZE));
  protected readonly buckets = computed(() => bucketSections(this.paged().items, this.groupBy()));
  protected readonly pageNumbers = computed(() =>
    Array.from({ length: this.paged().pages }, (_, i) => i + 1),
  );
  protected readonly filtering = computed(
    () => this.query().trim() !== '' || this.lot() !== null || this.quick() !== 'none',
  );

  protected readonly selected = computed<SectionView | null>(() => {
    const views = this.views();
    return views.find((v) => v.id === this.selectedId()) ?? (views.length > 0 ? views[0]! : null);
  });
  protected readonly selectedHidden = computed(() => {
    const s = this.selected();
    return !!s && this.filtering() && !this.filtered().some((v) => v.id === s.id);
  });

  /** Moniteurs libres du secteur : listés « par moniteur » (dernière page, sans filtre) pour voir qui peut recevoir une section. */
  private readonly sector = computed(() =>
    this.store.sectors().find((s) => s.code === this.currentUser.user().sector?.code),
  );
  private readonly operator = computed(() =>
    this.store.operatorByAcronym(this.currentUser.user().operator.acronym),
  );
  protected readonly idleMonitors = computed(() => {
    const sector = this.sector();
    const operator = this.operator();
    // « Sans section » : on ne liste que les moniteurs libres, quel que soit le regroupement.
    const only = this.quick() === 'no-section';
    if (
      !sector ||
      !operator ||
      (!only &&
        (this.groupBy() !== 'monitor' ||
          this.filtering() ||
          this.paged().page !== this.paged().pages))
    ) {
      return [];
    }
    const free = freeMonitors(
      this.store.users.items(),
      this.store.sections.items(),
      sector.id,
      operator.id,
    );
    const q = normalizeLabel(this.query());
    return only && q
      ? free.filter((m) => normalizeLabel(`${m.lastName} ${m.firstName}`).includes(q))
      : free;
  });

  protected readonly summary = computed(() => {
    const views = this.views();
    const sector = this.sector();
    const operator = this.operator();
    const free =
      sector && operator
        ? freeMonitors(
            this.store.users.items(),
            this.store.sections.items(),
            sector.id,
            operator.id,
          ).length
        : 0;
    const lotNumbers = new Set(this.lotNumbers());
    const unassigned = this.plantations().filter(
      (p) => !p.sectionId && p.stage !== 'DETRUITE' && lotNumbers.has(p.lot),
    ).length;
    return {
      sections: views.length,
      freeMonitors: free,
      unassigned,
      groups: views.reduce((sum, v) => sum + v.groups.length, 0),
    };
  });

  protected reasons(view: { id: string }): readonly string[] {
    const full = this.views().find((v) => v.id === view.id);
    return full ? matchReasons(full, this.query()).filter((r) => r !== 'Section') : [];
  }

  protected initials(name: string | null): string {
    return (name ?? '?')
      .split(' ')
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  protected ha(value: number): string {
    return formatDecimal(value);
  }

  // ---- recherche et filtres

  /** La touche « / » place le curseur dans la recherche (hors champ de saisie). */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const typing =
      !!target && (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable);
    if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      this.searchBox()?.nativeElement.focus();
    }
  }

  protected search(value: string): void {
    this.query.set(value);
    this.page.set(1);
  }

  protected setLot(lot: number | null): void {
    this.lot.set(lot);
    this.page.set(1);
  }

  protected toggleQuick(filter: QuickFilter): void {
    this.quick.set(this.quick() === filter ? 'none' : filter);
    this.page.set(1);
  }

  protected setGroupBy(by: GroupBy): void {
    this.groupBy.set(by);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.lot.set(null);
    this.quick.set('none');
    this.page.set(1);
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    this.villageRefusal.set('');
  }

  protected openFirst(event: Event): void {
    event.preventDefault();
    const first = this.filtered()[0];
    if (first) {
      this.select(first.id);
    }
  }

  // ---- sections, groupes

  protected editSection(id: string | null): void {
    const item = id ? (this.store.sections.items().find((s) => s.id === id) ?? null) : null;
    this.dialog
      .open(SectionDialog, {
        data: { item },
        injector: this.injector,
        panelClass: 'ui-drawer-panel',
        width: 'min(520px, 100vw)',
        height: '100%',
        maxHeight: '100vh',
        backdropClass: 'ui-dialog-backdrop',
      })
      .closed.subscribe(() => {
        if (!item) {
          const created = this.store.sections.items().at(-1);
          if (created) {
            this.select(created.id);
          }
        }
      });
  }

  protected openGroup(sectionId: string, item: Group | null): void {
    this.dialog.open(GroupDialog, {
      data: { item, sectionId },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  /** Remplace la liste des villages de la section ; le serveur refuse le retrait d'un village encore utilisé. */
  protected saveVillages(sectionId: string, villages: readonly string[]): void {
    const section = this.store.sections.items().find((s) => s.id === sectionId);
    if (!section) {
      return;
    }
    this.villageRefusal.set('');
    this.store.sections
      .save(section.id, {
        lotId: section.lotId,
        name: section.name,
        description: section.description,
        villages,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (error: unknown) => this.villageRefusal.set(toApiError(error).message),
      });
  }

  // ---- plantations

  /** Affecte les plantations choisies une par une : un refus n'empêche pas les suivantes et il est signalé. */
  protected assign(sectionId: string, chosen: readonly Plantation[]): void {
    this.assigning.set(true);
    concat(
      ...chosen.map((p) =>
        this.plantationsApi.assign(p.id, sectionId).pipe(
          map((saved) => ({ saved, error: null as string | null })),
          catchError((error: unknown) =>
            of({ saved: null, error: `${p.name || p.code} : ${toApiError(error).message}` }),
          ),
        ),
      ),
    )
      .pipe(toArray(), takeUntilDestroyed(this.destroyRef))
      .subscribe((outcomes) => {
        this.assigning.set(false);
        const done = outcomes.flatMap((o) => (o.saved ? [o.saved] : []));
        const failures = outcomes.flatMap((o) => (o.error ? [o.error] : []));
        this.replace(done);
        if (done.length > 0) {
          this.toast.show(
            `${done.length} plantation${done.length > 1 ? 's' : ''} affectée${done.length > 1 ? 's' : ''}.`,
            'success',
          );
        }
        if (failures.length > 0) {
          this.toast.show(
            `${failures.length} plantation${failures.length > 1 ? 's' : ''} non affectée${failures.length > 1 ? 's' : ''} — ${failures[0]}`,
            'error',
          );
        }
      });
  }

  protected unassign(plantation: Plantation): void {
    this.plantationsApi
      .assign(plantation.id, null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.replace([saved]);
          this.toast.show('Affectation retirée.', 'success');
        },
        error: (error: unknown) => this.toast.show(toApiError(error).message, 'error'),
      });
  }

  private replace(saved: readonly Plantation[]): void {
    const byId = new Map(saved.map((p) => [p.id, p]));
    this.plantations.update((list) => list.map((p) => byId.get(p.id) ?? p));
  }

  // ---- import des groupes (fichier CSV ou Excel)

  protected downloadTemplate(): void {
    this.downloading.set(true);
    try {
      downloadGroupTemplate(this.lots(), this.store.sections.items());
    } catch {
      this.toast.show("Le modèle n'a pas pu être généré. Réessayez.", 'error');
    } finally {
      this.downloading.set(false);
    }
  }

  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!TABLE_FILE_PATTERN.test(file.name)) {
      this.toast.show(TABLE_FILE_ERROR, 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      this.toast.show('Le fichier dépasse 5 Mo.', 'error');
      return;
    }
    try {
      const result = parseGroupRows(
        await readTableFile(file),
        this.lots(),
        this.store.sections.items(),
        this.store.users.items(),
        this.store.groups.items(),
      );
      const data: GroupsImportData = { fileName: file.name, result };
      this.dialog
        .open<readonly GroupImportItem[]>(GroupsImportDialog, {
          data,
          injector: this.injector,
          panelClass: 'ui-dialog-panel',
          width: 'min(640px, calc(100vw - 32px))',
          backdropClass: 'ui-dialog-backdrop',
        })
        .closed.subscribe((items) => {
          if (items && items.length > 0) {
            this.createGroups(items);
          }
        });
    } catch {
      this.toast.show("Ce fichier n'a pas pu être lu. Utilisez le modèle CSV.", 'error');
    }
  }

  private createGroups(items: readonly GroupImportItem[]): void {
    this.importing.set(true);
    concat(
      ...items.map((item) =>
        this.store.groups.save(null, item.input).pipe(
          map(() => null),
          catchError((error: unknown) => of(`Ligne ${item.row} : ${toApiError(error).message}`)),
        ),
      ),
    )
      .pipe(toArray())
      .subscribe((outcomes) => {
        this.importing.set(false);
        const failures = outcomes.filter((o): o is string => o !== null);
        const created = outcomes.length - failures.length;
        if (created > 0) {
          this.toast.show(
            `${created} groupe${created > 1 ? 's' : ''} créé${created > 1 ? 's' : ''}.`,
            'success',
          );
        }
        if (failures.length > 0) {
          this.toast.show(
            `${failures.length} groupe${failures.length > 1 ? 's' : ''} non créé${failures.length > 1 ? 's' : ''} — ${failures[0]}`,
            'error',
          );
        }
      });
  }
}
