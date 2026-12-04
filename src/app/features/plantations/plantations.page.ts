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
import { IconComponent } from '@shared/ui/icon/icon.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { DataTableComponent, type TableColumn } from '@shared/ui/data-table/data-table.component';
import { PageHeaderComponent } from '@shared/ui/page-header/page-header.component';
import {
  OptionsMenuComponent,
  type OptionItem,
} from '@shared/ui/options-menu/options-menu.component';
import { PeriodSelectComponent } from '@shared/ui/period-select/period-select.component';
import { XLSX_MIME, buildXlsx, downloadBytes } from '@shared/util/xlsx';
import { formatDecimal, formatInteger, formatPercentRounded } from '@shared/util/format';

import { STAGE_LABEL, type Plantation } from './data/plantations.models';
import {
  ALL,
  EXPORT_HEADER,
  applyFilter,
  exportFileName,
  exportRows,
  shareBy,
  totalsOf,
  wholePercents,
} from './data/plantations.rules';
import { PlantationDeleteDialog } from './plantation-delete.dialog';
import { PlantationDialog, type PlantationDialogResult } from './plantation.dialog';
import { PlantationFormDialog, type PlantationFormData } from './plantation-form.dialog';
import { PlantationImportDialog } from './plantation-import.dialog';
import { PlantationsStore } from './state/plantations.store';

const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Espace entre deux arcs du camembert, en unités de la circonférence. */
const ARC_GAP = 3;
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const UNASSIGNED = 'Non affectée';

/** Plantations encadrées, dans le périmètre de l'utilisateur : consultation, et gestion pour les administrateurs et chefs secteur. */
@Component({
  selector: 'sysde-plantations-page',
  imports: [
    ButtonComponent,
    CardComponent,
    DataTableComponent,
    IconComponent,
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

  protected readonly isAdministrator = this.currentUser.isAdministrator;

  protected readonly operator = signal(ALL);
  protected readonly sector = signal(ALL);

  /** Qui voit tout choisit toujours l'opérateur ; les autres seulement s'ils en ont plusieurs. */
  protected readonly showOperator = computed(
    () => this.currentUser.hasGlobalView() || this.store.operators().length > 1,
  );

  /** « Tous les opérateurs », puis chaque opérateur (ceux sans plantation compris). */
  protected readonly operatorOptions = computed(() => [
    { value: ALL, label: 'Tous les opérateurs', dividerAfter: true },
    ...this.store.operators().map((o) => ({ value: o, label: o })),
  ]);

  /** Pour qui voit tout, le secteur n'a de sens qu'après le choix d'un opérateur. */
  protected readonly sectorLocked = computed(
    () => this.currentUser.hasGlobalView() && this.operator() === ALL,
  );
  protected readonly showSector = computed(
    () => this.currentUser.hasGlobalView() || this.sectorOptions().length > 2,
  );

  /** Secteurs de l'opérateur choisi (tous, s'il n'y a pas de filtre d'opérateur). */
  protected readonly sectorOptions = computed(() => [
    { value: ALL, label: 'Tous les secteurs' },
    ...this.store
      .sectors()
      .filter((s) => this.operator() === ALL || s.operator === this.operator())
      .map((s) => ({
        value: s.key,
        label: this.operator() === ALL ? `${s.operator} · ${s.code}` : `${s.code} · ${s.name}`,
      })),
  ]);

  protected readonly rows = computed(() =>
    applyFilter(this.store.rows(), { operator: this.operator(), sector: this.sector() }),
  );
  private readonly totals = computed(() => totalsOf(this.rows()));

  protected readonly subtitle = computed(() => {
    const user = this.currentUser.user();
    return this.currentUser.hasGlobalView()
      ? 'Plantations encadrées par l’ensemble des opérateurs.'
      : this.currentUser.isDepartmentHead()
        ? `Plantations encadrées par ${user.operator.acronym}.`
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
      { label: 'Planteurs', value: formatInteger(t.planters), hint: '' },
      {
        label: 'Superficie',
        value: `${formatInteger(t.hectares)} ha`,
        hint: t.count ? `${formatDecimal(t.averageHectares)} ha en moyenne` : '',
      },
      {
        label: 'Géolocalisées',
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
      return shareBy(this.rows(), (p) => ({
        key: `${p.operator}/${p.sectorCode}`,
        label: p.sectorName || p.sectorCode,
      }));
    }
    const present = shareBy(this.rows(), (p) => ({ key: p.operator, label: p.operator }));
    const missing = this.store
      .operators()
      .filter((o) => !present.some((r) => r.key === o))
      .map((o) => ({ key: o, label: o, count: 0, hectares: 0, percent: 0 }));
    return [...present, ...missing];
  });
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
      this.sector.set(key);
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
    { id: 'area', header: 'Superficie', text: (p) => `${formatInteger(p.hectares)} ha` },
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
  }

  /**
   * Exporte en Excel les plantations affichées : l'opérateur et le secteur choisis, puis la recherche et les filtres
   * de colonne du tableau, toutes pages confondues.
   */
  protected exportExcel(rows: readonly Plantation[]): void {
    const operator = this.operator();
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
    this.sector.set(ALL);
  }

  /** Entrées du menu Options d'une ligne : consulter pour tous, modifier et supprimer pour qui gère les plantations. */
  protected menu(): readonly OptionItem[] {
    return [
      { id: 'view', label: 'Consulter', icon: 'eye' },
      ...(this.store.canManage()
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
  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!/\.(csv|geojson|json)$/i.test(file.name)) {
      this.toast.show('Choisissez un fichier CSV ou GeoJSON.', 'error');
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      this.toast.show('Le fichier dépasse 25 Mo.', 'error');
      return;
    }
    this.dialog.open(PlantationImportDialog, this.panel<{ file: File }>({ file }));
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
