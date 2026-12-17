import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import { CurrentUser } from '@core/auth/current-user';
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
import { UserDialog } from './users.dialog';

@Component({
  selector: 'sysde-users-tab',
  imports: [ButtonComponent, CardComponent, DataTableComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card
      [subheading]="
        own() ? 'Comptes d’accès de ' + own()!.acronym + '.' : 'Comptes d’accès de votre organisme.'
      "
    >
      <ui-data-table
        [columns]="columns"
        [columnFilters]="true"
        [solidFilters]="true"
        [outlinedSearch]="true"
        [rows]="listing.rows()"
        [serverTotal]="listing.total()"
        [loading]="store.status() === 'loading' || listing.initialLoading()"
        (queryChange)="tableQuery.set($event)"
        caption="Liste des comptes utilisateur"
        [rowLabel]="rowLabel"
        searchPlaceholder="Rechercher un utilisateur…"
        emptyTitle="Aucun utilisateur"
        emptyDescription="Créez le premier compte utilisateur."
        (rowEdit)="open($event)"
      >
        <button
          tableActions
          ui-button
          variant="primary"
          type="button"
          [disabled]="!own()"
          (click)="open(null)"
        >
          <ui-icon name="plus" /> Nouveau compte
        </button>
      </ui-data-table>
    </ui-card>
  `,
})
export class UsersTab {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly currentUser = inject(CurrentUser);

  /** Organisme de l'utilisateur connecté (APROMAC ou FIRCA) : seul son personnel est géré ici. */
  protected readonly own = computed(() =>
    this.store.operatorByAcronym(this.currentUser.user().operator.acronym),
  );
  /** Page de comptes affichée : le serveur filtre et pagine (recherche, poste, statut). */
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
      const own = this.own();
      if (!query || !own) {
        return;
      }
      const active = query.filters['active'];
      const poste = (Object.keys(POSTE_LABEL) as Poste[]).find(
        (p) => POSTE_LABEL[p] === query.filters['poste'],
      );
      const matricule = query.filters['matricule'];
      const name = query.filters['name'];
      const email = query.filters['email'];
      untracked(() =>
        this.listing.load({
          q: query.q,
          operatorId: own.id,
          ...(poste ? { postes: [poste] } : {}),
          ...(active ? { active: active === 'Actif' } : {}),
          ...(matricule ? { matricule } : {}),
          ...(name ? { name } : {}),
          ...(email ? { email } : {}),
          page: query.page,
          size: query.size,
        }),
      );
    });
  }

  private readonly injector = inject(Injector);

  protected readonly rowLabel = (u: User) => `${u.firstName} ${u.lastName}`;
  protected readonly columns: readonly TableColumn<User>[] = [
    {
      id: 'matricule',
      filter: 'text',
      header: 'Matricule',
      text: (u) => u.matricule ?? '—',
      nowrap: true,
      width: '110px',
    },
    {
      id: 'name',
      filter: 'text',
      header: 'Nom',
      text: (u) => `${u.lastName} ${u.firstName}`,
      width: '28%',
    },
    {
      id: 'poste',
      filter: [POSTE_LABEL.SU],
      header: 'Poste',
      text: (u) => POSTE_LABEL[u.poste],
    },
    {
      id: 'email',
      filter: 'text',
      header: 'Email',
      text: (u) => u.email || '—',
    },
    {
      id: 'active',
      filter: ['Actif', 'Inactif'],
      header: 'Statut',
      text: (u) => (u.active ? 'Actif' : 'Inactif'),
      pill: (u) => ({ label: u.active ? 'Actif' : 'Inactif', tone: ACTIVE_TONE[`${u.active}`] }),
    },
  ];

  protected open(item: User | null): void {
    const ref = this.dialog.open(UserDialog, {
      data: { item },
      // Le store est fourni par la route : la fenêtre doit hériter de cet injecteur.
      injector: this.injector,
      // Panneau latéral qui s'encastre à droite de l'écran.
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
