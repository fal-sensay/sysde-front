import type { AnnualPlan } from '../../planning/data/planning.models';
import {
  rateOf,
  tallyOf,
  toneOf,
  type RateTone,
  type SectorAnalysis,
} from '../../reporting/data/department-analysis';
import type { TechnicianTracking } from '../../planning/data/realisation.models';

/** Un collaborateur dont le planning (ou une activité) attend la décision du chef secteur. */
export interface ReviewRow {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
  readonly detail: string;
  /** Éléments à décider : 1 pour un planning soumis en entier, sinon le nombre d'activités soumises. */
  readonly count: number;
}

/** Un collaborateur et son nombre d'activités en retard. */
export interface LateRow {
  readonly id: string;
  readonly name: string;
  readonly late: number;
  readonly planned: number;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

export function initialsOf(lastName: string, firstName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || '?';
}

/**
 * Collaborateurs ayant du travail à valider : un planning soumis en entier compte pour un élément, sinon chaque
 * activité soumise seule. Les plus chargés d'abord.
 */
export function reviewRows(plans: readonly AnnualPlan[]): readonly ReviewRow[] {
  return plans
    .map((plan): ReviewRow => {
      const submitted = (plan.submissions ?? []).filter((s) => s.status === 'SOUMIS').length;
      const whole = plan.status === 'SOUMIS';
      const lastName = plan.owner?.lastName ?? '';
      const firstName = plan.owner?.firstName ?? '';
      return {
        id: plan.id,
        name: `${lastName} ${firstName}`.trim() || 'Collaborateur',
        initials: initialsOf(lastName, firstName),
        detail: whole
          ? `Planning annuel · ${plural(plan.lines.length, 'activité', 'activités')}`
          : `${plural(submitted, 'activité soumise', 'activités soumises')}`,
        count: whole ? 1 : submitted,
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
}

/** Retards par collaborateur : le chef secteur lui-même est exclu ; les plus en retard d'abord. */
export function lateRows(team: readonly TechnicianTracking[]): readonly LateRow[] {
  return team
    .filter((t) => !t.self && t.late > 0)
    .map((t) => ({
      id: t.accountId,
      name: `${t.lastName} ${t.firstName}`.trim(),
      late: t.late,
      planned: t.planned,
    }))
    .sort((a, b) => b.late - a.late || a.name.localeCompare(b.name, 'fr'));
}

/** Un secteur du chef de département : avancement de son programme de l'année. */
export interface SectorProgramRow {
  readonly id: string;
  readonly name: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  /** Réalisées / prévues (0 à 1), `null` sans activité prévue. */
  readonly rate: number | null;
  readonly tone: RateTone;
}

/** Les secteurs du programme de l'année, les plus en retard d'abord (taux croissant, sans activité en dernier). */
export function sectorProgramRows(sectors: readonly SectorAnalysis[]): readonly SectorProgramRow[] {
  return sectors
    .map((sector): SectorProgramRow => {
      const tally = tallyOf(sector.analysis.cells);
      const rate = rateOf(tally);
      return {
        id: sector.id,
        name: sector.label,
        planned: tally.planned,
        done: tally.done,
        late: tally.late,
        rate,
        tone: toneOf(rate),
      };
    })
    .sort(
      (a, b) =>
        (a.rate ?? Infinity) - (b.rate ?? Infinity) ||
        b.late - a.late ||
        a.name.localeCompare(b.name, 'fr'),
    );
}
