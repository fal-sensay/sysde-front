import type { DashboardData, DeadlineKind, UnavailableBlock } from './dashboard.models';

/** Réponse de `GET /dashboard`, telle que le back la renvoie (`endpoints-back.md`, §5). Seul ce fichier connaît ces noms. */
export interface DashboardDto {
  readonly today: string;
  readonly months: readonly {
    readonly month: string;
    readonly planned: number;
    readonly done: number;
    readonly rate?: number | null;
  }[];
  /** Visites du mois en cours : `planned` compte aussi les réalisées ; `late` : prévues avant aujourd'hui et non réalisées. */
  readonly visits: { readonly planned: number; readonly done: number; readonly late: number };
  readonly deadlines: readonly {
    readonly id: string;
    readonly title: string;
    readonly operator: string;
    readonly date: string;
    readonly kind: string;
    readonly sector?: string | null;
  }[];
  readonly sectors?: readonly { readonly code: string; readonly name: string }[] | null;
  readonly unavailable: readonly UnavailableBlock[];
}

const KIND: Readonly<Record<string, DeadlineKind>> = {
  CONTRAT: 'contrat',
  RAPPORT: 'rapport',
  VISITE: 'visite',
};

/**
 * Convertit la réponse du back en `DashboardData`. Production, planteurs et hectares ne sont pas fournis : les séries sont
 * vides et `unavailable` le dit (le tableau de bord masque ces blocs). Le « reporté » du front devient « en retard » ;
 * les visites « planifiées » du donut sont celles qui restent à faire (le back compte aussi les réalisées dans `planned`).
 */
export function toDashboardData(dto: DashboardDto): DashboardData {
  const remaining = Math.max(0, dto.visits.planned - dto.visits.done - dto.visits.late);
  return {
    monthly: [],
    planters: [],
    hectares: [],
    visitRate: dto.months.map((m) => m.rate ?? 0),
    visits: { done: dto.visits.done, planned: remaining, postponed: dto.visits.late },
    deadlines: dto.deadlines.map((d) => ({
      id: d.id,
      title: d.title,
      operator: d.operator,
      date: d.date,
      kind: KIND[d.kind] ?? 'contrat',
      ...(d.sector ? { sector: d.sector } : {}),
    })),
    ...(dto.sectors ? { sectors: dto.sectors } : {}),
    unavailable: dto.unavailable,
    visitMonths: dto.months.map((m) => ({ month: m.month, planned: m.planned, done: m.done })),
  };
}
