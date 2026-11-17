import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import { todayIso } from '@shared/util/dates';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import { formatDate, formatPercentRounded } from '@shared/util/format';

import {
  byCategory,
  byCollaborator,
  countAnomaly,
  inMonth,
  monthlySeries,
  pointsBetween,
  previousMonth,
  progressOf,
  summarize,
  type CollaboratorRow,
} from './data/sector-report.calculations';
import { ReportingApi, monthsUntil } from './data/reporting.api';
import {
  ANOMALY_LABEL,
  CATEGORY_LABEL,
  PROGRESS_LABEL,
  PROGRESS_TONE,
  type SectorReportData,
} from './data/sector-report.models';
import { toCsv } from './data/reporting.calculations';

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
const SHORT = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];
const EMPTY: SectorReportData = {
  today: todayIso(new Date()),
  collaborators: [],
  activities: [],
  sync: { lastSync: '—', total: 0, upToDate: 0, stale: [] },
};
const ALL_POSTES = 'ALL';

const monthName = (month: string): string => MONTH_NAMES[Number(month.slice(5)) - 1]!;

interface Todo {
  readonly tone: 'red' | 'amber';
  readonly text: string;
}

/** Synthèse du reporting du chef secteur : activités de ses collaborateurs remontées du mobile. */
@Component({
  selector: 'sysde-sector-reporting-page',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    IconComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
    StatusPillComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sector-reporting.page.html',
  styleUrl: './sector-reporting.page.scss',
})
export class SectorReportingPage {
  private readonly api = inject(ReportingApi);
  private readonly toast = inject(ToastService);
  private readonly report = signal<SectorReportData>(EMPTY);
  private readonly today = computed(() => this.report().today);
  private readonly year = computed(() => this.today().slice(0, 4));
  private readonly months = computed(() => monthsUntil(this.today()));

  protected readonly loading = signal(true);
  protected readonly month = signal(this.today().slice(0, 7));
  protected readonly poste = signal(ALL_POSTES);
  protected readonly sync = computed(() => this.report().sync);
  protected readonly todayLabel = computed(() => formatDate(this.today()).slice(0, 5));

  protected readonly monthOptions = computed(() =>
    [...this.months()]
      .reverse()
      .map((m) => ({ value: m, label: `${monthName(m)} ${this.year()}` })),
  );
  protected readonly posteOptions = computed(() => [
    { value: ALL_POSTES, label: 'Tous les postes' },
    ...[...new Set(this.report().collaborators.map((c) => c.poste))].map((p) => ({
      value: p,
      label: p,
    })),
  ]);

  constructor() {
    this.api.sector().subscribe({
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

  private readonly team = computed(() =>
    this.report().collaborators.filter(
      (c) => this.poste() === ALL_POSTES || c.poste === this.poste(),
    ),
  );
  private readonly scoped = computed(() => {
    const ids = new Set(this.team().map((c) => c.id));
    return this.report().activities.filter((a) => ids.has(a.userId));
  });
  private readonly current = computed(() => inMonth(this.scoped(), this.month()));

  protected readonly periodLabel = computed(() => `${monthName(this.month())} ${this.year()}`);
  protected readonly summary = computed(() => summarize(this.current(), this.today()));
  protected readonly rows = computed(() =>
    byCollaborator(this.team(), this.current(), this.scoped()),
  );
  protected readonly categories = computed(() =>
    byCategory(this.current()).map((c) => ({
      ...c,
      label: CATEGORY_LABEL[c.category],
      tone: progressOf(c.rate),
    })),
  );

  /** Évolution du taux par rapport au mois précédent, en points. */
  protected readonly delta = computed(() => {
    const prev = previousMonth(this.month());
    if (!prev) return null;
    const before = inMonth(this.scoped(), prev);
    if (before.length === 0) return null;
    return {
      points: pointsBetween(this.summary().rate, summarize(before, this.today()).rate),
      previous: monthName(prev).toLowerCase(),
    };
  });

  protected readonly todos = computed<readonly Todo[]>(() => {
    const list: Todo[] = [];
    const s = this.summary();
    if (s.late > 0) {
      const worst = this.rows().filter((r) => r.progress === 'en-retard').length;
      list.push({
        tone: 'red',
        text: `${s.late} activités en retard${worst ? `, dont ${worst} collaborateur${worst > 1 ? 's' : ''} en retard` : ''}`,
      });
    }
    for (const kind of ['sans-geo', 'courte', 'hors-secteur', 'doublon'] as const) {
      const n = countAnomaly(this.current(), kind);
      if (n > 0) list.push({ tone: 'amber', text: `${n} × ${ANOMALY_LABEL[kind].toLowerCase()}` });
    }
    return list;
  });

  /** Histogramme prévu / réalisé : coordonnées calculées dans un repère de 640 × 220. */
  protected readonly chart = computed(() => {
    const series = monthlySeries(
      this.scoped(),
      this.months().filter((m) => m <= this.month()),
    );
    const max = Math.max(1, ...series.map((s) => s.planned));
    const top = 12;
    const base = 190;
    const step = 640 / Math.max(series.length, 1);
    const scale = (n: number): number => ((base - top) * n) / max;
    return series.map((s, i) => ({
      label: SHORT[Number(s.month.slice(5)) - 1]!,
      x: i * step + step / 2,
      planned: { y: base - scale(s.planned), h: scale(s.planned) },
      done: { y: base - scale(s.done), h: scale(s.done) },
      title: `${monthName(s.month)} : ${s.done} réalisées sur ${s.planned} prévues`,
    }));
  });

  protected readonly columns: readonly TableColumn<CollaboratorRow>[] = [
    { id: 'name', header: 'Collaborateur', text: (r) => r.name, sub: (r) => r.poste },
    { id: 'planned', header: 'Prévues', text: (r) => String(r.planned) },
    { id: 'done', header: 'Réalisées', text: (r) => String(r.done) },
    { id: 'rate', header: 'Taux', text: (r) => formatPercentRounded(r.rate) },
    {
      id: 'status',
      header: 'Statut',
      text: (r) => PROGRESS_LABEL[r.progress],
      pill: (r) => ({ label: PROGRESS_LABEL[r.progress], tone: PROGRESS_TONE[r.progress] }),
    },
    {
      id: 'last',
      header: 'Dernière activité',
      text: (r) => (r.lastDoneOn ? formatDate(r.lastDoneOn) : '—'),
    },
  ];
  protected readonly rowLabel = (row: CollaboratorRow): string => row.name;
  protected readonly pct = formatPercentRounded;

  protected exportCsv(): void {
    const csv = toCsv(
      ['Collaborateur', 'Poste', 'Prévues', 'Réalisées', 'Taux', 'Statut', 'Dernière activité'],
      this.rows().map((r) => [
        r.name,
        r.poste,
        String(r.planned),
        String(r.done),
        formatPercentRounded(r.rate),
        PROGRESS_LABEL[r.progress],
        r.lastDoneOn ?? '',
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporting-secteur-${this.month()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
