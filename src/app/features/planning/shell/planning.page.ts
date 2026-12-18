import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { TabNavComponent } from '@shared/ui/tab-nav/tab-nav.component';

import { SettingsStore } from '../../settings/state/settings.store';
import { planningTabsFor } from '../planning.access';
import { PlanningStore } from '../state/planning.store';
import { ReviewStore } from '../state/review.store';

/** Coque de l'écran Planning : choix de l'année, onglets et contenu de l'onglet actif. */
@Component({
  selector: 'sysde-planning-page',
  imports: [RouterOutlet, PageHeaderComponent, TabNavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--head-h.px]': 'headHeight()' },
  template: `
    <div #head class="head">
      <ui-page-header title="Planning" [subtitle]="subtitle()">
        <label class="year">
          <span>Année</span>
          <select
            class="ui-input"
            [value]="store.year()"
            [disabled]="store.dirty() || store.saving()"
            [title]="
              store.dirty() ? 'Enregistrez ou annulez vos modifications pour changer d’année.' : ''
            "
            (change)="changeYear($event)"
          >
            @for (year of years; track year) {
              <option [value]="year" [selected]="year === store.year()">{{ year }}</option>
            }
          </select>
        </label>
      </ui-page-header>
    </div>

    <ui-tab-nav [tabs]="tabs()" label="Sections du planning" />
    <router-outlet />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      --sticky-top: var(--app-bar-height, 0px);
      --tabs-height: 49px;
    }
    /* Grand écran : le titre reste figé sous la barre d'outils, les onglets se figent juste dessous. */
    @media (min-width: 1081px) {
      :host {
        --sticky-top: calc(var(--app-bar-height, 63px) + var(--head-h, 0px));
      }
      .head {
        position: sticky;
        top: var(--app-bar-height, 63px);
        z-index: 16;
        margin-inline: calc(var(--page-pad) * -1);
        margin-top: -12px;
        padding: 12px var(--page-pad) 0;
        background: var(--canvas);
      }
    }
    .year {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--ink-500);
    }
    .year .ui-input {
      width: 96px;
    }
    router-outlet {
      display: none;
    }
  `,
})
export class PlanningPage {
  protected readonly store = inject(PlanningStore);
  private readonly settings = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);

  private readonly review = inject(ReviewStore);

  protected readonly tabs = computed(() =>
    planningTabsFor({
      sectorHead: this.currentUser.isSectorHead(),
      secretary: this.currentUser.isSecretary(),
    }).map((tab) => {
      if (tab.path === 'validation') {
        return { ...tab, badge: this.review.pendingTotal() };
      }
      return tab.path === 'equipe'
        ? { ...tab, badge: this.review.todoTotal(), badgeLabel: 'à traiter' }
        : tab;
    }),
  );
  protected readonly subtitle = computed(() =>
    this.currentUser.isSecretary()
      ? 'Plannings annuels d’activités de votre secteur : saisie et import pour toute l’équipe.'
      : 'Planning annuel d’activités : élaboration puis validation.',
  );
  protected readonly years = (() => {
    const year = new Date().getFullYear();
    return [year - 1, year, year + 1];
  })();

  private readonly head = viewChild<ElementRef<HTMLElement>>('head');
  /** Hauteur du titre figé : les onglets (et les barres de tableau) se figent juste dessous. */
  protected readonly headHeight = signal(0);

  constructor() {
    effect((onCleanup) => {
      const el = this.head()?.nativeElement;
      if (!el) {
        return;
      }
      const observer = new ResizeObserver(() => this.headHeight.set(el.offsetHeight));
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });
    this.settings.load();
    // La secrétaire n'a pas de planning à elle : seule l'année est utilisée.
    if (!this.currentUser.isSecretary()) {
      this.store.load();
    }
    // Le chef secteur voit tout de suite, sur l'onglet Validation, combien d'éléments l'attendent.
    if (this.currentUser.isSectorHead()) {
      this.review.load();
    }
  }

  protected changeYear(event: Event): void {
    const year = Number((event.target as HTMLSelectElement).value);
    if (this.currentUser.isSecretary()) {
      this.store.year.set(year);
    } else {
      this.store.load(year);
    }
  }
}
