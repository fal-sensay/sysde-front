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

import { forkJoin, map, of, type Observable } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { todayIso } from '@shared/util/dates';
import { formatDate } from '@shared/util/format';
import { PDF_MIME } from '@shared/util/pdf';
import { loadMontserrat } from '@shared/util/pdf-fonts/montserrat';
import { downloadBytes } from '@shared/util/xlsx';

import {
  buildAnalysisView,
  buildDepartmentView,
  pointsBetween,
  rateOf,
  tallyOf,
  type AnalysisView,
} from './data/department-analysis';
import type { DepartmentAnalysis } from './data/department-analysis.models';
import { buildAnalysisPdf } from './data/department-analysis.pdf';
import { ReportingApi, monthsUntil } from './data/reporting.api';
import type { DepartmentReport } from './data/synthesis';
import {
  DepartmentAnalysisComponent,
  type AnalysisDelta,
} from './ui/department-analysis.component';

const MONTH_NAMES = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];
const ALL = 'ALL';
const monthName = (month: string): string => MONTH_NAMES[Number(month.slice(5)) - 1]!;
const previousMonthOf = (month: string): string | null => {
  const m = Number(month.slice(5));
  return m > 1 ? `${month.slice(0, 5)}${String(m - 1).padStart(2, '0')}` : null;
};

/** Les activités d'un secteur pour le mois choisi et le mois précédent (écart du taux). */
interface SectorLoad {
  readonly id: string;
  readonly label: string;
  readonly current: DepartmentAnalysis;
  readonly previous: DepartmentAnalysis | null;
}

/**
 * Reporting du chef de département : le même tableau de bord pour tout son département (taux par secteur) ou pour un secteur
 * (taux par lot, filtre de lot), avec export PDF.
 */
@Component({
  selector: 'sysde-department-reporting-page',
  imports: [
    ButtonComponent,
    CardComponent,
    DepartmentAnalysisComponent,
    IconComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--head-h.px]': 'headHeight()' },
  templateUrl: './department-reporting.page.html',
  styleUrl: './department-reporting.page.scss',
})
export class DepartmentReportingPage {
  private readonly api = inject(ReportingApi);
  private readonly toast = inject(ToastService);
  private readonly currentUser = inject(CurrentUser);
  private readonly report = signal<DepartmentReport>({
    today: todayIso(new Date()),
    sectors: [],
    months: {},
  });
  private readonly year = computed(() => this.report().today.slice(0, 4));

  protected readonly loading = signal(true);
  protected readonly month = signal(this.report().today.slice(0, 7));
  protected readonly sector = signal(ALL);
  protected readonly ALL = ALL;
  /** Lot choisi du secteur, `null` pour tous les lots. */
  protected readonly lot = signal<number | null>(null);
  protected readonly analysisLoading = signal(false);
  private readonly loaded = signal<readonly SectorLoad[] | null>(null);

