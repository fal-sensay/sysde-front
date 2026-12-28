import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste } from '../../settings/data/settings.models';
import { rateOf, splitOf, tallyOf, type Split, type Tally } from './department-analysis';
import type { ActivityFamily } from './department-analysis.models';
import type { ReportOperator } from './national-report.models';

/**
 * Un groupe d'activités prévues d'un opérateur pour la période (`GET /reporting/national/analyse`) : un poste, une famille.
 * Restantes = `planned − done − late`. Les activités spontanées n'y figurent pas.
 */
export interface OperatorCell {
  readonly operatorId: string;
  readonly profile: string;
  readonly category: ActivityFamily;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
}

export interface NationalAnalysis {
  readonly cells: readonly OperatorCell[];
}

/** Familles dans l'ordre d'affichage des cartes. */
export const FAMILY_ORDER: readonly ActivityFamily[] = ['FORMATION', 'VISITE', 'RENCONTRE'];

/** Un opérateur est en retard dès qu'une de ses activités l'est, à jour sinon (comme le chef secteur pour ses collaborateurs). */
export type OperatorStatus = 'green' | 'red';

export const OPERATOR_STATUS_LABEL: Readonly<Record<OperatorStatus, string>> = {
  green: 'À jour',
  red: 'En retard',
};

/** Les groupes d'un opérateur (`null` : tous) et d'un poste (`null` : tous). */
export function inScope(
  cells: readonly OperatorCell[],
  operatorId: string | null,
  poste: string | null,
): OperatorCell[] {
  return cells.filter(
    (c) =>
      (operatorId === null || c.operatorId === operatorId) &&
      (poste === null || c.profile === poste),
  );
}

export interface FamilyRow {
  readonly family: ActivityFamily;
  readonly tally: Tally;
  readonly split: Split;
}

/** Totaux et parts (somme 100) de chaque famille, dans l'ordre Formation, Visite, Rencontre. */
export function familiesOf(cells: readonly OperatorCell[]): FamilyRow[] {
  return FAMILY_ORDER.map((family) => {
    const tally = tallyOf(cells.filter((c) => c.category === family));
    return { family, tally, split: splitOf(tally) };
  });
}

export interface PosteRow {
  readonly profile: string;
  readonly label: string;
  readonly tally: Tally;
  readonly split: Split;
}

/** Totaux par poste, du plus gros programme au plus petit ; les postes sans activité n'apparaissent pas. */
export function postesOf(cells: readonly OperatorCell[]): PosteRow[] {
  const profiles = [...new Set(cells.map((c) => c.profile))];
  return profiles
    .map((profile) => {
      const tally = tallyOf(cells.filter((c) => c.profile === profile));
      return {
        profile,
        label: POSTE_LABEL[profile as Poste] ?? profile,
        tally,
        split: splitOf(tally),
      };
    })
    .filter((p) => p.tally.planned > 0)
    .sort((a, b) => b.tally.planned - a.tally.planned || a.label.localeCompare(b.label, 'fr'));
}

export interface OperatorLine {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly sectors: number;
  readonly collaborators: number;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Réalisées / prévues (0 à 1) ; 0 sans activité prévue. */
  readonly rate: number;
  readonly tone: OperatorStatus;
}

/** Une ligne par opérateur (ceux du périmètre, activité ou non), les plus en retard d'abord. */
export function operatorLines(
  cells: readonly OperatorCell[],
  operators: readonly ReportOperator[],
): OperatorLine[] {
  return operators
    .map((o): OperatorLine => {
      const tally = tallyOf(cells.filter((c) => c.operatorId === o.id));
      const rate = rateOf(tally);
      return {
        id: o.id,
        acronym: o.acronym,
        name: o.name,
        sectors: o.sectors,
        collaborators: o.collaborators,
        planned: tally.planned,
        done: tally.done,
        late: tally.late,
        rate: rate ?? 0,
        tone: tally.late > 0 ? 'red' : 'green',
      };
    })
    .sort(
      (a, b) =>
        (a.planned === 0 ? Infinity : a.rate) - (b.planned === 0 ? Infinity : b.rate) ||
        b.late - a.late ||
        a.acronym.localeCompare(b.acronym, 'fr'),
    );
}
