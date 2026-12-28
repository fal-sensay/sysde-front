import { Dialog } from '@angular/cdk/dialog';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  type TemplateRef,
} from '@angular/core';

import { toApiError } from '@core/http/api-error';
import { ToastService } from '@core/notifications/toast.service';
import type { Tone } from '@shared/models/tone';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { IconTileComponent } from '@shared/ui/icon-tile/icon-tile.component';
import type { IconName } from '@shared/ui/icon/icon.registry';
import {
  OptionsMenuComponent,
  type OptionItem,
} from '@shared/ui/options-menu/options-menu.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { todayIso } from '@shared/util/dates';
import { PDF_MIME } from '@shared/util/pdf';
import { loadMontserrat } from '@shared/util/pdf-fonts/montserrat';
import { downloadBytes } from '@shared/util/xlsx';
import { formatDate, formatInteger, formatPercentRounded } from '@shared/util/format';

import { percentSplit } from '../planning/data/realisation.dashboard';
import { ACTIVITY_CATEGORY_LABEL, POSTE_LABEL } from '../settings/data/settings.constants';
import type { ActivityCategory, Poste } from '../settings/data/settings.models';
import { sumPlans } from './data/department-report.calculations';
import { tallyOf } from './data/department-analysis';
import {
  OPERATOR_STATUS_LABEL,
  familiesOf,
  inScope,
  operatorLines,
  type OperatorCell,
  type OperatorLine,
} from './data/national-analysis';
import { buildNationalPdf } from './data/national-analysis.pdf';
import { ReportingApi, monthsUntil } from './data/reporting.api';
import { toCsv } from './data/reporting.calculations';
import type { NationalReport } from './data/synthesis';
import {
  NationalOperatorPanel,
  type NationalOperatorPanelData,
} from './ui/national-operator.panel';

const ALL = 'ALL';
const YEAR = 'YEAR';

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

const CATEGORY_ICON: Readonly<Record<string, { readonly icon: IconName; readonly tone: Tone }>> = {
  FORMATION: { icon: 'clipboard', tone: 'violet' },
  VISITE: { icon: 'leaf', tone: 'green' },
  RENCONTRE: { icon: 'users', tone: 'neutral' },
};

const MENU: readonly OptionItem[] = [{ id: 'detail', label: 'Voir le détail', icon: 'eye' }];
const EXPORTS: readonly OptionItem[] = [
  { id: 'csv', label: 'Exporter en CSV', icon: 'download' },
  { id: 'pdf', label: 'Exporter en PDF', icon: 'download' },
];

const posteLabel = (code: string): string => POSTE_LABEL[code as Poste] ?? code;

/**
 * Reporting national (administrateur, superviseur), calqué sur celui du contrôleur ordinaire mais en vue globale : les
 * filtres Période, Opérateur et Poste, quatre chiffres, une carte par famille d'activité (et les plannings annuels),
 * puis un tableau par opérateur ; un clic ouvre le détail de l'opérateur (familles et postes). Les activités viennent
 * de `GET /reporting/national/analyse`, les anomalies à vérifier de `GET /reporting/national/synthese`.
 */
