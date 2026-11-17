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
import { formatPercentRounded } from '@shared/util/format';

import { toCsv } from './data/reporting.calculations';
import { sumPlans } from './data/department-report.calculations';
import type { OperatorRow } from './data/national-report.calculations';
import { MONTHLY_REPORT_LABEL, type MonthlyReportStatus } from './data/national-report.models';
import { ReportingApi, monthsUntil } from './data/reporting.api';
import { PROGRESS_LABEL, PROGRESS_TONE } from './data/sector-report.models';
import { deltaOf, joinRows, totalsOf, type NationalReport } from './data/synthesis';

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
const MONTHLY_TONE: Readonly<Record<MonthlyReportStatus, 'green' | 'amber' | 'red'>> = {
  transmis: 'green',
  'en-cours': 'amber',
  'en-retard': 'red',
};
const monthName = (month: string): string => MONTH_NAMES[Number(month.slice(5)) - 1]!;

interface Todo {
  readonly tone: 'red' | 'amber';
  readonly title: string;
  readonly detail: string;
}

/** Synthèse du reporting national (administrateur, superviseur) : comparaison des opérateurs. */
@Component({
  selector: 'sysde-national-reporting-page',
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
  templateUrl: './national-reporting.page.html',
  styleUrl: './national-reporting.page.scss',
})
export class NationalReportingPage {
  private readonly api = inject(ReportingApi);
  private readonly toast = inject(ToastService);
  private readonly report = signal<NationalReport>({
    today: todayIso(new Date()),
    operators: [],
    months: {},
  });
  private readonly year = computed(() => this.report().today.slice(0, 4));

  protected readonly loading = signal(true);
  protected readonly month = signal(this.report().today.slice(0, 7));
  protected readonly operator = signal(ALL);

  protected readonly monthOptions = computed(() =>
    [...monthsUntil(this.report().today)]
      .reverse()
      .map((m) => ({ value: m, label: `${monthName(m)} ${this.year()}` })),
  );
  protected readonly operatorOptions = computed(() => [
    { value: ALL, label: 'Tous les opérateurs' },
    ...this.report().operators.map((o) => ({ value: o.id, label: o.acronym })),
  ]);

  protected readonly periodLabel = computed(() => `${monthName(this.month())} ${this.year()}`);

  constructor() {
    this.api.national().subscribe({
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

  private readonly operators = computed(() =>
    this.report().operators.filter((o) => this.operator() === ALL || o.id === this.operator()),
  );

  protected readonly rows = computed<OperatorRow[]>(() =>
    joinRows(this.operators(), this.report().months[this.month()] ?? []).sort(
      (a, b) => a.rate - b.rate || a.acronym.localeCompare(b.acronym, 'fr'),
    ),
  );
  protected readonly summary = computed(() => totalsOf(this.rows()));
  protected readonly plans = computed(() => sumPlans(this.rows()));
  protected readonly planTotal = computed(() => {
    const p = this.plans();
    return Math.max(1, p.validated + p.submitted + p.draft);
  });
  protected readonly collaborators = computed(() =>
    this.operators().reduce((n, o) => n + o.collaborators, 0),
  );
  protected readonly sectorCount = computed(() =>
    this.operators().reduce((n, o) => n + o.sectors, 0),
  );
  protected readonly lateOperators = computed(() =>
    this.rows().filter((r) => r.progress === 'en-retard'),
  );

  /** Rapports mensuels des opérateurs du périmètre, par état de transmission. */
  protected readonly reports = computed(() => {
    const rows = this.rows().filter((r) => r.monthlyReport !== undefined);
    const by = (status: MonthlyReportStatus): readonly OperatorRow[] =>
      rows.filter((r) => r.monthlyReport === status);
    return {
      /** Faux avec le back réel : l'origine du rapport mensuel par opérateur n'est pas définie. */
      available: rows.length > 0,
      total: rows.length,
      sent: by('transmis'),
      pending: by('en-cours'),
      late: by('en-retard'),
    };
  });

  protected readonly names = (list: readonly OperatorRow[]): string =>
    list.map((r) => r.acronym).join(', ');

  protected readonly lateNames = computed(() =>
    this.lateOperators()
      .map((r) => r.acronym)
      .join(', '),
  );

  protected readonly delta = computed(() => {
    const d = deltaOf(
      this.report().months,
      this.month(),
      new Set(this.operators().map((o) => o.id)),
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
        title: `${r.acronym} : ${r.late} activités en retard`,
        detail: [
          `Taux ${formatPercentRounded(r.rate)}`,
          r.monthlyReport === 'en-retard' ? 'rapport mensuel en retard' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }
    const toCheck = this.summary().toCheck;
    if (toCheck > 0) {
      const detail = this.rows()
        .filter((r) => r.toCheck > 0)
        .map((r) => `${r.acronym} ${r.toCheck}`)
        .join(' · ');
      list.push({ tone: 'amber', title: `${toCheck} activités à vérifier`, detail });
    }
    const drafts = this.rows().filter((r) => r.plans.draft > 0);
    const n = this.plans().draft;
    if (n > 0) {
      list.push({
        tone: 'amber',
        title: `${n} planning${n > 1 ? 's' : ''} encore en brouillon`,
        detail: drafts.map((r) => r.acronym).join(', '),
      });
    }
    return list;
  });

  private readonly allColumns: readonly TableColumn<OperatorRow>[] = [
    { id: 'operator', header: 'Opérateur', text: (r) => r.acronym },
    { id: 'sectors', header: 'Secteurs', text: (r) => String(r.sectors) },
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
    {
      id: 'report',
      header: 'Rapport mensuel',
      text: (r) => (r.monthlyReport ? MONTHLY_REPORT_LABEL[r.monthlyReport] : '—'),
      pill: (r) =>
        r.monthlyReport
          ? { label: MONTHLY_REPORT_LABEL[r.monthlyReport], tone: MONTHLY_TONE[r.monthlyReport] }
          : { label: '—', tone: 'neutral' },
    },
  ];

  /** La colonne « Rapport mensuel » n'existe que si le back (ou la démonstration) renseigne ces rapports. */
  protected readonly columns = computed(() =>
    this.reports().available ? this.allColumns : this.allColumns.filter((c) => c.id !== 'report'),
  );
  protected readonly rowLabel = (row: OperatorRow): string => row.acronym;
  protected readonly pct = formatPercentRounded;

  protected exportCsv(): void {
    const csv = toCsv(
      ['Secteur', 'Chef secteur', 'Collaborateurs', 'Prévues', 'Réalisées', 'Taux', 'Statut'],
      this.rows().map((r) => [
        r.acronym,
        String(r.sectors),
        String(r.collaborators),
        String(r.planned),
        String(r.done),
        formatPercentRounded(r.rate),
        PROGRESS_LABEL[r.progress],
        r.monthlyReport ? MONTHLY_REPORT_LABEL[r.monthlyReport] : '',
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporting-national-${this.month()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
