import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { CurrentUser } from '@core/auth/current-user';

import { DepartmentReportingPage } from './department-reporting.page';
import { NationalReportingPage } from './national-reporting.page';
import { SectorReportingPage } from './sector-reporting.page';

/** Chef secteur, secrétaire et contrôleur de saignée (CF et FS de ses lots) : activités de l'équipe ; chef de département : comparaison de ses secteurs ; administrateur et superviseur : comparaison des opérateurs.
 * Sans profil reconnu (déconnexion en cours), aucune page : sinon la vue nationale s'ouvrait un instant et ses appels refusés (401)
 * affichaient « session expirée ». */
@Component({
  selector: 'sysde-reporting-host',
  imports: [DepartmentReportingPage, NationalReportingPage, SectorReportingPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (
      currentUser.isSectorHead() || currentUser.isSecretary() || currentUser.isTappingController()
    ) {
      <sysde-sector-reporting-page />
    } @else if (currentUser.isDepartmentHead()) {
      <sysde-department-reporting-page />
    } @else if (currentUser.hasGlobalView()) {
      <sysde-national-reporting-page />
    }
  `,
})
export class ReportingHost {
  protected readonly currentUser = inject(CurrentUser);
}
