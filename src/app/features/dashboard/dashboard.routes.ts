import type { Routes } from '@angular/router';

import { DashboardApi, DemoDashboardApi, HttpDashboardApi } from './data/dashboard.api';
import { APP_CONFIG } from '@core/config/app-config';
import { inject } from '@angular/core';
import { DashboardStore } from './state/dashboard.store';
import { DemoPlanningApi, HttpPlanningApi, PlanningApi } from '../planning/data/planning.api';
import { PlanningStore } from '../planning/state/planning.store';
import {
  DemoPlantationsApi,
  HttpPlantationsApi,
  PlantationsApi,
} from '../plantations/data/plantations.api';
import { DemoSettingsApi, HttpSettingsApi, SettingsApi } from '../settings/data/settings.api';
import { SettingsStore } from '../settings/state/settings.store';

export const DASHBOARD_ROUTES: Routes = [
  {
    path: '',
    title: 'Dashboard',
    providers: [
      DashboardStore,
      DemoDashboardApi,
      HttpDashboardApi,
      {
        provide: DashboardApi,
        useFactory: () =>
          inject(APP_CONFIG).useDemoData ? inject(DemoDashboardApi) : inject(HttpDashboardApi),
      },
      // Dashboards des collaborateurs : planning et référentiel des activités.
      SettingsStore,
      DemoSettingsApi,
      HttpSettingsApi,
      {
        provide: SettingsApi,
        useFactory: () =>
          inject(APP_CONFIG).useDemoData ? inject(DemoSettingsApi) : inject(HttpSettingsApi),
      },
      DemoPlanningApi,
      HttpPlanningApi,
      {
        provide: PlanningApi,
        useFactory: () =>
          inject(APP_CONFIG).useDemoData ? inject(DemoPlanningApi) : inject(HttpPlanningApi),
      },
      PlanningStore,
      // Carte « Plantations du secteur » du chef secteur.
      DemoPlantationsApi,
      HttpPlantationsApi,
      {
        provide: PlantationsApi,
        useFactory: () =>
          inject(APP_CONFIG).useDemoData ? inject(DemoPlantationsApi) : inject(HttpPlantationsApi),
      },
    ],
    loadComponent: () => import('./dashboard.host').then((m) => m.DashboardHost),
  },
];
