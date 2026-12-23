import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CurrentUser } from '@core/auth/current-user';

import { CHART_COLOR_VAR, type ChartTone } from '@shared/models/tone';
import { AreaChartComponent } from '@shared/ui/area-chart/area-chart.component';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DeadlineItemComponent } from '@shared/ui/deadline-item/deadline-item.component';
import { DonutComponent } from '@shared/ui/donut/donut.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { KpiCardComponent } from '@shared/ui/kpi-card/kpi-card.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';
import { formatPercentRounded } from '@shared/util/format';

import { PlanningProgressComponent } from './ui/planning-progress.component';
import { CategoryBreakdownComponent } from './ui/category-breakdown.component';
import { SectorProgramsComponent } from './ui/sector-programs.component';
import { SectorLatenessComponent } from './ui/sector-lateness.component';
import { SectorReviewComponent } from './ui/sector-review.component';
import { SectorAreasComponent } from './ui/sector-areas.component';
import { SectorPlantationsComponent } from './ui/sector-plantations.component';
import { PERIOD_OPTIONS, type PeriodId } from './data/dashboard.models';
import { DashboardStore } from './state/dashboard.store';

@Component({
  selector: 'sysde-dashboard-page',
  imports: [
    RouterLink,
    AreaChartComponent,
    ButtonComponent,
    CardComponent,
    DeadlineItemComponent,
    DonutComponent,
    EmptyStateComponent,
    IconComponent,
    KpiCardComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
    PlanningProgressComponent,
    CategoryBreakdownComponent,
    SectorLatenessComponent,
    SectorProgramsComponent,
    SectorAreasComponent,
    SectorPlantationsComponent,
    SectorReviewComponent,
    SkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  protected readonly store = inject(DashboardStore);
  protected readonly currentUser = inject(CurrentUser);
  protected readonly periods = PERIOD_OPTIONS;
  protected readonly skeletons = [0, 1, 2, 3];
  protected readonly formatPercentRounded = formatPercentRounded;
  protected readonly colorOf = (tone: ChartTone): string => CHART_COLOR_VAR[tone];

  constructor() {
    this.store.load();
  }

  /** Retour sur la fenêtre ou sur l'onglet du navigateur : les chiffres sont relus (activités faites entre-temps). */
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  protected onReturn(): void {
    if (document.visibilityState === 'visible') {
      this.store.refresh();
    }
  }

  protected onPeriodChange(value: string): void {
    this.store.setPeriod(value as PeriodId);
  }
}
