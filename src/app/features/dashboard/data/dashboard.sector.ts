import type { AnnualPlan } from '../../planning/data/planning.models';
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
