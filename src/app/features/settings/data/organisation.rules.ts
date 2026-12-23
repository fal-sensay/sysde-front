import type { Plantation } from '../../plantations/data/plantations.models';
import type { Group, Lot, Section, User } from './settings.models';
import { normalizeLabel } from './settings.rules';

/** Une section telle que l'écran « Sections » la présente : ses chiffres sont déjà calculés. */
export interface SectionView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly lotId: string;
  readonly lotNumber: number;
  readonly monitorId: string | null;
  readonly monitorName: string | null;
  readonly villages: readonly string[];
  readonly groups: readonly Group[];
  /** Plantations vivantes affectées à la section. */
  readonly plantations: number;
  readonly hectares: number;
}

export type QuickFilter = 'none' | 'no-monitor' | 'no-plantation' | 'no-section';
export type GroupBy = 'lot' | 'monitor';

export interface SectionFilters {
  /** Texte cherché dans le nom de la section, le moniteur, les villages et les groupes. */
  readonly query: string;
  /** Numéro de lot, ou `null` pour tous. */
  readonly lot: number | null;
  readonly quick: QuickFilter;
}

const fullName = (user: User): string => `${user.lastName} ${user.firstName}`;

/** Sections prêtes à afficher : moniteur nommé, groupes et plantations rattachés. Les détruites ne comptent pas. */
export function buildSectionViews(
  sections: readonly Section[],
  groups: readonly Group[],
  lots: readonly Lot[],
  users: readonly User[],
  plantations: readonly Plantation[],
): readonly SectionView[] {
  const lotNumber = new Map(lots.map((l) => [l.id, l.number]));
  const monitorById = new Map(users.map((u) => [u.id, u]));
  return sections
    .map((s): SectionView => {
      const mine = plantations.filter((p) => p.sectionId === s.id && p.stage !== 'DETRUITE');
      const monitor = s.monitorId ? monitorById.get(s.monitorId) : undefined;
      return {
        id: s.id,
        name: s.name,
        description: s.description,
        lotId: s.lotId,
        lotNumber: lotNumber.get(s.lotId) ?? 0,
        monitorId: s.monitorId,
        monitorName: monitor ? fullName(monitor) : s.monitorId ? 'Moniteur' : null,
        villages: s.villages,
        groups: groups.filter((g) => g.sectionId === s.id),
        plantations: mine.length,
        hectares: Math.round(mine.reduce((sum, p) => sum + p.hectares, 0) * 10) / 10,
      };
    })
    .sort((a, b) => a.lotNumber - b.lotNumber || a.name.localeCompare(b.name, 'fr'));
}

/**
 * Pourquoi une section correspond à la recherche : « Section », « Moniteur : … », « Village : … », « Groupe : … ».
 * Casse et accents ignorés ; liste vide si rien ne correspond (ou si la recherche est vide).
 */
export function matchReasons(view: SectionView, query: string): readonly string[] {
  const wanted = normalizeLabel(query);
  if (!wanted) {
    return [];
  }
  const reasons: string[] = [];
  if (normalizeLabel(view.name).includes(wanted)) {
    reasons.push('Section');
  }
  if (view.monitorName && normalizeLabel(view.monitorName).includes(wanted)) {
    reasons.push(`Moniteur : ${view.monitorName}`);
  }
  for (const village of view.villages) {
    if (normalizeLabel(village).includes(wanted)) {
      reasons.push(`Village : ${village}`);
    }
  }
  for (const group of view.groups) {
    if (normalizeLabel(group.name).includes(wanted)) {
      reasons.push(`Groupe : ${group.name}`);
    }
  }
  return reasons;
}

/** Applique la recherche, le lot et le filtre rapide. */
export function filterSections(
  views: readonly SectionView[],
  filters: SectionFilters,
): readonly SectionView[] {
  const searching = normalizeLabel(filters.query) !== '';
  return views.filter(
    (v) =>
      (filters.lot === null || v.lotNumber === filters.lot) &&
      filters.quick !== 'no-section' &&
      (filters.quick !== 'no-monitor' || v.monitorId === null) &&
      (filters.quick !== 'no-plantation' || v.plantations === 0) &&
      (!searching || matchReasons(v, filters.query).length > 0),
  );
}

/** Ordre d'affichage : par lot (puis nom), ou par moniteur (nom du moniteur ; sans moniteur en dernier). */
export function orderSections(views: readonly SectionView[], by: GroupBy): readonly SectionView[] {
  return [...views].sort((a, b) => {
    if (by === 'lot') {
      return a.lotNumber - b.lotNumber || a.name.localeCompare(b.name, 'fr');
    }
    if (!a.monitorName !== !b.monitorName) {
      return a.monitorName ? -1 : 1;
    }
    return (
      (a.monitorName ?? '').localeCompare(b.monitorName ?? '', 'fr') ||
      a.name.localeCompare(b.name, 'fr')
    );
  });
}

export interface SectionBucket {
  readonly key: string;
  /** « Lot 2 » ou nom du moniteur ; `null` pour « Sans moniteur ». */
  readonly label: string | null;
  readonly sections: readonly SectionView[];
  readonly hectares: number;
}

/** Regroupe des sections déjà ordonnées (par lot ou par moniteur) en blocs consécutifs. */
export function bucketSections(
  ordered: readonly SectionView[],
  by: GroupBy,
): readonly SectionBucket[] {
  const buckets: { key: string; label: string | null; sections: SectionView[] }[] = [];
  for (const view of ordered) {
    const key = by === 'lot' ? `lot-${view.lotNumber}` : `mon-${view.monitorId ?? 'none'}`;
    const label = by === 'lot' ? `Lot ${view.lotNumber}` : view.monitorName;
    const last = buckets[buckets.length - 1];
    if (last && last.key === key) {
      last.sections.push(view);
    } else {
      buckets.push({ key, label, sections: [view] });
    }
  }
  return buckets.map((b) => ({
    ...b,
    hectares: Math.round(b.sections.reduce((sum, s) => sum + s.hectares, 0) * 10) / 10,
  }));
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pages: number;
  /** Rang (à partir de 1) du premier et du dernier élément affichés ; 0 s'il n'y en a pas. */
  readonly from: number;
  readonly to: number;
  readonly total: number;
}

/** Page `page` (à partir de 1, ramenée dans les bornes) d'une liste. */
export function paginate<T>(items: readonly T[], page: number, size: number): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  const slice = items.slice(start, start + size);
  return {
    items: slice,
    page: current,
    pages,
    from: slice.length ? start + 1 : 0,
    to: start + slice.length,
    total: items.length,
  };
}

/** Plantations d'un lot que la section peut recevoir : vivantes, sans section, du lot de la section. */
export function assignablePlantations(
  plantations: readonly Plantation[],
  lotNumber: number,
  sectorCode: string,
): readonly Plantation[] {
  return plantations.filter(
    (p) =>
      !p.sectionId && p.stage !== 'DETRUITE' && p.lot === lotNumber && p.sectorCode === sectorCode,
  );
}

/** Plantations déjà affectées à la section (vivantes). */
export function plantationsOfSection(
  plantations: readonly Plantation[],
  sectionId: string,
): readonly Plantation[] {
  return plantations.filter((p) => p.sectionId === sectionId && p.stage !== 'DETRUITE');
}
