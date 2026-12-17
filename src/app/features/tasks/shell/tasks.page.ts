import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { TabNavComponent } from '@shared/ui/tab-nav/tab-nav.component';

import { SettingsStore } from '../../settings/state/settings.store';
import { tasksTabsFor } from '../tasks.access';

/** Coque de l'écran Tâches : onglets + contenu de l'onglet actif. */
@Component({
  selector: 'sysde-tasks-page',
  imports: [
    RouterOutlet,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    PageHeaderComponent,
    TabNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header
      title="Tâches"
      subtitle="Comptes de votre organisme et personnel des opérateurs d’encadrement."
    />

    <ui-tab-nav [tabs]="tabs()" label="Sections des tâches" />

    @if (store.status() === 'error') {
      <ui-card>
        <ui-empty-state
          icon="alert"
          tone="red"
          title="Chargement impossible"
          [description]="store.error()"
        >
          <button ui-button variant="primary" type="button" (click)="store.load()">
            Réessayer
          </button>
        </ui-empty-state>
      </ui-card>
    } @else {
      <router-outlet />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      --sticky-top: var(--app-bar-height, 0px);
      --tabs-height: 49px;
    }

    // Le <router-outlet> n'est qu'un repère : sans cela il compte comme un élément de la colonne
    // et double l'espace entre les onglets et le contenu.
    router-outlet {
      display: none;
    }

    // Apparition en cascade au chargement (comme le Reporting) : titre, onglets, puis l'onglet ouvert.
    ui-page-header,
    ui-tab-nav,
    ui-card,
    :host ::ng-deep router-outlet ~ * {
      animation: rise-in 0.5s var(--ease) backwards;
    }
    ui-tab-nav {
      animation-delay: 80ms;
    }
    ui-card,
    :host ::ng-deep router-outlet ~ * {
      animation-delay: 160ms;
    }
    @keyframes rise-in {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      ui-page-header,
      ui-tab-nav,
      ui-card,
      :host ::ng-deep router-outlet ~ * {
        animation: none;
      }
    }
  `,
})
export class TasksPage {
  protected readonly store = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);
  protected readonly tabs = computed(() =>
    tasksTabsFor({
      administrator: this.currentUser.isAdministrator(),
      departmentHead: this.currentUser.isDepartmentHead(),
      sectorHead: this.currentUser.isSectorHead(),
    }),
  );

  constructor() {
    this.store.load();
  }
}
