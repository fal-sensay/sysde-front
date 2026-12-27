import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';

import { CurrentUser } from '@core/auth/current-user';
import { ToastService } from '@core/notifications/toast.service';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { IconTileComponent } from '@shared/ui/icon-tile/icon-tile.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { AreaChartComponent } from '@shared/ui/area-chart/area-chart.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import {
  OptionsMenuComponent,
  type OptionItem,
} from '@shared/ui/options-menu/options-menu.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { wholePercents } from '@shared/util/percent';
import { PDF_MIME } from '@shared/util/pdf';
import { loadMontserrat } from '@shared/util/pdf-fonts/montserrat';
import { XLSX_MIME, buildXlsx, downloadBytes } from '@shared/util/xlsx';
import { XlsxReadError, readXlsx } from '@shared/util/xlsx-read';
import {
  formatDate,
  formatDecimal,
  formatInteger,
  formatPercentRounded,
} from '@shared/util/format';

import { buildPlantationsPdf } from './data/plantations.pdf';
import { STAGE_LABEL, type Plantation } from './data/plantations.models';
import {
  ALL,
  EXPORT_HEADER,
  applyFilter,
  exportFileName,
  exportRows,
  shareBy,
  totalsOf,
} from './data/plantations.rules';
import { PlantationDeleteDialog } from './plantation-delete.dialog';
import { PlantationDialog, type PlantationDialogResult } from './plantation.dialog';
import { PlantationFormDialog, type PlantationFormData } from './plantation-form.dialog';
import { PlantationImportDialog, type PlantationImportData } from './plantation-import.dialog';
import { IMPORT_TEMPLATE_FILE, convertImportRows, importTemplate } from './data/plantations.import';
import { PlantationsStore } from './state/plantations.store';

const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Espace entre deux arcs du camembert, en unités de la circonférence. */
const ARC_GAP = 3;
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const UNASSIGNED = 'Non affectée';

const EXPORTS: readonly OptionItem[] = [
  { id: 'xlsx', label: 'Exporter en Excel', icon: 'download' },
  { id: 'pdf', label: 'Exporter en PDF', icon: 'download' },
];

