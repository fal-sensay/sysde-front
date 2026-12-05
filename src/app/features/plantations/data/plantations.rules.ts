import type { XlsxCell } from '@shared/util/xlsx';

import { STAGE_LABEL, type GeoGeometry, type Plantation } from './plantations.models';

export interface PlantationFilter {
  readonly operator: string;
  readonly sector: string;
  /** Numéro de lot (en texte) ou `ALL` ; absent : pas de filtre de lot. */
  readonly lot?: string;
}

export const ALL = 'ALL';

export function applyFilter(
  rows: readonly Plantation[],
  filter: PlantationFilter,
): readonly Plantation[] {
  return rows.filter(
    (p) =>
      (filter.operator === ALL || p.operator === filter.operator) &&
      (filter.sector === ALL || `${p.operator}/${p.sectorCode}` === filter.sector) &&
      (filter.lot === undefined || filter.lot === ALL || String(p.lot) === filter.lot),
  );
}

export interface PlantationTotals {
  readonly count: number;
  readonly planters: number;
  readonly hectares: number;
  /** Superficie moyenne d'une plantation, 0 sans plantation. */
  readonly averageHectares: number;
  readonly geolocated: number;
  /** Part des plantations géolocalisées, entre 0 et 1. */
  readonly geolocatedRate: number;
}

export function totalsOf(rows: readonly Plantation[]): PlantationTotals {
  const geolocated = rows.filter((p) => p.geolocated).length;
  const hectares = rows.reduce((sum, p) => sum + p.hectares, 0);
  return {
    count: rows.length,
    planters: new Set(rows.map((p) => p.planter.name)).size,
    hectares,
    averageHectares: rows.length ? hectares / rows.length : 0,
    geolocated,
    geolocatedRate: rows.length ? geolocated / rows.length : 0,
  };
}

/** En-têtes et lignes de l'export Excel : une ligne par plantation, sans contact ni pièce du planteur. */
export const EXPORT_HEADER = [
  'Opérateur',
  'Secteur',
  'Lot',
  'Section',
  'Code',
  'Nom',
  'N° national',
  'Planteur',
  'N° national du planteur',
  'Village',
  'Superficie (ha)',
  'Année de plantation',
  'Année de saignée',
  'Année de destruction',
  'Clone',
  'État',
  'Géolocalisée',
  'Code de géoréférencement',
] as const;

export function exportRows(rows: readonly Plantation[]): readonly (readonly XlsxCell[])[] {
  return rows.map((p) => [
    p.operator,
    `${p.sectorCode} ${p.sectorName}`.trim(),
    p.lot,
    p.sectionName ?? 'Non affectée',
    p.code,
    p.name,
    p.nationalNumber,
    p.planter.name,
    p.planter.nationalNumber,
    p.village,
    p.hectares,
    p.plantedYear || null,
    p.tappingYear,
    p.destroyedYear,
    p.clone,
    STAGE_LABEL[p.stage],
    p.geolocated ? 'Oui' : 'Non',
    p.geoCode,
  ]);
}

/** Nom du fichier d'export : l'opérateur (ou « tous ») et la date du jour. */
export function exportFileName(operator: string, today: string): string {
  const scope = operator === ALL ? 'tous-operateurs' : operator.replace(/[^\w-]+/g, '-');
  return `plantations-${scope}-${today}.xlsx`;
}

/** Âge, années de saignée et frise de la vie d'une plantation, à partir de ses trois années. */
export interface PlantationLife {
  /** Âge en années ; absent sans année de plantation. */
  readonly age?: number;
  /** Années de saignée écoulées (jusqu'à la destruction le cas échéant) ; absent si elle n'a pas commencé. */
  readonly tappingYears?: number;
  /** La saignée commence plus tard que l'année en cours. */
  readonly tappingUpcoming: boolean;
  /** Largeurs et position, en pour cent de la frise (absent sans année de plantation). */
  readonly timeline?: {
    readonly youngPercent: number;
    readonly tappedPercent: number;
    readonly nowPercent: number;
    readonly start: number;
    readonly end: number;
  };
}

/**
 * Vie d'une plantation. La frise va de la plantation à la fin de la destruction ou, sans destruction, un peu
 * au-delà de l'année en cours (un quart de la durée, deux ans au moins) : le reste est « à venir ».
 */
export function lifeOf(
  p: Pick<Plantation, 'plantedYear' | 'tappingYear' | 'destroyedYear'>,
  currentYear: number,
): PlantationLife {
  const tapping = p.tappingYear;
  const destroyed = p.destroyedYear;
  const upcoming = tapping !== undefined && tapping > currentYear;
  const tappingYears =
    tapping !== undefined && tapping <= currentYear
      ? Math.max(0, (destroyed && destroyed < currentYear ? destroyed : currentYear) - tapping)
      : undefined;
  const planted = p.plantedYear;
  if (!planted) {
    return { tappingYears, tappingUpcoming: upcoming };
  }
  const reach = Math.max(currentYear, destroyed ?? 0, tapping ?? 0);
  const end = destroyed ?? reach + Math.max(2, Math.ceil((reach - planted) / 4));
  const total = Math.max(1, end - planted);
  const pct = (years: number): number => Math.max(0, Math.min(100, (years * 100) / total));
  const youngEnd = tapping ?? destroyed ?? currentYear;
  const tappedEnd = destroyed ?? Math.max(currentYear, tapping ?? 0);
  return {
    age: Math.max(0, currentYear - planted),
    tappingYears,
    tappingUpcoming: upcoming,
    timeline: {
      youngPercent: pct(Math.max(0, youngEnd - planted)),
      tappedPercent: tapping !== undefined ? pct(Math.max(0, tappedEnd - tapping)) : 0,
      nowPercent: pct(currentYear - planted),
      start: planted,
      end,
    },
  };
}

