import { wholePercents } from '@shared/util/percent';

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import type {
  ActivityFamily,
  AnalysisCell,
  DepartmentAnalysis,
} from './department-analysis.models';

export interface Tally {
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Prévues, ni réalisées ni en retard. */
  readonly remaining: number;
}

/** Parts en pour cent entier, de somme 100 (tout à zéro sans activité). */
export interface Split {
  readonly done: number;
  readonly late: number;
  readonly remaining: number;
}

export interface BreakdownRow extends Tally {
  readonly key: string;
  readonly label: string;
  readonly split: Split;
}

/** Teinte d'un taux : à jour (≥ 90 %), léger retard (≥ 75 %), en retard ; neutre sans activité (mêmes seuils que le back). */
export type RateTone = 'green' | 'amber' | 'red' | 'neutral';

/** Une ligne de comparaison : un lot (vue d'un secteur) ou un secteur (vue de tout le département). */
export interface UnitRow {
  /** Numéro du lot (texte) ou identifiant du secteur : ce que renvoie un clic. */
  readonly key: string;
  readonly label: string;
  readonly planned: number;
  readonly rate: number | null;
  readonly tone: RateTone;
}

export interface AnalysisView {
  /** Lot choisi, `null` pour tous les lots du secteur. */
  readonly lot: number | null;
  readonly total: Tally;
  readonly split: Split;
  /** Taux de réalisation de la sélection (0 à 1), `null` sans activité prévue. */
  readonly rate: number | null;
  readonly families: readonly BreakdownRow[];
  readonly posts: readonly BreakdownRow[];
  /** `lot` : un taux par lot du secteur ; `sector` : un taux par secteur du département. */
  readonly unitKind: 'lot' | 'sector';
  /** Toujours toutes les lignes (tous les lots, ou tous les secteurs), quel que soit le lot choisi. */
  readonly units: readonly UnitRow[];
  /** Taux de l'ensemble (tous les lots du secteur, ou tout le département). */
  readonly sectorRate: number | null;
  /** Lots du secteur, pour la liste de choix (vide pour le département). */
  readonly lots: readonly number[];
}

export const FAMILY_LABEL: Readonly<Record<ActivityFamily, string>> = {
  VISITE: 'Visites',
  FORMATION: 'Formations',
  RENCONTRE: 'Rencontres',
};
const FAMILIES: readonly ActivityFamily[] = ['VISITE', 'FORMATION', 'RENCONTRE'];

export function tallyOf(cells: readonly Pick<AnalysisCell, 'planned' | 'done' | 'late'>[]): Tally {
  const planned = cells.reduce((n, c) => n + c.planned, 0);
  const done = cells.reduce((n, c) => n + c.done, 0);
  const late = cells.reduce((n, c) => n + c.late, 0);
  return { planned, done, late, remaining: Math.max(0, planned - done - late) };
}

export function splitOf(t: Tally): Split {
  const [done = 0, late = 0, remaining = 0] = wholePercents([t.done, t.late, t.remaining]);
  return { done, late, remaining };
}

export function rateOf(t: Pick<Tally, 'planned' | 'done'>): number | null {
  return t.planned === 0 ? null : t.done / t.planned;
}

export function toneOf(rate: number | null): RateTone {
  if (rate === null) {
    return 'neutral';
  }
  return rate >= 0.9 ? 'green' : rate >= 0.75 ? 'amber' : 'red';
}

const posteLabel = (profile: string): string => POSTE_LABEL[profile as Poste] ?? profile;

function breakdown(
  cells: readonly AnalysisCell[],
  keyOf: (c: AnalysisCell) => string,
  labelOf: (key: string) => string,
): BreakdownRow[] {
  const groups = new Map<string, AnalysisCell[]>();
  for (const c of cells) {
    groups.set(keyOf(c), [...(groups.get(keyOf(c)) ?? []), c]);
  }
  return [...groups.entries()]
    .map(([key, group]) => {
      const t = tallyOf(group);
      return { key, label: labelOf(key), ...t, split: splitOf(t) };
    })
    .filter((row) => row.planned > 0);
}

/** Tout ce que la page et le PDF affichent, pour un lot ou pour tous les lots du secteur. */
export function buildAnalysisView(analysis: DepartmentAnalysis, lot: number | null): AnalysisView {
  const selected = lot === null ? analysis.cells : analysis.cells.filter((c) => c.lot === lot);
  const total = tallyOf(selected);

  const families = breakdown(
    selected,
    (c) => c.category,
    (key) => FAMILY_LABEL[key as ActivityFamily],
  ).sort(
    (a, b) => FAMILIES.indexOf(a.key as ActivityFamily) - FAMILIES.indexOf(b.key as ActivityFamily),
  );
  const posts = breakdown(selected, (c) => c.profile, posteLabel).sort(
    (a, b) => b.planned - a.planned || a.label.localeCompare(b.label, 'fr'),
  );

  const lotNumbers = [
    ...new Set([
      ...analysis.lots,
      ...analysis.cells.flatMap((c) => (c.lot === null ? [] : [c.lot])),
    ]),
  ].sort((a, b) => a - b);
  const units = lotNumbers.map((number): UnitRow => {
    const t = tallyOf(analysis.cells.filter((c) => c.lot === number));
    const rate = rateOf(t);
    return {
      key: String(number),
      label: `Lot ${number}`,
      planned: t.planned,
      rate,
      tone: toneOf(rate),
    };
  });

  return {
    lot,
    total,
    split: splitOf(total),
    rate: rateOf(total),
    families,
    posts,
    unitKind: 'lot',
    units,
    sectorRate: rateOf(tallyOf(analysis.cells)),
    lots: lotNumbers,
  };
}

/** Un secteur du département avec ses activités du mois. */
export interface SectorAnalysis {
  readonly id: string;
  readonly label: string;
  readonly analysis: DepartmentAnalysis;
}

/**
 * Vue de tout le département : les activités de tous ses secteurs additionnées (lots confondus), et un taux par secteur à la place
 * du taux par lot. Les secteurs sans activité figurent à zéro.
 */
export function buildDepartmentView(sectors: readonly SectorAnalysis[]): AnalysisView {
  const cells = sectors.flatMap((s) => s.analysis.cells);
  const total = tallyOf(cells);
  const families = breakdown(
    cells,
    (c) => c.category,
    (key) => FAMILY_LABEL[key as ActivityFamily],
  ).sort(
    (a, b) => FAMILIES.indexOf(a.key as ActivityFamily) - FAMILIES.indexOf(b.key as ActivityFamily),
  );
  const posts = breakdown(cells, (c) => c.profile, posteLabel).sort(
    (a, b) => b.planned - a.planned || a.label.localeCompare(b.label, 'fr'),
  );
  const units = sectors.map((s): UnitRow => {
    const t = tallyOf(s.analysis.cells);
    const rate = rateOf(t);
    return { key: s.id, label: s.label, planned: t.planned, rate, tone: toneOf(rate) };
  });
  return {
    lot: null,
    total,
    split: splitOf(total),
    rate: rateOf(total),
    families,
    posts,
    unitKind: 'sector',
    units,
    sectorRate: rateOf(total),
    lots: [],
  };
}

/** Écart en points de pourcentage entre deux taux (arrondi), `null` si l'un manque. */
export function pointsBetween(current: number | null, reference: number | null): number | null {
  return current === null || reference === null ? null : Math.round((current - reference) * 100);
}
