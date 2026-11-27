import type { GeoGeometry, Plantation } from './plantations.models';

export interface PlantationFilter {
  readonly operator: string;
  readonly sector: string;
}

export const ALL = 'ALL';

export function applyFilter(
  rows: readonly Plantation[],
  filter: PlantationFilter,
): readonly Plantation[] {
  return rows.filter(
    (p) =>
      (filter.operator === ALL || p.operator === filter.operator) &&
      (filter.sector === ALL || `${p.operator}/${p.sectorCode}` === filter.sector),
  );
}

export interface PlantationTotals {
  readonly count: number;
  readonly planters: number;
  readonly hectares: number;
  /** Part des plantations géolocalisées, entre 0 et 1. */
  readonly geolocatedRate: number;
}

export function totalsOf(rows: readonly Plantation[]): PlantationTotals {
  const geolocated = rows.filter((p) => p.geolocated).length;
  return {
    count: rows.length,
    planters: new Set(rows.map((p) => p.planter.name)).size,
    hectares: rows.reduce((sum, p) => sum + p.hectares, 0),
    geolocatedRate: rows.length ? geolocated / rows.length : 0,
  };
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
