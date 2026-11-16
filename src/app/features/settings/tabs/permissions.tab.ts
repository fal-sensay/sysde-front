import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';

import { PermissionsStore } from '../state/permissions.store';

/**
 * Droits par profil : une ligne par droit (voir ou faire), une colonne par profil. Profils, sections et droits viennent du back.
 * Les modifications restent locales jusqu'à « Enregistrer ».
 */
@Component({
  selector: 'sysde-permissions-tab',
  imports: [ButtonComponent, CardComponent, EmptyStateComponent, IconComponent, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './permissions.tab.html',
  styleUrl: './permissions.tab.scss',
})
export class PermissionsTab {
  protected readonly store = inject(PermissionsStore);

  protected readonly placeholderRows = [0, 1, 2, 3, 4, 5];

  constructor() {
    this.store.load();
  }

  protected toggle(profile: string, code: string): void {
    this.store.toggle(profile, code);
  }
}
