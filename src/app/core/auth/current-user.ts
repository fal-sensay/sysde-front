import { Injectable, computed, inject } from '@angular/core';

import { canPlan, canTask, dashboardKind } from './access';
import { AuthService } from './auth.service';

export interface SessionUser {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly role: string;
  /** Administrateur (APROMAC, FIRCA) : accède à toutes les sections de l'application. */
  readonly administrator: boolean;
  /** Code du poste (CD, CS, SU…), absent pour un administrateur sans poste. */
  readonly poste?: string;
  /** Opérateur (organisation) auquel appartient l'utilisateur. */
  readonly operator: { readonly acronym: string; readonly name: string };
  /** Secteur de rattachement, s'il en a un (absent pour les administrateurs). */
  readonly sector?: { readonly code: string; readonly name: string };
  /** Lot de rattachement (numéro), si l'utilisateur en a un. */
  readonly lot?: { readonly number: number };
  /** Section de rattachement (poste MO), si l'utilisateur en a une. */
  readonly section?: { readonly name: string };
}

const ANONYMOUS: SessionUser = {
  firstName: '',
  lastName: '',
  email: '',
  role: '',
  administrator: false,
  operator: { acronym: '', name: '' },
};

/** Utilisateur connecté, tel que renvoyé par le back à la connexion. */
@Injectable({ providedIn: 'root' })
export class CurrentUser {
  private readonly auth = inject(AuthService);

  readonly user = computed(() => this.auth.session()?.user ?? ANONYMOUS);
  readonly isAdministrator = computed(() => this.user().administrator);
  /** Chef de département : gère les chefs secteur de son opérateur. */
  /** Chef secteur : gère les collaborateurs de son secteur. */
  readonly isSectorHead = computed(() => !this.user().administrator && this.user().poste === 'CS');
  /** Secrétaire : consulte les plannings de son secteur, sans en élaborer. */
  readonly isSecretary = computed(() => !this.user().administrator && this.user().poste === 'SE');
  readonly isDepartmentHead = computed(
    () => !this.user().administrator && this.user().poste === 'CD',
  );
  /** Superviseur (SU) : même vue nationale que l'administrateur, limitée au Dashboard, au Reporting et à la Carte. */
  readonly isSupervisor = computed(() => !this.user().administrator && this.user().poste === 'SU');
  /** Voit les données de tous les opérateurs : administrateur ou superviseur. */
  readonly hasGlobalView = computed(() => this.isAdministrator() || this.isSupervisor());
  /** Contrôleur de saignée (CF) : suit les contrôleurs et formateurs de ses lots. */
  readonly isTappingController = computed(
    () => !this.user().administrator && this.user().poste === 'CF',
  );
  /** Contrôleur ordinaire (CO). */
  readonly isOrdinaryController = computed(
    () => !this.user().administrator && this.user().poste === 'CO',
  );
  /** Équipe spéciale (ES) : affectée à un secteur entier. */
  readonly isSpecialTeam = computed(() => !this.user().administrator && this.user().poste === 'ES');
  /** Formateur (FS). */
  readonly isTrainer = computed(() => !this.user().administrator && this.user().poste === 'FS');
  /** Moniteur (MO). */
  readonly isMonitor = computed(() => !this.user().administrator && this.user().poste === 'MO');
  /** Affecté à des sections (contrôleur ordinaire, moniteur) : ne voit des plantations que celles de ses sections. */
  readonly isSectionScoped = computed(() => this.isOrdinaryController() || this.isMonitor());
  /** Reporting : vue nationale (administrateur, superviseur), chef de département, chef secteur, secrétaire, contrôleur de saignée (reporting de ses lots) et contrôleur ordinaire (reporting de ses sections). */
  readonly canReport = computed(
    () =>
      this.hasGlobalView() ||
      this.isDepartmentHead() ||
      this.isSectorHead() ||
      this.isSecretary() ||
      this.isTappingController() ||
      this.isOrdinaryController(),
  );
  /** Paramètres : administrateurs (tout) et chefs secteur (sections de leur secteur seulement). */
  readonly canSettings = computed(() => this.isAdministrator() || this.isSectorHead());
  /** Planning : postes CS, CF, CO, FS, MO et ES. */
  readonly canTask = computed(() => canTask(this.user()));
  readonly dashboardKind = computed(() => dashboardKind(this.user()));
  readonly canPlan = computed(() => canPlan(this.user()));
  readonly fullName = computed(() => `${this.user().firstName} ${this.user().lastName}`.trim());

  /** Libellé de rattachement : « Secteur S01 · Aboisso », ou vide sans secteur. */
  readonly sectorLabel = computed(() => {
    const sector = this.user().sector;
    return sector ? `Secteur ${sector.code} · ${sector.name}` : '';
  });
  readonly initials = computed(() =>
    `${this.user().firstName.charAt(0)}${this.user().lastName.charAt(0)}`.toUpperCase(),
  );
}
