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
import { Router } from '@angular/router';
import { forkJoin, map, of, switchMap } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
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
import { PDF_MIME } from '@shared/util/pdf';
import { loadMontserrat } from '@shared/util/pdf-fonts/montserrat';
import { todayIso } from '@shared/util/dates';
import { downloadBytes } from '@shared/util/xlsx';
import { formatDate, formatPercentRounded } from '@shared/util/format';

import { RealisationApi } from '../planning/data/realisation.api';
import { percentSplit } from '../planning/data/realisation.dashboard';
import { POSTE_LABEL, ACTIVITY_CATEGORY_LABEL } from '../settings/data/settings.constants';
import type { ActivityCategory, Poste } from '../settings/data/settings.models';
import { toCsv } from './data/reporting.calculations';
import {
  STATUS_LABEL,
  byCategory,
  byLateness,
  overview,
  rowOf,
  type CollaboratorRow,
  type Follow,
} from './data/sector-realisation';
import { buildSectorPdf } from './data/sector-realisation.pdf';
import {
  SectorCollaboratorPanel,
  type SectorCollaboratorPanelData,
} from './ui/sector-collaborator.panel';

const ALL = 'ALL';

const CATEGORY_ICON: Readonly<Record<string, { readonly icon: IconName; readonly tone: Tone }>> = {
  FORMATION: { icon: 'clipboard', tone: 'violet' },
  VISITE: { icon: 'leaf', tone: 'green' },
  RENCONTRE: { icon: 'users', tone: 'neutral' },
};

const MENU: readonly OptionItem[] = [
  { id: 'detail', label: 'Voir le détail', icon: 'eye' },
  { id: 'planning', label: 'Ouvrir son planning', icon: 'calendar' },
];

const EXPORTS: readonly OptionItem[] = [
  { id: 'csv', label: 'Exporter en CSV', icon: 'download' },
  { id: 'pdf', label: 'Exporter en PDF', icon: 'download' },
];

const posteLabel = (code: string): string => POSTE_LABEL[code as Poste] ?? code;

/**
 * Reporting du chef secteur : ce que ses collaborateurs ont remonté de la tablette, comparé à leur planning de l'année
 * (`GET /realisations/suivi`). Filtres Poste puis Collaborateur, quatre chiffres, trois cartes de catégorie, tableau par
 * collaborateur et, en cliquant une ligne, détail par activité dans un panneau latéral.
 */
