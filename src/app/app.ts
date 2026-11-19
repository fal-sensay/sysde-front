import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { InactivityService } from '@core/auth/inactivity.service';
import { ToastHostComponent } from '@shared/ui/toast-host/toast-host.component';

@Component({
  selector: 'sysde-root',
  imports: [RouterOutlet, ToastHostComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <router-outlet />
    <ui-toast-host />
  `,
})
export class App {
  constructor() {
    // Instancié dès le démarrage : surveille l'inactivité tant qu'une session est ouverte.
    inject(InactivityService);
  }
}