@Component({
  selector: 'sysde-national-reporting-page',
  imports: [
    CardComponent,
    DataTableComponent,
    IconTileComponent,
    OptionsMenuComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './national-reporting.page.html',
  styleUrls: ['./sector-reporting.page.scss', './national-reporting.page.scss'],
  host: { '[style.--block-h.px]': 'blockHeight()' },
})
export class NationalReportingPage {
  private readonly api = inject(ReportingApi);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  private readonly report = signal<NationalReport>({
    today: todayIso(new Date()),
    operators: [],
    months: {},
  });
  private readonly cells = signal<readonly OperatorCell[]>([]);
  private readonly year = computed(() => this.report().today.slice(0, 4));

  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly period = signal(YEAR);
  protected readonly operator = signal(ALL);
  protected readonly poste = signal(ALL);

  protected readonly periodOptions = computed(() => [
    { value: YEAR, label: `Année ${this.year()}` },
    ...[...monthsUntil(this.report().today)]
      .reverse()
      .map((m) => ({ value: m, label: `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${this.year()}` })),
  ]);
  protected readonly periodLabel = computed(
    () => this.periodOptions().find((o) => o.value === this.period())?.label ?? '',
  );
  protected readonly operatorOptions = computed(() => [
    { value: ALL, label: 'Tous les opérateurs' },
    ...this.report().operators.map((o) => ({ value: o.id, label: o.acronym })),
  ]);
  protected readonly posteOptions = computed(() => [
    { value: ALL, label: 'Tous les postes' },
    ...[...new Set(this.cells().map((c) => c.profile))]
      .sort((a, b) => posteLabel(a).localeCompare(posteLabel(b), 'fr'))
      .map((code) => ({ value: code, label: posteLabel(code) })),
  ]);

  private readonly operatorId = computed(() => (this.operator() === ALL ? null : this.operator()));
  private readonly posteCode = computed(() => (this.poste() === ALL ? null : this.poste()));
  /** Opérateurs du périmètre choisi. */
  private readonly operators = computed(() =>
    this.report().operators.filter((o) => this.operatorId() === null || o.id === this.operatorId()),
  );
  /** Groupes d'activités de la sélection (opérateur et poste choisis). */
  private readonly scope = computed(() =>
    inScope(this.cells(), this.operatorId(), this.posteCode()),
  );

  protected readonly lead = computed(() => {
    const who =
      this.operatorId() === null
        ? 'des opérateurs techniques'
        : `de ${this.operatorOptions().find((o) => o.value === this.operator())?.label ?? ''}`;
    const suffix = this.posteCode() ? `, poste « ${posteLabel(this.poste())} »` : '';
    return `Avancement du programme · ${this.periodLabel()} ${who}${suffix}.`;
  });

  /** Anomalies à vérifier sur la période : la synthèse ne les détaille pas par poste. */
  private readonly toCheck = computed(() => {
    if (this.posteCode()) {
      return null;
    }
    const months = this.period() === YEAR ? Object.keys(this.report().months) : [this.period()];
    const ids = new Set(this.operators().map((o) => o.id));
    return months.reduce(
      (sum, m) =>
        sum +
        (this.report().months[m] ?? [])
          .filter((r) => ids.has(r.id))
          .reduce((n, r) => n + r.toCheck, 0),
      0,
    );
  });

  protected readonly stats = computed(() => {
    const t = tallyOf(this.scope());
    const toCheck = this.toCheck();
    return [
      {
        label: 'Activités au total',
        value: formatInteger(t.planned),
        hint: `Prévues · ${this.periodLabel()}`,
        icon: 'clipboard' as IconName,
        tone: 'green' as Tone,
        accent: '',
      },
      {
        label: 'Activités réalisées',
        value: formatInteger(t.done),
        hint: `${t.planned ? formatPercentRounded(t.done / t.planned) : '0 %'} du programme`,
        icon: 'check' as IconName,
        tone: 'green' as Tone,
        accent: 'green',
      },
      {
        label: 'Activités en retard',
        value: formatInteger(t.late),
        hint: 'À rattraper en priorité',
        icon: 'alert' as IconName,
        tone: 'red' as Tone,
        accent: 'red',
      },
      {
        label: 'À vérifier',
        value: toCheck === null ? '—' : formatInteger(toCheck),
        hint: toCheck === null ? 'Non détaillé par poste' : 'Anomalies remontées',
        icon: 'clock' as IconName,
        tone: 'amber' as Tone,
        accent: '',
      },
    ];
  });

  protected readonly categories = computed(() =>
    familiesOf(this.scope()).map((f) => ({
      code: f.family,
      label: ACTIVITY_CATEGORY_LABEL[f.family as ActivityCategory] ?? f.family,
      view: CATEGORY_ICON[f.family] ?? { icon: 'clipboard' as IconName, tone: 'neutral' as Tone },
      planned: f.tally.planned,
      parts: [
        { label: 'Réalisées', n: f.tally.done, pct: f.split.done, kind: 'done' },
        { label: 'En retard', n: f.tally.late, pct: f.split.late, kind: 'late' },
        { label: 'Restantes', n: f.tally.remaining, pct: f.split.remaining, kind: 'rest' },
      ],
    })),
  );

  /** Plannings annuels des opérateurs du périmètre : validés, soumis, brouillons. */
  protected readonly plans = computed(() => {
    const p = sumPlans(this.operators());
    const total = p.validated + p.submitted + p.draft;
    const share = percentSplit(p.validated, p.submitted, p.draft);
    return {
      total,
      parts: [
        { label: 'Validés', n: p.validated, pct: share.done, kind: 'done' },
        { label: 'Soumis', n: p.submitted, pct: share.late, kind: 'sent' },
        { label: 'Brouillons', n: p.draft, pct: share.remaining, kind: 'draft' },
      ],
    };
  });

  /** Le tableau suit l'opérateur et le poste choisis. */
  private readonly lines = computed(() =>
    operatorLines(inScope(this.cells(), null, this.posteCode()), this.operators()),
  );
  protected readonly rows = this.lines;
  protected readonly count = computed(
    () =>
      `${this.rows().length} opérateur${this.rows().length > 1 ? 's' : ''} · les plus en retard en premier`,
  );

  private readonly block = viewChild<ElementRef<HTMLElement>>('block');
  /** Hauteur du bloc figé (titre, filtres, chiffres) : l'en-tête du tableau se fige juste dessous. */
  protected readonly blockHeight = signal(0);
  private readonly lateCell = viewChild<TemplateRef<{ $implicit: OperatorLine }>>('lateCell');
  private readonly rateCell = viewChild<TemplateRef<{ $implicit: OperatorLine }>>('rateCell');

  protected readonly columns = computed<readonly TableColumn<OperatorLine>[]>(() => [
    {
      id: 'operator',
      header: 'Opérateur',
      text: (r) => r.acronym,
      sub: (r) => r.name,
      filter: 'text',
      width: '260px',
    },
    {
      id: 'sectors',
      header: 'Secteurs',
      text: (r) => String(r.sectors),
      value: (r) => r.sectors,
      filter: 'number',
      width: '130px',
      center: true,
    },
    {
      id: 'collaborators',
      header: 'Collab.',
      text: (r) => String(r.collaborators),
      value: (r) => r.collaborators,
      filter: 'number',
      width: '130px',
      center: true,
    },
    {
      id: 'planned',
      header: 'Prévues',
      text: (r) => String(r.planned),
      value: (r) => r.planned,
      filter: 'number',
      width: '130px',
      center: true,
    },
    {
      id: 'done',
      header: 'Réalisées',
      text: (r) => String(r.done),
      value: (r) => r.done,
      filter: 'number',
      width: '140px',
      center: true,
    },
    {
      id: 'late',
      header: 'En retard',
      text: (r) => String(r.late),
      value: (r) => r.late,
      filter: 'number',
      width: '140px',
      center: true,
      template: this.lateCell(),
    },
    {
      id: 'rate',
      header: 'Taux',
      text: (r) => (r.planned ? formatPercentRounded(r.rate) : '—'),
      value: (r) => Math.round(r.rate * 100),
      filter: 'number',
      width: '170px',
      template: this.rateCell(),
    },
    {
      id: 'status',
      header: 'Statut',
      text: (r) => OPERATOR_STATUS_LABEL[r.tone],
      pill: (r) => ({
        label: OPERATOR_STATUS_LABEL[r.tone],
        tone: r.tone,
      }),
      filter: [
        OPERATOR_STATUS_LABEL.green,
        OPERATOR_STATUS_LABEL.amber,
        OPERATOR_STATUS_LABEL.red,
        OPERATOR_STATUS_LABEL.neutral,
      ],
    },
  ]);
  protected readonly rowLabel = (row: OperatorLine): string => row.acronym;
  protected readonly menu = MENU;
  protected readonly exports = EXPORTS;
  protected readonly pct = formatPercentRounded;

  constructor() {
    effect((onCleanup) => {
      const el = this.block()?.nativeElement;
      if (!el) {
        return;
      }
      const observer = new ResizeObserver(() => this.blockHeight.set(el.offsetHeight));
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });
    this.api.national().subscribe({
      next: (report) => {
        this.report.set(report);
        this.loadAnalysis();
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  protected choosePeriod(value: string): void {
    this.period.set(value);
    this.loadAnalysis();
  }

  /** Les groupes d'activités de la période choisie, tous opérateurs : l'opérateur et le poste filtrent ensuite sans relire. */
  private loadAnalysis(): void {
    this.loading.set(true);
    const year = this.year();
    const [from, to] = this.period() === YEAR ? [`${year}-01`, `${year}-12`] : [this.period()];
    this.api.nationalAnalysis(from!, to).subscribe({
      next: (analysis) => {
        this.cells.set(analysis.cells);
        this.failed.set(false);
        this.loading.set(false);
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private fail(error: unknown): void {
    this.loading.set(false);
    this.failed.set(true);
    this.toast.show(toApiError(error).message, 'error');
  }

  protected barWidth(pct: number): string {
    return `${pct}%`;
  }

  protected open(row: OperatorLine): void {
    const lines = this.lines();
    this.dialog.open<unknown, NationalOperatorPanelData>(NationalOperatorPanel, {
      data: {
        lines,
        index: Math.max(
          0,
          lines.findIndex((l) => l.id === row.id),
        ),
        cells: inScope(this.cells(), null, this.posteCode()),
        period: this.periodLabel(),
      },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  /** Le format se choisit dans le menu ; l'export reprend les lignes affichées (recherche et filtres du tableau compris). */
  protected export(format: string, rows: readonly OperatorLine[]): void {
    if (format === 'pdf') {
      void this.exportPdf(rows);
    } else {
      this.exportCsv(rows);
    }
  }

  private async exportPdf(rows: readonly OperatorLine[]): Promise<void> {
    const operator = this.operatorOptions().find((o) => o.value === this.operator())?.label ?? '';
    const poste = this.posteCode() ? posteLabel(this.poste()) : 'Tous les postes';
    const fonts = await loadMontserrat();
    const p = sumPlans(this.operators());
    const bytes = buildNationalPdf(
      {
        stats: this.stats().map((s) => ({
          label: s.label,
          value: s.value,
          hint: s.hint,
          accent: s.accent as '' | 'red' | 'green',
        })),
        cards: familiesOf(this.scope()).map((f) => ({
          label: ACTIVITY_CATEGORY_LABEL[f.family as ActivityCategory] ?? f.family,
          ...f.tally,
        })),
        plans: { validated: p.validated, submitted: p.submitted, draft: p.draft },
        rows,
      },
      {
        period: this.periodLabel(),
        scope: `${operator} · ${poste}`,
        generatedOn: formatDate(this.report().today),
      },
      fonts,
    );
    downloadBytes(bytes, `reporting-national-${this.period()}.pdf`, PDF_MIME);
    this.toast.show('Le PDF est prêt.', 'success');
  }

  private exportCsv(rows: readonly OperatorLine[]): void {
    const csv = toCsv(
      [
        'Opérateur',
        'Secteurs',
        'Collaborateurs',
        'Prévues',
        'Réalisées',
        'En retard',
        'Taux',
        'Statut',
      ],
      rows.map((r) => [
        r.acronym,
        String(r.sectors),
        String(r.collaborators),
        String(r.planned),
        String(r.done),
        String(r.late),
        r.planned ? formatPercentRounded(r.rate) : '',
        OPERATOR_STATUS_LABEL[r.tone],
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporting-national-${this.period()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
