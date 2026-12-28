import type { Plantation } from '../../plantations/data/plantations.models';

/** Superficie d'un lot, en hectares, répartie entre plantations en saignée (CER) et jeunes plantations (CNER). */
export interface LotArea {
  readonly lot: number;
  /** En saignée (CER). */
  readonly tapping: number;
  /** Jeunes plantations (CNER). */
  readonly young: number;
  readonly total: number;
  /** Intitulé de la ligne quand ce n'est pas « Lot n » (superficie par secteur : `lot` vaut alors 0). */
  readonly label?: string;
  /** Part de la superficie géolocalisée, en % entier (superficie par secteur seulement). */
  readonly geoShare?: number;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;

/**
 * Superficie par lot, en hectares. Les plantations détruites ne comptent pas ; un lot sans plantation vivante n'apparaît
 * pas. Les lots sont triés par numéro.
 */
export function areaByLot(plantations: readonly Plantation[]): LotArea[] {
  const lots = new Map<number, { tapping: number; young: number }>();
  for (const plantation of plantations) {
    if (plantation.stage === 'DETRUITE') {
      continue;
    }
    const area = lots.get(plantation.lot) ?? { tapping: 0, young: 0 };
    if (plantation.stage === 'SAIGNEE') {
      area.tapping += plantation.hectares;
    } else {
      area.young += plantation.hectares;
    }
    lots.set(plantation.lot, area);
  }
  return [...lots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([lot, { tapping, young }]) => ({
      lot,
      tapping: tenth(tapping),
      young: tenth(young),
      total: tenth(tapping + young),
    }));
}

/** Total du secteur : en saignée, jeunes plantations et ensemble. */
export function totalArea(lots: readonly LotArea[]): Omit<LotArea, 'lot'> {
  const tapping = lots.reduce((sum, l) => sum + l.tapping, 0);
  const young = lots.reduce((sum, l) => sum + l.young, 0);
  return { tapping: tenth(tapping), young: tenth(young), total: tenth(tapping + young) };
}

/** Superficie par secteur (chef de département), détruites exclues, du plus grand secteur au plus petit. */
export function areaBySector(plantations: readonly Plantation[]): LotArea[] {
  const sectors = new Map<string, { label: string; tapping: number; young: number; geo: number }>();
  for (const plantation of plantations) {
    if (plantation.stage === 'DETRUITE') {
      continue;
    }
    const area = sectors.get(plantation.sectorCode) ?? {
      label: plantation.sectorName
        ? `${plantation.sectorCode} · ${plantation.sectorName}`
        : plantation.sectorCode,
      tapping: 0,
      young: 0,
      geo: 0,
    };
    if (plantation.geolocated) {
      area.geo += plantation.hectares;
    }
    if (plantation.stage === 'SAIGNEE') {
      area.tapping += plantation.hectares;
    } else {
      area.young += plantation.hectares;
    }
    sectors.set(plantation.sectorCode, area);
  }
  return [...sectors.values()]
    .map(({ label, tapping, young, geo }) => ({
      lot: 0,
      label,
      tapping: tenth(tapping),
      young: tenth(young),
      total: tenth(tapping + young),
      geoShare: tapping + young > 0 ? Math.round((geo * 100) / (tapping + young)) : 0,
    }))
    .sort((a, b) => b.total - a.total || (a.label ?? '').localeCompare(b.label ?? '', 'fr'));
}

/** Superficie par opérateur (administrateur), détruites exclues, du plus grand opérateur au plus petit. */
export function areaByOperator(plantations: readonly Plantation[]): LotArea[] {
  const operators = new Map<string, { tapping: number; young: number }>();
  for (const plantation of plantations) {
    if (plantation.stage === 'DETRUITE') {
      continue;
    }
    const area = operators.get(plantation.operator) ?? { tapping: 0, young: 0 };
    if (plantation.stage === 'SAIGNEE') {
      area.tapping += plantation.hectares;
    } else {
      area.young += plantation.hectares;
    }
    operators.set(plantation.operator, area);
  }
  return [...operators.entries()]
    .map(([label, { tapping, young }]) => ({
      lot: 0,
      label,
      tapping: tenth(tapping),
      young: tenth(young),
      total: tenth(tapping + young),
    }))
    .sort((a, b) => b.total - a.total || (a.label ?? '').localeCompare(b.label ?? '', 'fr'));
}
