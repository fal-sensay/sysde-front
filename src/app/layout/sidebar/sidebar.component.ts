import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '@core/auth/auth.service';
import { CurrentUser } from '@core/auth/current-user';
import { IconComponent } from '@shared/ui/icon/icon.component';

import { PendingReviewService } from '../../features/planning/state/pending-review.service';
import { NAV_ITEMS } from '../nav.config';

/** Navigation principale : marque, contexte, sections et profil. */
@Component({
  selector: 'sysde-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.collapsed]': 'collapsed()' },
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  /** Émis après un choix de section, pour refermer le tiroir sur mobile. */
  readonly navigated = output<void>();
  /** Barre réduite à ses icônes (bureau uniquement ; le tiroir mobile reste complet). */
  readonly collapsed = input(false);

  protected readonly currentUser = inject(CurrentUser);
  private readonly auth = inject(AuthService);
  private readonly review = inject(PendingReviewService);

  /** Éléments de planning en attente de décision, pour la pastille du chef secteur. */
  protected readonly pending = this.review.count;
  protected readonly secretary = this.currentUser.isSecretary;

  /**
   * Rattachement de l'utilisateur, selon son poste : secteur, lot et section quand il en a (le chef secteur n'a que
   * son secteur, un moniteur a aussi son lot et sa section). Vide pour un administrateur : la zone n'est alors pas affichée.
   */
  protected readonly assignment = computed(() => {
    const { sector, lot, section } = this.currentUser.user();
    return [
      ...(sector ? [{ label: 'Secteur', value: `${sector.code} · ${sector.name}` }] : []),
      ...(lot ? [{ label: 'Lot', value: `Lot ${lot.number}` }] : []),
      ...(section ? [{ label: 'Section', value: section.name }] : []),
    ];
  });

  /** Un administrateur voit toutes les sections ; le superviseur, Dashboard, Reporting et Carte ; les autres, celles qui ne leur sont pas réservées. */
  protected readonly items = computed(() =>
    NAV_ITEMS.filter((item) =>
      item.adminOnly
        ? this.currentUser.isAdministrator()
        : item.settingsOnly
          ? this.currentUser.canSettings()
          : item.planningOnly
            ? this.currentUser.canPlan()
            : item.tasksOnly && !this.currentUser.canTask()
              ? false
              : item.managersOnly
                ? this.currentUser.canReport()
                : true,
    ),
  );

  protected logout(): void {
    this.navigated.emit();
    this.auth.logout();
  }
}
