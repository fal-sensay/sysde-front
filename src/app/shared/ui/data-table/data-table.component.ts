import { NgTemplateOutlet } from '@angular/common';
import type { TemplateRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';

import type { Tone } from '@shared/models/tone';

import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { IconComponent } from '../icon/icon.component';
import type { IconName } from '../icon/icon.registry';
import { PaginationComponent } from '../pagination/pagination.component';
import { SkeletonComponent } from '../skeleton/skeleton.component';
import { StatusPillComponent } from '../status-pill/status-pill.component';

export interface TableColumn<T> {
  readonly id: string;
  readonly header: string;
  /** Texte de la cellule (également utilisé par la recherche). */
  readonly text: (row: T) => string;
  /** Seconde ligne, plus discrète. */
  readonly sub?: (row: T) => string;
  /** Affiche la cellule sous forme de pastille (remplace `text` à l'écran). */
  /** Garde le texte de la cellule sur une seule ligne (matricule, numéro…). */
  readonly nowrap?: boolean;
  /** Centre l'en-tête et les valeurs de la colonne (chiffres). */
  readonly center?: boolean;
  /** Largeur indicative de la colonne (ex. `'110px'`, `'35%'`) ; sinon le navigateur répartit. */
  readonly width?: string;
  /**
   * Zone de filtre sous l'en-tête : `'text'` (contient) ou une liste de valeurs exactes
   * (liste déroulante). Utilisée seulement si le tableau active `columnFilters`.
   */
  readonly filter?: 'text' | 'number' | readonly string[];
  /** Valeur numérique de la ligne, pour un filtre `'number'` (comparaison >, <, >=, <=, =). */
  readonly value?: (row: T) => number;
  /** Filtre `'number'` sans comparateur : la valeur saisie doit être égale à celle de la ligne. */
  readonly exact?: boolean;
  readonly pill?: (row: T) => { readonly label: string; readonly tone: Tone };
  /** Rendu libre de la cellule (puces, logo…) ; `text` sert alors à la recherche et au filtre. */
  readonly template?: TemplateRef<{ $implicit: T }>;
  /** Filtre personnalisé de la colonne (sinon : « contient » sur `text` et `sub`). */
  readonly match?: (row: T, value: string) => boolean;
}

/** Demande de page d'un tableau piloté par le serveur : page (base 0), taille, recherche et filtres par colonne. */
export interface TableQuery {
  readonly page: number;
  readonly size: number;
  readonly q: string;
  /** Valeur saisie dans la zone de filtre de chaque colonne (par identifiant de colonne), vides exclues. */
  readonly filters: Readonly<Record<string, string>>;
}

/** Délai avant d'envoyer une demande, pour ne pas interroger le serveur à chaque frappe. */
const QUERY_DELAY_MS = 250;

/** Comparateurs d'un filtre numérique, dans l'ordre proposé à l'écran. */
export const NUMBER_OPERATORS = ['>=', '<=', '>', '<', '='] as const;
type NumberOperator = (typeof NUMBER_OPERATORS)[number];

/** Une valeur de filtre numérique s'écrit « opérateur + nombre » (ex. « >=50 ») ; le serveur la reçoit telle quelle. */
function matchesNumber(value: number, encoded: string): boolean {
  const op = NUMBER_OPERATORS.find((o) => encoded.startsWith(o));
  const target = Number(encoded.slice(op?.length ?? 0).replace(',', '.'));
  if (!op || Number.isNaN(target)) {
    return true;
  }
  switch (op) {
    case '>=':
      return value >= target;
    case '<=':
      return value <= target;
    case '>':
      return value > target;
    case '<':
      return value < target;
    default:
      return value === target;
  }
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Tableau de données : recherche, pagination, états vide et chargement.
 * Le bouton de création est projeté dans `[tableActions]`.
 *
 * Deux modes. Par défaut, `rows` contient tout et le tableau filtre et pagine lui-même. Avec `serverTotal`, `rows` ne contient
 * que la page affichée : le tableau ne filtre ni ne pagine, il émet `queryChange` (après un court délai) à chaque changement
 * de page, de recherche ou de filtre, et le parent recharge la page correspondante.
 */
@Component({
  selector: 'ui-data-table',
  imports: [
    EmptyStateComponent,
    IconComponent,
    NgTemplateOutlet,
    PaginationComponent,
    SkeletonComponent,
    StatusPillComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ui-data-table',
    '[class.solid-filters]': 'solidFilters()',
    '[class.outlined-search]': 'outlinedSearch()',
  },
  templateUrl: './data-table.component.html',
  styleUrl: './data-table.component.scss',
})
export class DataTableComponent<T extends { readonly id: string }> {
  readonly columns = input.required<readonly TableColumn<T>[]>();
  readonly rows = input.required<readonly T[]>();
  /** Intitulé accessible du tableau. */
  readonly caption = input.required<string>();
  /** Nom d'une ligne, pour le bouton « Modifier … ». */
  readonly rowLabel = input.required<(row: T) => string>();
  readonly loading = input(false);
  /**
   * Contenu de la dernière colonne, par ligne (ex. un menu « Options ») ; remplace le bouton
   * « Modifier ». Le modèle reçoit la ligne en `let-row`.
   */
  readonly rowActions = input<TemplateRef<{ $implicit: T }> | null>(null);
  /** En-tête de la dernière colonne quand `rowActions` est fourni. */
  readonly actionsHeader = input('Action');
  /** Affiche, sous l'en-tête, une zone de filtre pour chaque colonne qui en déclare une. */
  readonly columnFilters = input(false);
  /** Affiche le bouton « Modifier » de chaque ligne. */
  readonly editable = input(true);
  /** Début de l'intitulé du bouton de chaque ligne (« Modifier », « Examiner »…). */
  readonly editLabel = input('Modifier');
  readonly editIcon = input<IconName>('edit');
  readonly searchPlaceholder = input('Rechercher…');
  /** Affiche la zone de recherche globale ; masquée, il reste les filtres par colonne. */
  readonly searchable = input(true);
  /** Zone de filtres dans le même vert plein que l'en-tête (les champs restent blancs). */
  readonly solidFilters = input(false);
  /** Contour vert bien visible autour de la zone de recherche globale. */
  readonly outlinedSearch = input(false);
  /**
   * Présentation en cartes : avec un modèle, la barre d'outils propose « Frise » (une carte par ligne,
   * sous les mêmes en-têtes et filtres) ou « Liste » (le tableau). Le modèle reçoit la ligne en `let-row`.
   */
  readonly cardTemplate = input<TemplateRef<{ $implicit: T }> | null>(null);
  readonly emptyTitle = input('Aucun élément');
  readonly emptyDescription = input("Rien n'a encore été enregistré.");

  /** Nombre total de lignes côté serveur ; active le mode « serveur » (voir la description du composant). */
  readonly serverTotal = input<number | null>(null);

  readonly rowEdit = output<T>();
  /** Mode serveur : la page, la recherche ou un filtre a changé. */
  readonly queryChange = output<TableQuery>();

  protected readonly view = signal<'cards' | 'table'>('cards');
  protected readonly showCards = computed(
    () => this.cardTemplate() !== null && this.view() === 'cards',
  );

  protected readonly query = signal('');
  protected readonly requestedPage = signal(0);
  protected readonly pageSize = signal(10);
  protected readonly skeletons = [0, 1, 2, 3, 4];

  /** Valeur saisie dans la zone de filtre de chaque colonne (par identifiant de colonne). */
  protected readonly columnQuery = signal<Readonly<Record<string, string>>>({});

  protected readonly hasColumnFilter = computed(() =>
    Object.values(this.columnQuery()).some((value) => value.trim() !== ''),
  );

  protected readonly server = computed(() => this.serverTotal() !== null);

  protected readonly filtered = computed(() => {
    if (this.server()) {
      return this.rows();
    }
    const term = normalize(this.query().trim());
    const columns = this.columns();
    const perColumn = this.columnFilters()
      ? columns
          .map((column) => ({ column, value: (this.columnQuery()[column.id] ?? '').trim() }))
          .filter(({ column, value }) => column.filter && value !== '')
      : [];
    if (!term && perColumn.length === 0) {
      return this.rows();
    }
    return this.rows().filter(
      (row) =>
        (!term ||
          columns.some((column) =>
            normalize(`${column.text(row)} ${column.sub?.(row) ?? ''}`).includes(term),
          )) &&
        perColumn.every(({ column, value }) =>
          Array.isArray(column.filter)
            ? column.text(row) === value
            : column.filter === 'number'
              ? matchesNumber(column.value?.(row) ?? Number.NaN, value)
              : column.match
                ? column.match(row, value)
                : normalize(`${column.text(row)} ${column.sub?.(row) ?? ''}`).includes(
                    normalize(value),
                  ),
        ),
    );
  });

  /** Lignes qui passent la recherche et les filtres de colonne, toutes pages confondues (pour un export). */
  readonly filteredRows = computed(() => this.filtered());

  /** Lignes que la pagination compte : toutes celles du serveur, ou celles qui passent les filtres locaux. */
  protected readonly total = computed(() => this.serverTotal() ?? this.filtered().length);

  /** Aucune ligne et aucun critère : le tableau n'a rien à montrer (le vide ne vient pas d'un filtre). */
  protected readonly nothingToShow = computed(() =>
    this.server()
      ? this.total() === 0 && this.query().trim() === '' && !this.hasColumnFilter()
      : this.rows().length === 0,
  );

  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );

  protected readonly page = computed(() => Math.min(this.requestedPage(), this.pageCount() - 1));

  protected readonly visible = computed(() => {
    const start = this.page() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  constructor() {
    // Mode serveur : une demande par changement, groupée pour ne pas suivre chaque frappe.
    effect((onCleanup) => {
      if (!this.server()) {
        return;
      }
      const filters = Object.fromEntries(
        Object.entries(this.columnQuery())
          .map(([id, value]) => [id, value.trim()] as const)
          .filter(([, value]) => value !== ''),
      );
      const request: TableQuery = {
        page: this.page(),
        size: this.pageSize(),
        q: this.query().trim(),
        filters,
      };
      const timer = setTimeout(() => this.queryChange.emit(request), QUERY_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected onColumnFilter(id: string, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.columnQuery.update((current) => ({ ...current, [id]: value }));
    this.requestedPage.set(0);
  }

  /** Comparateur et nombre saisis d'un filtre numérique ; le filtre n'agit qu'une fois le nombre saisi. */
  protected readonly numberOperator = signal<Readonly<Record<string, NumberOperator>>>({});
  protected readonly numberValue = signal<Readonly<Record<string, string>>>({});
  protected readonly numberOperators = NUMBER_OPERATORS;

  protected onNumberFilter(id: string, part: 'op' | 'value', event: Event, exact = false): void {
    const raw = (event.target as HTMLInputElement | HTMLSelectElement).value;
    if (part === 'op') {
      this.numberOperator.update((c) => ({ ...c, [id]: raw as NumberOperator }));
    } else {
      this.numberValue.update((c) => ({ ...c, [id]: raw }));
    }
    const op = exact ? '=' : (this.numberOperator()[id] ?? '>=');
    const value = (this.numberValue()[id] ?? '').trim();
    this.columnQuery.update((c) => ({ ...c, [id]: value === '' ? '' : `${op}${value}` }));
    this.requestedPage.set(0);
  }

  protected clearColumnFilters(): void {
    this.numberOperator.set({});
    this.numberValue.set({});
    this.columnQuery.set({});
    this.requestedPage.set(0);
  }

  protected listOf(column: TableColumn<T>): readonly string[] {
    return Array.isArray(column.filter) ? column.filter : [];
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.requestedPage.set(0);
  }
}