@Component({
  selector: 'sysde-sector-reporting-page',
  imports: [
    CardComponent,
    DataTableComponent,
    IconTileComponent,
    OptionsMenuComponent,
    PageHeaderComponent,
    PeriodSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sector-reporting.page.html',
  styleUrl: './sector-reporting.page.scss',
  host: { '[style.--block-h.px]': 'blockHeight()' },
})
export class SectorReportingPage {
  private readonly api = inject(RealisationApi);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly currentUser = inject(CurrentUser);

  protected readonly today = todayIso(new Date());
  protected readonly year = Number(this.today.slice(0, 4));
  private readonly all = signal<readonly Follow[]>([]);

  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly poste = signal(ALL);
  protected readonly collaborator = signal(ALL);
  protected readonly lot = signal(ALL);

  /** Le contrôleur de saignée filtre par lot ; le chef secteur et la secrétaire voient tout le secteur. */
  protected readonly showLot = computed(() => this.currentUser.isTappingController());
  protected readonly title = computed(() =>
    this.showLot()
      ? 'Reporting du lot'
      : this.currentUser.isOrdinaryController()
        ? 'Reporting de la section'
        : 'Reporting du secteur',
  );
  /** Lots des collaborateurs suivis (ceux du contrôleur), par numéro croissant. */
  protected readonly lotOptions = computed(() => [
    { value: ALL, label: 'Tous les lots' },
    ...[...new Set(this.all().flatMap((f) => f.tech.lots))]
      .sort((a, b) => a - b)
      .map((n) => ({ value: String(n), label: `Lot ${n}` })),
  ]);
  /** Collaborateurs du poste choisi, dans le lot choisi. */
  private readonly inLot = (f: Follow): boolean =>
    this.lot() === ALL || f.tech.lots.includes(Number(this.lot()));

  protected readonly posteOptions = computed(() => [
    { value: ALL, label: 'Tous les postes' },
    ...[...new Set(this.all().map((f) => f.tech.profile))].map((code) => ({
      value: code,
      label: posteLabel(code),
    })),
  ]);
  /** Le collaborateur se choisit parmi ceux du poste : tant qu'aucun poste n'est choisi, la liste est fermée. */
  protected readonly collaboratorOptions = computed(() =>
    this.poste() === ALL
      ? [{ value: ALL, label: 'Choisir d’abord un poste' }]
      : [
          { value: ALL, label: 'Tous les collaborateurs' },
          ...this.all()
            .filter((f) => f.tech.profile === this.poste() && this.inLot(f))
            .map((f) => ({
              value: f.tech.accountId,
              label: `${f.tech.lastName} ${f.tech.firstName}`.trim(),
            })),
        ],
  );

  /** Ce que filtrent le poste et le collaborateur : les chiffres, les cartes et le tableau suivent la même sélection. */
  private readonly scope = computed(() =>
    this.all().filter(
      (f) =>
        (this.poste() === ALL || f.tech.profile === this.poste()) &&
        this.inLot(f) &&
        (this.collaborator() === ALL || f.tech.accountId === this.collaborator()),
    ),
  );

  protected readonly lead = computed(() => {
    const who =
      this.collaborator() !== ALL
        ? (this.collaboratorOptions().find((o) => o.value === this.collaborator())?.label ?? '')
        : this.poste() !== ALL
          ? `des collaborateurs du poste « ${posteLabel(this.poste())} »`
          : this.lot() !== ALL
            ? `des collaborateurs du lot ${this.lot()}`
            : 'de votre équipe';
    return `Avancement du planning ${this.year} ${this.collaborator() !== ALL ? 'de ' : ''}${who}.`;
  });

  private readonly totals = computed(() => overview(this.scope(), this.today));
  protected readonly stats = computed(() => {
    const t = this.totals();
    const doneShare = t.planned ? formatPercentRounded(t.done / t.planned) : '0 %';
    return [
      {
        label: 'Activités au total',
        value: t.planned,
        hint: `Prévues sur l’année ${this.year}`,
        icon: 'clipboard' as IconName,
        tone: 'green' as Tone,
        accent: '',
      },
      {
        label: 'Tâches du jour',
        value: t.today,
        hint: this.todayLabel(),
        icon: 'calendar' as IconName,
        tone: 'amber' as Tone,
        accent: '',
      },
      {
        label: 'Tâches en retard',
        value: t.late,
        hint: 'À rattraper en priorité',
        icon: 'alert' as IconName,
        tone: 'red' as Tone,
        accent: 'red',
      },
      {
        label: 'Tâches terminées',
        value: t.done,
        hint: `${doneShare} du planning`,
        icon: 'check' as IconName,
        tone: 'green' as Tone,
        accent: 'green',
      },
    ];
  });

  protected readonly categories = computed(() =>
    byCategory(this.scope(), this.today).map((c) => {
      const share = percentSplit(c.done, c.late, c.remaining);
      return {
        code: c.code,
        label: ACTIVITY_CATEGORY_LABEL[c.code as ActivityCategory] ?? c.code,
        view: CATEGORY_ICON[c.code] ?? { icon: 'clipboard' as IconName, tone: 'neutral' as Tone },
        planned: c.planned,
        parts: [
          { label: 'Réalisées', n: c.done, pct: share.done, kind: 'done' },
          { label: 'En retard', n: c.late, pct: share.late, kind: 'late' },
          { label: 'Restantes', n: c.remaining, pct: share.remaining, kind: 'rest' },
        ],
      };
    }),
  );

  private readonly followsSorted = computed(() =>
    [...this.scope()].sort((a, b) =>
      byLateness(rowOf(a, this.today, posteLabel), rowOf(b, this.today, posteLabel)),
    ),
  );
  protected readonly rows = computed(() =>
    this.followsSorted().map((f) => rowOf(f, this.today, posteLabel)),
  );
  protected readonly count = computed(
    () =>
      `${this.rows().length} collaborateur${this.rows().length > 1 ? 's' : ''} · les plus en retard en premier`,
  );

  private readonly block = viewChild<ElementRef<HTMLElement>>('block');
  /** Hauteur du bloc figé (titre, filtres, chiffres) : l'en-tête du tableau se fige juste dessous. */
  protected readonly blockHeight = signal(0);
  private readonly lateCell = viewChild<TemplateRef<{ $implicit: CollaboratorRow }>>('lateCell');
  private readonly rateCell = viewChild<TemplateRef<{ $implicit: CollaboratorRow }>>('rateCell');

  protected readonly columns = computed<readonly TableColumn<CollaboratorRow>[]>(() => [
    {
      id: 'name',
      header: 'Collaborateur',
      text: (r) => r.name,
      sub: (r) => r.matricule,
      filter: 'text',
    },
    {
      id: 'poste',
      header: 'Poste',
      text: (r) => r.poste,
      filter: [...new Set(this.rows().map((r) => r.poste))].sort((a, b) =>
        a.localeCompare(b, 'fr'),
      ),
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
      text: (r) => formatPercentRounded(r.rate),
      value: (r) => Math.round(r.rate * 100),
      filter: 'number',
      width: '170px',
      template: this.rateCell(),
    },
    {
      id: 'status',
      header: 'Statut',
      text: (r) => STATUS_LABEL[r.status],
      pill: (r) => ({
        label: STATUS_LABEL[r.status],
        tone: r.status === 'A_JOUR' ? 'green' : 'red',
      }),
      filter: [STATUS_LABEL.A_JOUR, STATUS_LABEL.EN_RETARD],
    },
  ]);
  protected readonly rowLabel = (row: CollaboratorRow): string => row.name;
  /** Seuls le chef secteur et la secrétaire ouvrent le planning d'un collaborateur. */
  protected readonly menu = computed(() =>
    this.currentUser.isTappingController() || this.currentUser.isOrdinaryController()
      ? MENU.filter((m) => m.id !== 'planning')
      : MENU,
  );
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
    this.api
      .team(this.year)
      .pipe(
        // Le chef secteur fait partie de la liste : ses propres activités se lisent sans identifiant.
        switchMap((team) =>
          team.length
            ? forkJoin(
                team.map((tech) =>
                  this.api
                    .tracking(this.year, tech.self ? undefined : tech.accountId)
                    .pipe(map((t): Follow => ({ tech, activities: t.activities }))),
                ),
              )
            : of<Follow[]>([]),
        ),
      )
      .subscribe({
        next: (follows) => {
          this.all.set(follows);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failed.set(true);
          this.toast.show(toApiError(error).message, 'error');
        },
      });
  }

  protected choosePoste(value: string): void {
    this.poste.set(value);
    this.collaborator.set(ALL);
  }

  protected chooseLot(value: string): void {
    this.lot.set(value);
    this.collaborator.set(ALL);
  }

  protected todayLabel(): string {
    const [y, m, d] = this.today.split('-');
    return `${d}/${m}/${y}`;
  }

  protected barWidth(pct: number): string {
    return `${pct}%`;
  }

  protected choose(row: CollaboratorRow, action: string): void {
    if (action === 'planning') {
      void this.router.navigate(['/planning/realisation', row.id]);
      return;
    }
    this.openDetail(row);
  }

  protected openDetail(row: CollaboratorRow): void {
    const follows = this.followsSorted();
    this.dialog.open<unknown, SectorCollaboratorPanelData>(SectorCollaboratorPanel, {
      data: {
        follows,
        index: Math.max(
          0,
          follows.findIndex((f) => f.tech.accountId === row.id),
        ),
        today: this.today,
        posteLabel,
      },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  /** Le chef secteur choisit le format ; l'export reprend les lignes affichées (recherche et filtres du tableau compris). */
  protected export(format: string, rows: readonly CollaboratorRow[]): void {
    if (format === 'pdf') {
      void this.exportPdf(rows);
    } else {
      this.exportCsv(rows);
    }
  }

  private async exportPdf(rows: readonly CollaboratorRow[]): Promise<void> {
    const user = this.currentUser.user();
    const poste = this.poste() === ALL ? 'Tous les postes' : posteLabel(this.poste());
    const who = this.collaboratorOptions().find((o) => o.value === this.collaborator())?.label;
    const fonts = await loadMontserrat();
    const bytes = buildSectorPdf(
      {
        totals: this.totals(),
        categories: byCategory(this.scope(), this.today).map((c) => ({
          ...c,
          label: ACTIVITY_CATEGORY_LABEL[c.code as ActivityCategory] ?? c.code,
        })),
        rows,
      },
      {
        title: this.title(),
        sector: this.currentUser.sectorLabel(),
        operator: user.operator.acronym,
        scope: this.collaborator() !== ALL && who ? `${poste} · ${who}` : poste,
        year: this.year,
        generatedOn: formatDate(this.today),
        todayLabel: this.todayLabel(),
      },
      fonts,
    );
    downloadBytes(bytes, `reporting-secteur-${this.today}.pdf`, PDF_MIME);
    this.toast.show('Le PDF est prêt.', 'success');
  }

  private exportCsv(rows: readonly CollaboratorRow[]): void {
    const csv = toCsv(
      [
        'Collaborateur',
        'Matricule',
        'Poste',
        'Prévues',
        'Réalisées',
        'En retard',
        'Taux',
        'Statut',
      ],
      rows.map((r) => [
        r.name,
        r.matricule,
        r.poste,
        String(r.planned),
        String(r.done),
        String(r.late),
        formatPercentRounded(r.rate),
        STATUS_LABEL[r.status],
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporting-secteur-${this.today}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
