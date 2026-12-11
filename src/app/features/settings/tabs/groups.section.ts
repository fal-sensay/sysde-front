import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';
import { catchError, concat, map, of, toArray } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { IconComponent } from '@shared/ui/icon/icon.component';

import { downloadGroupTemplate } from '../data/groups.excel';
import { parseGroupRows, type GroupImportItem } from '../data/groups.import';
import type { Group } from '../data/settings.models';
import { monitorsOf } from '../data/settings.rules';
import { SettingsStore } from '../state/settings.store';
import { GroupDialog } from './groups.dialog';
import { GroupsImportDialog, type GroupsImportData } from './groups-import.dialog';
import { PerimeterNote } from './perimeter-note';
import { ownLots } from './sections.section';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Groupes de vulgarisation des lots du secteur, gérés par le chef secteur. */
@Component({
  selector: 'sysde-groups-section',
  imports: [ButtonComponent, CardComponent, DataTableComponent, IconComponent, PerimeterNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .table-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .file {
      display: none;
    }
  `,
  template: `
    <ui-card heading="Groupes" subheading="Groupes de vulgarisation, chacun géré par un moniteur.">
      <sysde-perimeter-note [numbers]="lotNumbers()" />
      <ui-data-table
        [columns]="columns()"
        [columnFilters]="true"
        [rows]="rows()"
        [loading]="store.status() === 'loading'"
        caption="Liste des groupes"
        [rowLabel]="rowLabel"
        [solidFilters]="true"
        [outlinedSearch]="true"
        searchPlaceholder="Rechercher un groupe, un village…"
        emptyTitle="Aucun groupe"
        emptyDescription="Créez d’abord une section, puis son premier groupe de vulgarisation."
        (rowEdit)="open($event)"
      >
        <div tableActions class="table-actions">
          <button
            ui-button
            variant="secondary"
            type="button"
            [loading]="downloading()"
            (click)="downloadTemplate()"
          >
            <ui-icon name="download" /> Modèle Excel
          </button>
          <button
            ui-button
            variant="secondary"
            type="button"
            [disabled]="importing()"
            (click)="file.click()"
          >
            <ui-icon name="upload" /> Importer des groupes
          </button>
          <input
            #file
            type="file"
            class="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label="Choisir un fichier Excel de groupes"
            tabindex="-1"
            (change)="onFile($event)"
          />
          <button ui-button variant="primary" type="button" (click)="open(null)">
            <ui-icon name="plus" /> Nouveau groupe
          </button>
        </div>
      </ui-data-table>
    </ui-card>
  `,
})
export class GroupsSection {
  protected readonly store = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);

  protected readonly downloading = signal(false);
  protected readonly importing = signal(false);

  constructor() {
    // Les moniteurs (nom affiché dans la liste, choix dans le formulaire) se lisent à part de la liste des comptes.
    this.store.loadMonitors();
  }

  protected readonly lotNumbers = computed(() =>
    ownLots(this.store, this.currentUser).map((l) => l.number),
  );

  private readonly lotIds = computed(
    () => new Set(ownLots(this.store, this.currentUser).map((l) => l.id)),
  );

  protected readonly rows = computed(() =>
    this.store.groups
      .items()
      .filter((g) => this.lotIds().has(g.lotId))
      .sort(
        (a, b) =>
          this.store.lotLabel(a.lotId).localeCompare(this.store.lotLabel(b.lotId), 'fr') ||
          this.store
            .sectionName(a.sectionId)
            .localeCompare(this.store.sectionName(b.sectionId), 'fr') ||
          a.name.localeCompare(b.name, 'fr'),
      ),
  );

  protected readonly rowLabel = (g: Group) => `groupe ${g.name}`;

  protected readonly columns = computed<readonly TableColumn<Group>[]>(() => {
    const distinct = (text: (g: Group) => string) => [...new Set(this.rows().map(text))];
    const lot = (g: Group) => this.store.lotLabel(g.lotId);
    const section = (g: Group) => this.store.sectionName(g.sectionId);
    const monitor = (g: Group) => this.store.userName(g.monitorId);
    return [
      { id: 'lot', header: 'Lot', text: lot, filter: distinct(lot) },
      { id: 'section', header: 'Section', text: section, filter: distinct(section) },
      { id: 'name', header: 'Groupe', text: (g) => g.name, filter: 'text' },
      { id: 'village', header: 'Village', text: (g) => g.village || '—', filter: 'text' },
      { id: 'delegate', header: 'Délégué', text: (g) => g.delegate || '—', filter: 'text' },
      { id: 'monitor', header: 'Moniteur', text: monitor, filter: distinct(monitor) },
    ];
  });

  /** Moniteurs actifs de l'opérateur du chef secteur dans son secteur : ceux qu'un groupe peut avoir. */
  private monitors() {
    const user = this.currentUser.user();
    const sector = this.store.sectors().find((s) => s.code === user.sector?.code);
    const operator = this.store.operatorByAcronym(user.operator.acronym);
    return sector && operator ? monitorsOf(this.store.users.items(), sector.id, operator.id) : [];
  }

  protected async downloadTemplate(): Promise<void> {
    this.downloading.set(true);
    try {
      const lots = ownLots(this.store, this.currentUser);
      await downloadGroupTemplate(lots, this.store.sections.items(), this.monitors());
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
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.toast.show('Choisissez un fichier Excel au format .xlsx.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      this.toast.show('Le fichier dépasse 5 Mo.', 'error');
      return;
    }
    try {
      const { readPlanFile } = await import('../../planning/data/planning.excel');
      const result = parseGroupRows(
        await readPlanFile(file),
        ownLots(this.store, this.currentUser),
        this.store.sections.items(),
        this.monitors(),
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
            this.create(items);
          }
        });
    } catch {
      this.toast.show(
        "Ce fichier n'a pas pu être lu. Utilisez le modèle Excel au format .xlsx.",
        'error',
      );
    }
  }

  /** Crée les groupes un par un : un refus du serveur n'empêche pas les suivants, et il est signalé avec sa ligne. */
  private create(items: readonly GroupImportItem[]): void {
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

  protected open(item: Group | null): void {
    this.dialog.open(GroupDialog, {
      data: { item },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }
}
