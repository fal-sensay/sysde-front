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
import { formatPercentRounded } from '@shared/util/format';

import { toCsv } from './data/reporting.calculations';
import { sumPlans, type SectorRow } from './data/department-report.calculations';
import { ReportingApi, monthsUntil } from './data/reporting.api';
import { PROGRESS_LABEL, PROGRESS_TONE } from './data/sector-report.models';
import { deltaOf, joinRows, totalsOf, type DepartmentReport } from './data/synthesis';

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

interface Todo {
  readonly tone: 'red' | 'amber';
  readonly title: string;
  readonly detail: string;
}

/** Synthèse du reporting du chef de département : comparaison de ses secteurs. */
@Component({
  selector: 'sysde-department-reporting-page',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    IconComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './department-reporting.page.html',
  styleUrl: './department-reporting.page.scss',
})
export class DepartmentReportingPage {
  private readonly api = inject(ReportingApi);
  private readonly toast = inject(ToastService);
  private readonly report = signal<DepartmentReport>({
    today: todayIso(new Date()),
    sectors: [],
    months: {},
  });
  private readonly year = computed(() => this.report().today.slice(0, 4));

  protected readonly loading = signal(true);
  protected readonly month = signal(this.report().today.slice(0, 7));
  protected readonly sector = signal(ALL);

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

  constructor() {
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

  private readonly sectors = computed(() =>
    this.report().sectors.filter((s) => this.sector() === ALL || s.id === this.sector()),
  );

  protected readonly rows = computed<SectorRow[]>(() =>
    joinRows(this.sectors(), this.report().months[this.month()] ?? []).sort(
      (a, b) => a.rate - b.rate || a.name.localeCompare(b.name, 'fr'),
    ),
  );
  protected readonly summary = computed(() => totalsOf(this.rows()));
  protected readonly plans = computed(() => sumPlans(this.rows()));
  protected readonly planTotal = computed(() => {
    const p = this.plans();
    return Math.max(1, p.validated + p.submitted + p.draft);
  });
  protected readonly collaborators = computed(() =>
    this.sectors().reduce((n, s) => n + s.collaborators, 0),
  );
  protected readonly lateSectors = computed(() =>
    this.rows().filter((r) => r.progress === 'en-retard'),
  );

  protected readonly delta = computed(() => {
    const d = deltaOf(
      this.report().months,
      this.month(),
      new Set(this.sectors().map((s) => s.id)),
      this.summary(),
    );
    return d
      ? { points: d.points, previous: monthName(d.previous.slice(0, 7)).toLowerCase() }
      : null;
  });

  protected readonly todos = computed<readonly Todo[]>(() => {
    const list: Todo[] = [];
    for (const r of this.rows().filter((x) => x.progress === 'en-retard')) {
      list.push({
        tone: 'red',
        title: `${r.name} : ${r.late} activités en retard`,
        detail: `Taux ${formatPercentRounded(r.rate)}`,
      });
    }
    const toCheck = this.summary().toCheck;
    if (toCheck > 0) {
      const detail = this.rows()
        .filter((r) => r.toCheck > 0)
        .map((r) => `${r.name} ${r.toCheck}`)
        .join(' · ');
      list.push({ tone: 'amber', title: `${toCheck} activités à vérifier`, detail });
    }
    const drafts = this.rows().filter((r) => r.plans.draft > 0);
    const n = this.plans().draft;
    if (n > 0) {
      list.push({
        tone: 'amber',
        title: `${n} planning${n > 1 ? 's' : ''} encore en brouillon`,
        detail: drafts.map((r) => r.name).join(' et '),
      });
    }
    return list;
  });

  protected readonly columns: readonly TableColumn<SectorRow>[] = [
    {
      id: 'sector',
      header: 'Secteur',
      text: (r) => `${r.code} · ${r.name}`,
      sub: (r) => `Chef secteur : ${r.chiefName}`,
    },
    { id: 'collaborators', header: 'Collab.', text: (r) => String(r.collaborators) },
    { id: 'planned', header: 'Prévues', text: (r) => String(r.planned) },
    { id: 'done', header: 'Réalisées', text: (r) => String(r.done) },
    { id: 'rate', header: 'Taux', text: (r) => formatPercentRounded(r.rate) },
    {
      id: 'status',
      header: 'Statut',
      text: (r) => PROGRESS_LABEL[r.progress],
      pill: (r) => ({ label: PROGRESS_LABEL[r.progress], tone: PROGRESS_TONE[r.progress] }),
    },
  ];
  protected readonly rowLabel = (row: SectorRow): string => `${row.code} ${row.name}`;
  protected readonly pct = formatPercentRounded;

  protected exportCsv(): void {
    const csv = toCsv(
      ['Secteur', 'Chef secteur', 'Collaborateurs', 'Prévues', 'Réalisées', 'Taux', 'Statut'],
      this.rows().map((r) => [
        `${r.code} ${r.name}`,
        r.chiefName,
        String(r.collaborators),
        String(r.planned),
        String(r.done),
        formatPercentRounded(r.rate),
        PROGRESS_LABEL[r.progress],
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporting-departement-${this.month()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