  protected readonly monthOptions = computed(() =>
    [...monthsUntil(this.report().today)]
      .reverse()
      .map((m) => ({ value: m, label: `${monthName(m)} ${this.year()}` })),
  );
  protected readonly sectorOptions = computed(() => [
    { value: ALL, label: 'Tous les secteurs' },
    ...this.report().sectors.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })),
  ]);

  protected readonly periodLabel = computed(() => `${monthName(this.month())} ${this.year()}`);

  private readonly head = viewChild<ElementRef<HTMLElement>>('head');
  /** Hauteur du bloc titre figé : les quatre chiffres se figent juste dessous. */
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
    // Les activités du secteur choisi, ou de tous les secteurs du département, pour le mois choisi et le précédent.
    effect((onCleanup) => {
      const choice = this.sector();
      const month = this.month();
      const sectors = this.report().sectors.filter((s) => choice === ALL || s.id === choice);
      if (this.loading() || sectors.length === 0) {
        this.loaded.set(null);
        return;
      }
      this.analysisLoading.set(true);
      const before = previousMonthOf(month);
      const requests: Observable<SectorLoad>[] = sectors.map((s) =>
        forkJoin({
          current: this.api.departmentAnalysis(s.id, month),
          previous: before ? this.api.departmentAnalysis(s.id, before) : of(null),
        }).pipe(map((r) => ({ id: s.id, label: `${s.code} · ${s.name}`, ...r }))),
      );
      const sub = forkJoin(requests).subscribe({
        next: (items) => {
          this.loaded.set(items);
          this.analysisLoading.set(false);
        },
        error: (error: unknown) => {
          this.loaded.set(null);
          this.analysisLoading.set(false);
          this.toast.show(toApiError(error).message, 'error');
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    this.api.department().subscribe({
      next: (report) => {
        this.report.set(report);
        this.month.set(report.today.slice(0, 7));
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.toast.show(toApiError(error).message, 'error');
      },
    });
  }

  protected readonly analysisView = computed<AnalysisView | null>(() => {
    const items = this.loaded();
    if (!items) {
      return null;
    }
    return this.sector() === ALL
      ? buildDepartmentView(items.map((i) => ({ id: i.id, label: i.label, analysis: i.current })))
      : items[0]
        ? buildAnalysisView(items[0].current, this.lot())
        : null;
  });

  protected readonly selectedSector = computed(() =>
    this.report().sectors.find((s) => s.id === this.sector()),
  );
  protected readonly sectorLabel = computed(() => {
    const s = this.selectedSector();
    return s ? `Secteur ${s.code} · ${s.name}` : 'Tous les secteurs';
  });
  protected readonly lotLabel = computed(() =>
    this.sector() === ALL ? '' : this.lot() === null ? 'Tous les lots' : `Lot ${this.lot()}`,
  );
  protected readonly scope = computed(() =>
    this.lotLabel()
      ? `${this.sectorLabel()} · ${this.lotLabel().toLowerCase()}`
      : this.sectorLabel(),
  );

  protected readonly subtitle = computed(() =>
    this.sector() === ALL
      ? `Tous vos secteurs — ${this.periodLabel().toLowerCase()}.`
      : `${this.scope()} — ${this.periodLabel().toLowerCase()}.`,
  );

  protected readonly lotValue = computed(() => (this.lot() === null ? ALL : String(this.lot())));
  protected readonly lotOptions = computed(() => [
    { value: ALL, label: 'Tous les lots du secteur', dividerAfter: true },
    ...(this.analysisView()?.lots ?? []).map((n) => ({ value: String(n), label: `Lot ${n}` })),
  ]);

  /** Écart du taux : à l'ensemble quand un lot est choisi, au mois précédent sinon. */
  protected readonly analysisDelta = computed<AnalysisDelta | null>(() => {
    const view = this.analysisView();
    if (!view) {
      return null;
    }
    if (view.lot !== null) {
      const points = pointsBetween(view.rate, view.sectorRate);
      return points === null || view.sectorRate === null
        ? null
        : {
            points,
            text: `${points < 0 ? 'sous le' : 'au-dessus du'} taux du secteur (${Math.round(view.sectorRate * 100)} %)`,
          };
    }
    const before = previousMonthOf(this.month());
    const previous = (this.loaded() ?? []).flatMap((i) => (i.previous ? i.previous.cells : []));
    if (!before || previous.length === 0) {
      return null;
    }
    const points = pointsBetween(view.rate, rateOf(tallyOf(previous)));
    return points === null
      ? null
      : { points, text: `par rapport à ${monthName(before).toLowerCase()}` };
  });

  protected chooseSector(value: string): void {
    this.sector.set(value);
    this.lot.set(null);
  }

  protected chooseLot(value: string): void {
    this.lot.set(value === ALL ? null : Number(value));
  }

  /** Clic sur une ligne de comparaison : un lot dans un secteur, un secteur pour tout le département. */
  protected chooseUnit(key: string): void {
    if (this.sector() === ALL) {
      this.chooseSector(key);
    } else {
      this.chooseLot(key);
    }
  }

  /** PDF de ce qui est affiché : le secteur choisi ou tout le département, cartes et graphiques tracés en vectoriel. */
  protected async exportPdf(): Promise<void> {
    const view = this.analysisView();
    if (!view) {
      this.toast.show('Les activités ne sont pas encore chargées.', 'error');
      return;
    }
    const fonts = await loadMontserrat();
    const bytes = buildAnalysisPdf(
      view,
      {
        sector: this.sectorLabel(),
        lotLabel: this.lotLabel(),
        period: this.periodLabel(),
        operator: this.currentUser.user().operator.acronym,
        generatedOn: formatDate(todayIso(new Date())),
        delta: this.analysisDelta(),
      },
      fonts,
    );
    const sector = this.selectedSector();
    const lot = this.lot() === null ? 'tous-lots' : `lot-${this.lot()}`;
    const name = sector
      ? `reporting-${sector.code}-${lot}-${this.month()}.pdf`
      : `reporting-departement-${this.month()}.pdf`;
    downloadBytes(bytes, name, PDF_MIME);
    this.toast.show('Le PDF est prêt.', 'success');
  }
}