/** Plantations encadrées, dans le périmètre de l'utilisateur : consultation, et gestion pour les administrateurs et chefs secteur. */
@Component({
  selector: 'sysde-plantations-page',
  imports: [
    AreaChartComponent,
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    IconComponent,
    IconTileComponent,
    OptionsMenuComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--block-h.px]': 'blockHeight()' },
  templateUrl: './plantations.page.html',
  styleUrl: './plantations.page.scss',
})
export class PlantationsPage {
  protected readonly store = inject(PlantationsStore);
  private readonly currentUser = inject(CurrentUser);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);

  private readonly block = viewChild<ElementRef<HTMLElement>>('block');
  /** Hauteur du bloc figé (titre, filtres, chiffres) : la barre du tableau se fige juste dessous. */
  protected readonly blockHeight = signal(0);

  /** Importer et créer : le chef secteur ; l'administrateur n'a que l'export. */
  protected readonly canCreate = computed(
    () => this.store.canManage() && !this.currentUser.isAdministrator(),
  );

  protected readonly operator = signal(ALL);
  protected readonly sector = signal(ALL);
  protected readonly lot = signal(ALL);

  /** Qui voit tout choisit toujours l'opérateur ; les chefs de département et de secteur n'en ont pas (un seul opérateur) ; les autres seulement s'ils en ont plusieurs. */
  protected readonly showOperator = computed(
    () =>
      this.currentUser.hasGlobalView() ||
      (!this.currentUser.isDepartmentHead() &&
        !this.currentUser.isSectorHead() &&
        this.store.operators().length > 1),
  );

  /** « Tous les opérateurs », puis chaque opérateur (ceux sans plantation compris). */
  protected readonly operatorOptions = computed(() => [
    { value: ALL, label: 'Tous les opérateurs', dividerAfter: true },
    ...this.store.operators().map((o) => ({ value: o, label: o })),
  ]);

  /**
   * Le chef secteur choisit un lot de son secteur ; le chef de département, un lot du secteur qu'il a choisi ;
   * un technicien (contrôleur de saignée…) un lot parmi ceux qui lui sont affectés (le serveur ne lui renvoie que ceux-là).
   */
  protected readonly showLot = computed(
    () => !this.currentUser.hasGlobalView() && !this.currentUser.isSectionScoped(),
  );
  /** Le contrôleur ordinaire et le moniteur sont affectés à des sections : ils choisissent une de leurs sections (le serveur ne lui renvoie que celles-là). */
  protected readonly showSection = computed(() => this.currentUser.isSectionScoped());
  protected readonly section = signal(ALL);
  protected readonly sectionOptions = computed(() => [
    {
      value: ALL,
      label: this.currentUser.isMonitor() ? 'Ma section' : 'Toutes mes sections',
      dividerAfter: true,
    },
    ...[...new Set(this.store.rows().flatMap((p) => (p.sectionName ? [p.sectionName] : [])))]
      .sort((a, b) => a.localeCompare(b, 'fr'))
      .map((name) => ({ value: name, label: `Section ${name}` })),
  ]);
  /** Chef de département : les lots ne sont proposés qu'une fois un secteur choisi. */
  protected readonly lotLocked = computed(
    () => this.currentUser.isDepartmentHead() && this.sector() === ALL,
  );
  /** « Tous les lots », puis chaque lot (référentiel et plantations reçues), par numéro croissant ; ceux du secteur choisi pour le chef de département. */
  protected readonly lotOptions = computed(() => {
    const code = this.sector().split('/')[1];
    const byDepartment = this.currentUser.isDepartmentHead();
    const numbers = new Set<number>(
      byDepartment
        ? [
            ...this.store
              .catalogLots()
              .filter((l) => l.sectorCode === code)
              .map((l) => l.number),
            ...this.store
              .rows()
              .filter((p) => p.sectorCode === code)
              .map((p) => p.lot),
          ]
        : [...this.store.lots().map((l) => l.number), ...this.store.rows().map((p) => p.lot)],
    );
    return [
      { value: ALL, label: 'Tous les lots', dividerAfter: true },
      ...[...numbers].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `Lot ${n}` })),
    ];
  });

  /** Pour qui voit tout, le secteur n'a de sens qu'après le choix d'un opérateur. */
  protected readonly sectorLocked = computed(
    () => this.currentUser.hasGlobalView() && this.operator() === ALL,
  );
  protected readonly showSector = computed(
    () =>
      this.currentUser.hasGlobalView() ||
      this.currentUser.isDepartmentHead() ||
      this.sectorOptions().length > 2,
  );

  /** Vrai quand la liste des secteurs mélange plusieurs opérateurs (il faut alors nommer l'opérateur). */
  private readonly severalOperators = computed(
    () => this.operator() === ALL && new Set(this.store.sectors().map((x) => x.operator)).size > 1,
  );

  /** Secteurs de l'opérateur choisi (tous, s'il n'y a pas de filtre d'opérateur). */
  protected readonly sectorOptions = computed(() => [
    { value: ALL, label: 'Tous les secteurs' },
    ...this.store
      .sectors()
      .filter((s) => this.operator() === ALL || s.operator === this.operator())
      .map((s) => ({
        value: s.key,
        label: this.severalOperators() ? `${s.operator} · ${s.code}` : `${s.code} · ${s.name}`,
      })),
  ]);

  protected readonly rows = computed(() =>
    applyFilter(this.store.rows(), {
      operator: this.operator(),
      sector: this.sector(),
      lot: this.lot(),
    }).filter((p) => this.section() === ALL || p.sectionName === this.section()),
  );
  private readonly totals = computed(() => totalsOf(this.rows()));

  protected readonly subtitle = computed(() => {
    const user = this.currentUser.user();
    return this.currentUser.hasGlobalView()
      ? 'Plantations encadrées par l’ensemble des opérateurs.'
      : this.currentUser.isDepartmentHead()
        ? `Plantations encadrées par ${user.operator.acronym}.`
        : this.currentUser.isSectionScoped()
          ? `Plantations ${this.currentUser.isMonitor() ? 'de votre section' : 'de vos sections'}.`
          : `Plantations du secteur ${user.sector?.code ?? ''}.`.replace(' .', '.');
  });

  protected readonly count = computed(() => {
    const n = this.rows().length;
    return `${formatInteger(n)} plantation${n > 1 ? 's' : ''}`;
  });

  protected readonly stats = computed(() => {
    const t = this.totals();
    const all = this.store.rows().length;
    const operators = new Set(this.rows().map((p) => p.operator)).size;
    return [
      {
        label: 'Plantations',
        icon: 'leaf' as const,
        tone: 'green' as const,
        value: formatInteger(t.count),
        hint:
          this.operator() === ALL
            ? operators > 1
              ? `${formatInteger(operators)} opérateurs`
              : ''
            : all
              ? `${formatPercentRounded(t.count / all)} de l’ensemble`
              : '',
      },
      {
        label: 'Planteurs',
        icon: 'users' as const,
        tone: 'violet' as const,
        value: formatInteger(t.planters),
        hint: '',
      },
      {
        label: 'Superficie',
        icon: 'map' as const,
        tone: 'green' as const,
        value: `${formatInteger(t.hectares)} ha`,
        hint: t.count ? `${formatDecimal(t.averageHectares)} ha en moyenne` : '',
      },
      {
        label: 'Géolocalisées',
        icon: 'pin' as const,
        tone: 'violet' as const,
        value: formatPercentRounded(t.geolocatedRate),
        hint: t.count ? `${formatInteger(t.geolocated)} sur ${formatInteger(t.count)}` : '',
      },
    ];
  });

  /**
   * Répartition affichée : par opérateur tant que l'on regarde tous les opérateurs (toujours, pour qui voit tout),
   * sinon par secteur.
   */
  protected readonly splitByOperator = computed(
    () =>
      this.operator() === ALL &&
      (this.currentUser.hasGlobalView() || new Set(this.rows().map((p) => p.operator)).size > 1),
  );
  protected readonly split = computed(() => {
    if (!this.splitByOperator()) {
      const present = shareBy(this.rows(), (p) => ({
        key: `${p.operator}/${p.sectorCode}`,
        label: p.sectorName || p.sectorCode,
      }));
      const missing = this.store
        .sectors()
        .filter(
          (x) =>
            (this.operator() === ALL || x.operator === this.operator()) &&
            !present.some((r) => r.key === x.key),
        )
        .map((x) => ({ key: x.key, label: x.name || x.code, count: 0, hectares: 0, percent: 0 }));
      return [...present, ...missing];
    }
    const present = shareBy(this.rows(), (p) => ({ key: p.operator, label: p.operator }));
    const missing = this.store
      .operators()
      .filter((o) => !present.some((r) => r.key === o))
      .map((o) => ({ key: o, label: o, count: 0, hectares: 0, percent: 0 }));
    return [...present, ...missing];
  });
  /**
   * Courbe du volume (hectares) : par lot pour le chef secteur (tous les lots de son secteur, quel que soit le lot
   * choisi), par secteur pour les autres. Les lots et secteurs vides comptent pour 0.
   */
  protected readonly curve = computed(() => {
    const byLot = this.currentUser.isSectorHead();
    const points = byLot
      ? this.lotPoints()
      : [...this.split()]
          .sort((a, b) => a.key.localeCompare(b.key, 'fr'))
          .map((r) => ({
            label: r.key.split('/')[1] ?? r.key,
            detail: `Secteur ${r.key.split('/')[1] ?? ''} · ${r.label}`,
            hectares: r.hectares,
          }));
    const round = (v: number): number => Math.round(v * 10) / 10;
    return {
      heading: byLot ? 'Volume par lot' : 'Volume par secteur',
      subheading: byLot
        ? `Superficie en hectares, lots du secteur ${this.currentUser.user().sector?.code ?? ''}`.trim()
        : `Superficie en hectares, secteurs de ${this.curveOperator()}`,
      labels: points.map((x) => x.label),
      details: points.map((x) => x.detail),
      series: [
        {
          name: 'Superficie',
          tone: 'green' as const,
          values: points.map((x) => round(x.hectares)),
        },
      ],
      summary: `${byLot ? 'Superficie par lot' : 'Superficie par secteur'} : ${points
        .map((x) => `${x.detail} : ${formatInteger(x.hectares)} ha`)
        .join(', ')}`,
    };
  });

  /** Un point par lot, du plus petit numéro au plus grand : les lots du référentiel, plus ceux des plantations. */
  private readonly lotPoints = computed(() => {
    const hectares = new Map<number, number>();
    for (const l of this.store.lots()) {
      hectares.set(l.number, 0);
    }
    for (const p of this.store.rows()) {
      hectares.set(p.lot, (hectares.get(p.lot) ?? 0) + p.hectares);
    }
    return [...hectares.entries()]
      .sort(([a], [b]) => a - b)
      .map(([number, total]) => ({
        label: String(number),
        detail: `Lot ${number}`,
        hectares: total,
      }));
  });
  protected readonly curveOperator = computed(() =>
    this.operator() === ALL ? this.currentUser.user().operator.acronym : this.operator(),
  );
  protected readonly splitText = (row: { hectares: number; percent: number }): string =>
    `${formatInteger(row.hectares)} ha · ${row.percent} %`;
  protected readonly splitMax = computed(() => Math.max(1, ...this.split().map((r) => r.hectares)));

  protected readonly stages = computed(() => {
    const rows = this.rows();
    const kinds = [
      { stage: 'SAIGNEE', color: 'var(--chart-green)' },
      { stage: 'JEUNE', color: 'var(--green-300)' },
      { stage: 'DETRUITE', color: 'var(--ink-300)' },
    ] as const;
    const counts = kinds.map((k) => rows.filter((p) => p.stage === k.stage).length);
    const percents = wholePercents(counts);
    return kinds.map((k, i) => ({
      label: STAGE_LABEL[k.stage],
      color: k.color,
      count: counts[i] ?? 0,
      text: `${formatInteger(counts[i] ?? 0)} · ${percents[i] ?? 0} %`,
    }));
  });
  protected readonly radius = RADIUS;
  /** État survolé (anneau ou légende) : il s'épaissit, les autres s'estompent, le centre indique son effectif. */
  protected readonly activeStage = signal<string | null>(null);
  protected readonly hoveredStage = computed(
    () => this.stages().find((s) => s.label === this.activeStage()) ?? null,
  );
  protected readonly stageArcs = computed(() => {
    const total = this.rows().length;
    let consumed = 0;
    return this.stages().map((s) => {
      const fraction = total > 0 ? s.count / total : 0;
      const length = fraction > 0 ? Math.max(0, fraction * CIRCUMFERENCE - ARC_GAP) : 0;
      const arc = {
        label: s.label,
        color: s.color,
        dash: `${length} ${CIRCUMFERENCE - length}`,
        offset: -consumed,
      };
      consumed += fraction * CIRCUMFERENCE;
      return arc;
    });
  });
  protected readonly stageSummary = computed(() =>
    this.stages()
      .map((s) => `${s.label} : ${s.text}`)
      .join(', '),
  );

  protected pickSplit(key: string): void {
    if (this.splitByOperator()) {
      this.chooseOperator(key);
    } else {
      this.chooseSector(key);
    }
  }

  protected readonly columns = computed<readonly TableColumn<Plantation>[]>(() => [
    {
      id: 'code',
      header: 'Plantation',
      text: (p) => p.code,
      sub: (p) => p.village,
      filter: 'text',
    },
    {
      id: 'planter',
      header: 'Planteur',
      text: (p) => p.planter.name,
      sub: (p) => p.planter.nationalNumber,
      filter: 'text',
    },
    {
      id: 'zone',
      header: 'Secteur',
      text: (p) => `${p.operator} · ${p.sectorCode}`,
      filter: 'text',
    },
    {
      id: 'lot',
      header: 'Lot',
      text: (p) => `Lot ${p.lot}`,
      nowrap: true,
      filter: 'text',
    },
    {
      id: 'section',
      header: 'Section',
      text: (p) => p.sectionName ?? UNASSIGNED,
      pill: (p) => ({
        label: p.sectionName ?? UNASSIGNED,
        tone: p.sectionName ? 'green' : 'neutral',
      }),
      filter: [UNASSIGNED, ...this.sectionFilterNames()],
    },
    {
      id: 'area',
      header: 'Superficie',
      text: (p) => `${formatInteger(p.hectares)} ha`,
      filter: 'number',
      value: (p) => p.hectares,
    },
    {
      id: 'stage',
      header: 'État',
      text: (p) => STAGE_LABEL[p.stage],
      pill: (p) => ({
        label: STAGE_LABEL[p.stage],
        tone: p.stage === 'SAIGNEE' ? 'green' : p.stage === 'DETRUITE' ? 'neutral' : 'amber',
      }),
      filter: Object.values(STAGE_LABEL),
    },
  ]);

  /** Noms de section proposés au filtre : ceux affectés, plus ceux créés par le chef secteur. */
  private readonly sectionFilterNames = computed(() =>
    [
      ...new Set([
        ...this.store.sectionNames(),
        ...this.store.rows().flatMap((p) => (p.sectionName ? [p.sectionName] : [])),
      ]),
    ].sort((a, b) => a.localeCompare(b, 'fr')),
  );

  protected readonly exports = EXPORTS;
  protected readonly rowLabel = (p: Plantation): string => p.code;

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
    this.store.load();
    this.store.loadSections();
    this.store.loadOperators();
    this.store.loadSectorCatalog();
  }

  /**
   * Exporte en Excel les plantations affichées : l'opérateur et le secteur choisis, puis la recherche et les filtres
   * de colonne du tableau, toutes pages confondues.
   */
  /** L'utilisateur choisit le format ; les deux reprennent les mêmes lignes. */
  protected export(format: string, rows: readonly Plantation[]): void {
    if (format === 'pdf') {
      void this.exportPdf(rows);
    } else {
      this.exportExcel(rows);
    }
  }

  /** Sans vue globale, « tous » ne désigne que l'opérateur de l'utilisateur : on le nomme. */
  private operatorScope(): string {
    return this.operator() === ALL && !this.currentUser.hasGlobalView()
      ? this.currentUser.user().operator.acronym
      : this.operator();
  }

  private async exportPdf(rows: readonly Plantation[]): Promise<void> {
    const operator = this.operatorScope();
    const today = new Date().toISOString().slice(0, 10);
    const fonts = await loadMontserrat();
    const bytes = buildPlantationsPdf(
      rows,
      {
        operator: operator === ALL ? 'Tous les opérateurs' : operator,
        sector:
          this.sectorOptions().find((o) => o.value === this.sector())?.label ?? 'Tous les secteurs',
        generatedOn: formatDate(today),
      },
      fonts,
    );
    downloadBytes(bytes, exportFileName(operator, today).replace(/\.xlsx$/, '.pdf'), PDF_MIME);
    this.toast.show('Le PDF est prêt.', 'success');
  }

  protected exportExcel(rows: readonly Plantation[]): void {
    const operator = this.operatorScope();
    const bytes = buildXlsx({
      name: operator === ALL ? 'Plantations' : `Plantations ${operator}`,
      header: EXPORT_HEADER,
      rows: exportRows(rows),
    });
    downloadBytes(
      bytes,
      exportFileName(operator, new Date().toISOString().slice(0, 10)),
      XLSX_MIME,
    );
    this.toast.show(
      `${formatInteger(rows.length)} plantation${rows.length > 1 ? 's exportées' : ' exportée'}.`,
      'success',
    );
  }

  protected chooseOperator(value: string): void {
    this.operator.set(value);
    this.chooseSector(ALL);
  }

  /** Changer de secteur remet le lot à « Tous les lots » : les numéros de lot ne sont pas ceux d'un autre secteur. */
  protected chooseSector(value: string): void {
    this.sector.set(value);
    this.lot.set(ALL);
  }

  /** Entrées du menu Options d'une ligne : consulter pour tous, modifier et supprimer pour le chef secteur (pas l'administrateur). */
  protected menu(): readonly OptionItem[] {
    return [
      { id: 'view', label: 'Consulter', icon: 'eye' },
      ...(this.canCreate()
        ? ([
            { id: 'edit', label: 'Modifier', icon: 'edit' },
            { id: 'delete', label: 'Supprimer', icon: 'trash' },
          ] as const)
        : []),
    ];
  }

  protected choose(plantation: Plantation, id: string): void {
    if (id === 'view') {
      this.open(plantation);
    } else if (id === 'edit') {
      this.edit(plantation);
    } else if (id === 'delete') {
      this.remove(plantation);
    }
  }

  protected create(): void {
    this.dialog.open(PlantationFormDialog, this.drawer<PlantationFormData>({ item: null }));
  }

  private edit(plantation: Plantation): void {
    this.dialog.open(PlantationFormDialog, this.drawer<PlantationFormData>({ item: plantation }));
  }

  private remove(plantation: Plantation): void {
    this.dialog.open(PlantationDeleteDialog, this.panel<Plantation>(plantation));
  }

  /** Choix du fichier d'import : la fenêtre simule d'abord, puis demande confirmation. */
  /** Télécharge le modèle d'import (Excel) : feuille à remplir et notice. */
  protected downloadTemplate(): void {
    const [sheet, notice] = importTemplate();
    downloadBytes(buildXlsx(sheet, notice), IMPORT_TEMPLATE_FILE, XLSX_MIME);
  }

  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!/\.(xlsx|csv|geojson|json)$/i.test(file.name)) {
      this.toast.show('Choisissez un classeur Excel (.xlsx), un CSV ou un GeoJSON.', 'error');
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      this.toast.show('Le fichier dépasse 25 Mo.', 'error');
      return;
    }
    if (!/\.xlsx$/i.test(file.name)) {
      this.dialog.open(PlantationImportDialog, this.panel<PlantationImportData>({ file }));
      return;
    }
    // Classeur Excel : contrôlé d'après le modèle, puis converti en CSV pour le back (qui ne change pas).
    try {
      const converted = convertImportRows(await readXlsx(file));
      if (!converted.ok) {
        this.toast.show(converted.errors.join(' '), 'error', 12000);
        return;
      }
      const csv = new File([converted.csv], file.name.replace(/\.xlsx$/i, '.csv'), {
        type: 'text/csv',
      });
      this.dialog.open(
        PlantationImportDialog,
        this.panel<PlantationImportData>({ file: csv, source: file.name }),
      );
    } catch (error) {
      this.toast.show(
        error instanceof XlsxReadError ? error.message : 'Ce classeur Excel est illisible.',
        'error',
      );
    }
  }

  /** Barre latérale à droite (comme la fiche et les écrans de Paramètres) : le formulaire est long. */
  private drawer<D>(data: D) {
    return {
      data,
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(560px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    };
  }

  private panel<D>(data: D) {
    return {
      data,
      injector: this.injector,
      panelClass: 'ui-dialog-panel',
      width: 'min(640px, calc(100vw - 32px))',
      backdropClass: 'ui-dialog-backdrop',
    };
  }

  protected open(plantation: Plantation): void {
    this.dialog
      .open<PlantationDialogResult>(PlantationDialog, {
        data: plantation,
        injector: this.injector,
        panelClass: 'ui-drawer-panel',
        width: 'min(520px, 100vw)',
        height: '100%',
        maxHeight: '100vh',
        backdropClass: 'ui-dialog-backdrop',
      })
      .closed.subscribe((result) => {
        if (result === 'edit') {
          this.edit(plantation);
        }
      });
  }
}
