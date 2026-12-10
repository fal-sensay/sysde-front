import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { SkeletonComponent } from '@shared/ui/skeleton/skeleton.component';

import type { Lot, Sector } from '../data/settings.models';
import { SettingsStore } from '../state/settings.store';
import { LotDialog } from './lots.dialog';
import { SectorDialog } from './sectors.dialog';

/** Panneau latéral qui s'encastre à droite de l'écran. */
const PANEL = {
  panelClass: 'ui-drawer-panel',
  width: 'min(520px, 100vw)',
  height: '100%',
  maxHeight: '100vh',
  backdropClass: 'ui-dialog-backdrop',
} as const;

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Secteurs et lots en deux volets : les secteurs à gauche, les lots du secteur choisi à droite. C'est de la configuration
 * pure : qui encadre quels lots se règle dans l'onglet Attributions.
 */
@Component({
  selector: 'sysde-sectors-lots-section',
  imports: [ButtonComponent, CardComponent, EmptyStateComponent, IconComponent, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sectors-lots.section.html',
  styleUrl: './sectors-lots.section.scss',
})
export class SectorsLotsSection {
  protected readonly store = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly query = signal('');
  private readonly chosenId = signal('');

  protected readonly sectors = computed(() =>
    [...this.store.sectors()].sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true })),
  );

  private readonly lotsBySector = computed(() => {
    const map = new Map<string, Lot[]>();
    for (const lot of this.store.lots.items()) {
      map.set(lot.sectorId, [...(map.get(lot.sectorId) ?? []), lot]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.number - b.number);
    }
    return map;
  });

  /** Secteurs qui passent la recherche : code, nom, numéro ou description d'un de leurs lots. */
  protected readonly shown = computed(() => {
    const term = normalize(this.query().trim());
    if (!term) {
      return this.sectors();
    }
    return this.sectors().filter((s) =>
      normalize(
        `${s.code} ${s.name} ${this.lotsOf(s)
          .map((l) => `${l.number} ${l.description}`)
          .join(' ')}`,
      ).includes(term),
    );
  });

  /** Le secteur choisi reste affiché même si la recherche l'écarte de la liste ; par défaut, le premier. */
  protected readonly selected = computed<Sector | undefined>(
    () => this.sectors().find((s) => s.id === this.chosenId()) ?? this.sectors()[0],
  );

  protected readonly selectedLots = computed(() => {
    const s = this.selected();
    return s ? this.lotsOf(s) : [];
  });

  /** Numérotation globale : continue (1 à n) ou avec des numéros libres. */
  protected readonly numbering = computed(() => {
    const numbers = this.store.lots.items().map((l) => l.number);
    const total = numbers.length;
    const max = numbers.reduce((a, n) => Math.max(a, n), 0);
    return { total, max, continuous: total === max };
  });

  protected lotsOf(sector: Sector): readonly Lot[] {
    return this.lotsBySector().get(sector.id) ?? [];
  }

  protected range(sector: Sector): string {
    const lots = this.lotsOf(sector);
    if (lots.length === 0) {
      return 'Aucun lot';
    }
    const first = lots[0]?.number;
    const last = lots.at(-1)?.number;
    return `${lots.length} lot${lots.length > 1 ? 's' : ''} · n° ${first}–${last}`;
  }

  protected choose(sector: Sector): void {
    this.chosenId.set(sector.id);
  }

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected openSector(item: Sector | null): void {
    this.dialog.open(SectorDialog, { data: { item }, ...PANEL, injector: this.injector });
  }

  protected openLot(item: Lot | null): void {
    this.dialog.open(LotDialog, {
      data: { item, sectorId: this.selected()?.id },
      ...PANEL,
      injector: this.injector,
    });
  }
}
