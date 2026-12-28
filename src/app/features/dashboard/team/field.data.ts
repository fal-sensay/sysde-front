import { addDays, daysBetween } from '@shared/util/dates';

import type { PlanLine } from '../../planning/data/planning.models';

export type FieldPoste = 'MO' | 'FS' | 'CF' | 'CO' | 'ES';

/** Textes propres à un poste de terrain. */
export interface FieldProfile {
  readonly title: string;
  readonly subtitle: string;
}

export const FIELD_PROFILES: Readonly<Record<FieldPoste, FieldProfile>> = {
  MO: {
    title: 'Dashboard du moniteur',
    subtitle: 'Votre planning, vos visites de plantation et vos groupes de vulgarisation.',
  },
  FS: {
    title: 'Dashboard du formateur de saignée',
    subtitle: 'Votre planning et vos sessions de formation à la saignée des nouveaux saigneurs.',
  },
  CF: {
    title: 'Dashboard du contrôleur de saignée',
    subtitle: 'Votre planning de formations, de perfectionnements et de suivis dans votre lot.',
  },
  CO: {
    title: 'Dashboard du contrôleur ordinaire',
    subtitle: 'Votre planning de visites de plantation et de visites de conformité.',
  },
  ES: {
    title: "Dashboard de l'équipe spéciale",
    subtitle: 'Votre planning de visites d’intervention sur les plantations du secteur.',
  },
};

export function isFieldPoste(poste: string | undefined): poste is FieldPoste {
  return poste !== undefined && poste in FIELD_PROFILES;
}

/** Jours d'activité de chaque mois de l'année (une ligne compte pour chacun de ses jours). */
export function daysPerMonth(lines: readonly PlanLine[], year: number): number[] {
  const months = Array.from({ length: 12 }, () => 0);
  for (const line of lines) {
    const count = daysBetween(line.date, line.endDate);
    for (let i = 0; i < count; i++) {
      const iso = addDays(line.date, i);
      if (iso.startsWith(`${year}-`)) {
        const index = Number(iso.slice(5, 7)) - 1;
        months[index] = (months[index] ?? 0) + 1;
      }
    }
  }
  return months;
}

/** Jours avant le début d'une activité ; 0 si elle est déjà commencée. */
export function daysUntil(line: Pick<PlanLine, 'date'>, today: string): number {
  return Math.max(0, daysBetween(today, line.date) - 1);
}