/** Une ligne d'une répartition : plantations et hectares d'un opérateur, d'un secteur ou d'un état. */
export interface ShareRow {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly hectares: number;
  /** Part des hectares, en pour cent entier ; la somme fait 100 (plus fort reste). */
  readonly percent: number;
}

/** Pourcentages entiers de `values` dont la somme fait 100 ; tout à zéro si le total est nul. */
export function wholePercents(values: readonly number[]): readonly number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) {
    return values.map(() => 0);
  }
  const exact = values.map((v) => (v * 100) / total);
  const result = exact.map(Math.floor);
  let missing = 100 - result.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (missing <= 0) {
      break;
    }
    result[index] = (result[index] ?? 0) + 1;
    missing -= 1;
  }
  return result;
}

/** Regroupe les plantations par clé ; les groupes les plus étendus d'abord (hectares, puis libellé). */
export function shareBy(
  rows: readonly Plantation[],
  keyOf: (p: Plantation) => { readonly key: string; readonly label: string },
): readonly ShareRow[] {
  const groups = new Map<string, { label: string; count: number; hectares: number }>();
  for (const p of rows) {
    const { key, label } = keyOf(p);
    const group = groups.get(key) ?? { label, count: 0, hectares: 0 };
    group.count += 1;
    group.hectares += p.hectares;
    groups.set(key, group);
  }
  const sorted = [...groups.entries()]
    .map(([key, g]) => ({ key, ...g }))
    .sort((a, b) => b.hectares - a.hectares || a.label.localeCompare(b.label, 'fr'));
  const percents = wholePercents(sorted.map((g) => g.hectares));
  return sorted.map((g, i) => ({ ...g, percent: percents[i] ?? 0 }));
}

// ───────────────────────── Affectation des plantations aux sections ─────────────────────────

/** Section, lot et secteur de SysDE, réduits à ce que l'affectation utilise. */
export interface SectionRef {
  readonly id: string;
  readonly lotId: string;
  readonly name: string;
}
export interface LotRef {
  readonly id: string;
  readonly sectorId: string;
  readonly number: number;
}
export interface SectorRef {
  readonly id: string;
  readonly code: string;
}

/**
 * Sections où une plantation peut être affectée : celles du lot (même numéro, même secteur) où
 * elle se trouve.
 */
export function sectionsFor(
  plantation: Pick<Plantation, 'sectorCode' | 'lot'>,
  sections: readonly SectionRef[],
  lots: readonly LotRef[],
  sectors: readonly SectorRef[],
): readonly SectionRef[] {
  const sector = sectors.find((s) => s.code === plantation.sectorCode);
  if (!sector) {
    return [];
  }
  const lotIds = new Set(
    lots.filter((l) => l.sectorId === sector.id && l.number === plantation.lot).map((l) => l.id),
  );
  return sections
    .filter((s) => lotIds.has(s.lotId))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// ───────────────────────── Saisie d'une plantation ─────────────────────────

/** Contrôle des années saisies (mêmes règles que le serveur) ; renvoie le message, ou `null` si tout va bien. */
export function checkYears(
  planted: number | null,
  tapping: number | null,
  destroyed: number | null,
  currentYear = new Date().getFullYear(),
): string | null {
  const limit = currentYear + 1;
  for (const year of [planted, tapping, destroyed]) {
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > limit)) {
      return `Une année doit être comprise entre 1900 et ${limit}.`;
    }
  }
  if (planted !== null && tapping !== null && tapping < planted) {
    return 'L’année de saignée doit être postérieure à l’année de plantation.';
  }
  if (planted !== null && destroyed !== null && destroyed < planted) {
    return 'L’année de destruction doit être postérieure à l’année de plantation.';
  }
  if (tapping !== null && destroyed !== null && destroyed < tapping) {
    return 'L’année de destruction doit être postérieure à l’année de saignée.';
  }
  return null;
}

/**
 * Contour d'un fichier GeoJSON : un polygone, un multi-polygone, ou une entité (ou une collection d'entités)
 * qui en porte un. Lève une `Error` au message affichable si le fichier ne convient pas ; la validité géométrique
 * (polygone qui se croise, coordonnées hors du globe) est jugée par le serveur.
 */
export function geometryFromGeoJson(text: string): GeoGeometry {
  let node: unknown;
  try {
    node = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier n’est pas un GeoJSON lisible.');
  }
  const found = firstPolygon(node);
  if (!found) {
    throw new Error(
      'Aucun polygone dans ce fichier : un contour (Polygon ou MultiPolygon) est attendu.',
    );
  }
  return found;
}

function firstPolygon(node: unknown): GeoGeometry | null {
  if (!node || typeof node !== 'object') {
    return null;
  }
  const n = node as {
    type?: unknown;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown;
  };
  if ((n.type === 'Polygon' || n.type === 'MultiPolygon') && Array.isArray(n.coordinates)) {
    return { type: n.type, coordinates: n.coordinates };
  }
  if (n.type === 'Feature') {
    return firstPolygon(n.geometry);
  }
  if (n.type === 'FeatureCollection' && Array.isArray(n.features)) {
    for (const feature of n.features) {
      const found = firstPolygon(feature);
      if (found) {
        return found;
      }
    }
  }
  return null;
}
