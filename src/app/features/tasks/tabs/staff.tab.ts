import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import {
  DataTableComponent,
  type TableColumn,
  type TableQuery,
} from '@shared/ui/data-table/data-table.component';
import { IconComponent } from '@shared/ui/icon/icon.component';

import { SettingsApi } from '../../settings/data/settings.api';
import { ACTIVE_TONE, POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste, User } from '../../settings/data/settings.models';
import { SettingsStore } from '../../settings/state/settings.store';
import { UsersListing } from '../../settings/state/users-listing';
import { StaffDialog } from './staff.dialog';
import { STAFF_CONFIG, type StaffKind } from './staff.config';
import { createStaffScope } from './staff.scope';

/** Poste (code) correspondant à un libellé choisi dans le filtre de la colonne Poste. */
function posteOfLabel(label: string | undefined): Poste | undefined {
  return (Object.keys(POSTE_LABEL) as Poste[]).find((p) => POSTE_LABEL[p] === label);
}

/**
 * Liste du personnel d'un opérateur technique. Un même composant sert les trois onglets
 * (chef département, chef secteur, collaborateur) ; la catégorie vient des données de la route.
 */
@Component({
  selector: 'sysde-staff-tab',
  imports: [ButtonComponent, CardComponent, DataTableComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card [subheading]="config().subheading">
      <ui-data-table
        [columns]="columns()"
        [rows]="listing.rows()"
        [serverTotal]="listing.total()"
        [loading]="store.status() === 'loading' || listing.initialLoading()"
        (queryChange)="tableQuery.set($event)"
        [columnFilters]="true"
        [solidFilters]="true"
        [outlinedSearch]="true"
        [caption]="'Liste : ' + config().heading"
        [rowLabel]="rowLabel"
        [searchPlaceholder]="'Rechercher : ' + config().singular + '…'"
        [emptyTitle]="'Aucun ' + config().singular"
        [emptyDescription]="'Créez le premier ' + config().singular + '.'"
        (rowEdit)="open($event)"
      >
        <button tableActions ui-button variant="primary" type="button" (click)="open(null)">
          <ui-icon name="plus" /> {{ config().newLabel }}
        </button>
      </ui-data-table>
    </ui-card>
  `,
})
export class StaffTab {
  readonly kind = input.required<StaffKind>();

  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  private readonly auth = inject(AuthService);
  private readonly scope = createStaffScope();
  protected readonly config = computed(() => STAFF_CONFIG[this.kind()]);

  /** Page de personnel affichée : le serveur filtre et pagine (recherche, poste, opérateur, statut). */
  protected readonly listing = new UsersListing(
    inject(SettingsApi).users,
    inject(ToastService),
    inject(DestroyRef),
    (users) => this.store.users.merge(users),
  );
  protected readonly tableQuery = signal<TableQuery | null>(null);

  constructor() {
    effect(() => {
      const query = this.tableQuery();
      const { postes } = this.config();
      const { restricted, operator } = this.scope;
      // Session fermée (déconnexion en cours) : le profil n'est plus connu, donc le périmètre non plus ; rien n'est demandé, sinon
      // la liste partirait sans limite ni jeton et serait refusée (401).
      if (!this.auth.isAuthenticated()) {
        return;
      }
      // Tant que le périmètre n'est pas connu, rien n'est demandé.
      if (!query || (restricted() && !operator())) {
        return;
      }
      const filteredPoste = posteOfLabel(query.filters['poste']);
      const active = query.filters['active'];
      const filteredOperator = query.filters['operator'];
      const matricule = query.filters['matricule'];
      const name = query.filters['name'];
      const sectorId = query.filters['sector']
        ? this.store.sectors().find((x) => this.store.sectorLabel(x.id) === query.filters['sector'])
            ?.id
        : undefined;
      const lot = Number.parseInt(query.filters['lot'] ?? '', 10);
      const section = query.filters['section'];
      const email = query.filters['email'];
      const operatorId = restricted()
        ? operator()?.id
        : filteredOperator
          ? this.store.operators.items().find((o) => o.acronym === filteredOperator)?.id
          : undefined;
      untracked(() =>
        this.listing.load({
          q: query.q,
          postes: filteredPoste && postes.includes(filteredPoste) ? [filteredPoste] : postes,
          ...(operatorId ? { operatorId } : {}),
          ...(active ? { active: active === 'Actif' } : {}),
          ...(matricule ? { matricule } : {}),
          ...(name ? { name } : {}),
          ...(email ? { email } : {}),
          ...(sectorId ? { sectorId } : {}),
          ...(Number.isNaN(lot) ? {} : { lot }),
          ...(section ? { section } : {}),
          page: query.page,
          size: query.size,
        }),
      );
    });
  }

  protected readonly rowLabel = (u: User) => `${u.firstName} ${u.lastName}`;

  protected readonly columns = computed<readonly TableColumn<User>[]>(() => {
    const { postes, sector, assignment, showMatricule } = this.config();
    // Un chef secteur ne voit que son opérateur et son secteur : ces colonnes seraient constantes.
    const fixedScope = this.scope.isSectorHead();
    // Chef département et chef secteur : l'adresse a sa propre colonne (elle n'est plus sous le nom).
    const withEmail = this.kind() !== 'collaborateur';
    const collaborator = this.kind() === 'collaborateur';
    const narrow = this.kind() === 'chef-secteur' || this.kind() === 'chef-departement';
    const name: TableColumn<User> = {
      id: 'name',
      filter: 'text',
      header: 'Nom',
      text: (u) => `${u.lastName} ${u.firstName}`,
      // Matricule, opérateur et lot étroits : le nom prend la place.
      ...(narrow || collaborator ? { width: '30%' } : {}),
    };
    const email: TableColumn<User> = {
      id: 'email',
      filter: 'text',
      header: 'Email',
      text: (u) => u.email || '—',
    };
    const matricule: TableColumn<User> = {
      id: 'matricule',
      filter: 'text',
      header: 'Matricule',
      text: (u) => u.matricule ?? '—',
      nowrap: true,
      ...(narrow ? { width: '110px' } : collaborator ? { width: '120px' } : {}),
    };
    const operator: TableColumn<User> = {
      id: 'operator',
      // Acronymes des opérateurs techniques seulement : un organisme (FIRCA, APROMAC) n'a pas ce personnel.
      filter: this.store.operators
        .items()
        .filter((o) => o.type === 'TECHNIQUE')
        .map((o) => o.acronym)
        .sort((a, b) => a.localeCompare(b, 'fr')),
      header: 'Opérateur',
      ...(this.kind() === 'chef-departement' ? { width: '120px' } : {}),
      text: (u) => this.store.operatorLabel(u.operatorId),
    };
    const poste: TableColumn<User> = {
      id: 'poste',
      width: '200px',
      filter: postes.map((p) => POSTE_LABEL[p]),
      header: 'Poste',
      text: (u) => POSTE_LABEL[u.poste],
    };
    const sectorColumn: TableColumn<User> = {
      id: 'sector',
      filter: this.store.sectors().map((x) => this.store.sectorLabel(x.id)),
      header: 'Secteur',
      text: (u) => (u.sectorId ? this.store.sectorLabel(u.sectorId) : '—'),
    };
    const lot: TableColumn<User> = {
      id: 'lot',
      filter: 'text',
      header: 'Lot',
      text: (u) => (u.lot === undefined ? '—' : `Lot ${u.lot}`),
      nowrap: true,
      ...(collaborator ? { width: '90px' } : {}),
    };
    const section: TableColumn<User> = {
      id: 'section',
      filter: 'text',
      header: 'Section',
      text: (u) => u.section || '—',
      width: '200px',
    };
    const active: TableColumn<User> = {
      id: 'active',
      filter: ['Actif', 'Inactif'],
      header: 'Statut',
      width: '90px',
      text: (u) => (u.active ? 'Actif' : 'Inactif'),
      pill: (u) => ({ label: u.active ? 'Actif' : 'Inactif', tone: ACTIVE_TONE[`${u.active}`] }),
    };

    if (assignment) {
      // Matricule, Nom, Poste, Lot, Section, Statut ; l'opérateur et le secteur ne s'ajoutent
      // que pour ceux qui voient plusieurs opérateurs ou secteurs.
      return [
        matricule,
        name,
        poste,
        ...(withEmail ? [email] : []),
        ...(fixedScope ? [] : [operator, sectorColumn]),
        lot,
        section,
        active,
      ];
    }
    return [
      ...(showMatricule ? [matricule] : []),
      name,
      // Un chef de département ne voit que son opérateur : la colonne serait constante.
      ...(this.scope.restricted() ? [] : [operator]),
      ...(withEmail ? [email] : []),
      ...(postes.length > 1 ? [poste] : []),
      ...(sector !== 'none' ? [sectorColumn] : []),
      active,
    ];
  });

  protected open(item: User | null): void {
    const ref = this.dialog.open(StaffDialog, {
      data: { item, kind: this.kind() },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
    // Une création ou une modification change la page affichée : on la relit.
    ref.closed.subscribe(() => this.listing.reload());
  }
}
