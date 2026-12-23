import { formatInteger, formatPercentRounded } from '@shared/util/format';

import type { MonthCount, TrackingDashboard } from '../../planning/data/realisation.dashboard';
import type { KpiView } from '../state/dashboard.store';
import { latest, share, variation } from './dashboard.calculations';

/** Activités en retard de chaque mois (1 à 12), selon leur date prévue (ou réalisée). */
export function lateByMonth(board: Pick<TrackingDashboard, 'lateList'>): readonly number[] {
  return Array.from(
    { length: 12 },
    (_, i) =>
      board.lateList.filter((a) => Number((a.plannedOn ?? a.doneOn ?? '').slice(5, 7)) === i + 1)
        .length,
  );
}

/**
 * Les quatre cartes du haut pour les activités de la personne connectée (chef secteur, contrôleur de saignée) : taux de
 * réalisation cumulé, activités prévues, réalisées, en retard, de janvier au mois en cours (`monthIndex`, 0 à 11).
 */
export function ownKpis(
  months: readonly MonthCount[],
  late: readonly number[],
  monthIndex: number,
): readonly KpiView[] {
  const upToNow = months.slice(0, monthIndex + 1);
  if (upToNow.length === 0) {
    return [];
  }
  const planned = upToNow.map((m) => m.planned);
  const done = upToNow.map((m) => m.done);
  let plannedSum = 0;
  let doneSum = 0;
  const rate = upToNow.map((m) => {
    plannedSum += m.planned;
    doneSum += m.done;
    return share(doneSum, plannedSum);
  });
  // Retards cumulés : à chaque mois, toutes les activités en retard commencées jusque-là.
  let lateSum = 0;
  const lateCumul = late.slice(0, upToNow.length).map((n) => (lateSum += n));
  return [
    {
      id: 'rate',
      label: 'Taux de réalisation',
      value: formatPercentRounded(latest(rate)),
      delta: variation(rate),
      icon: 'clipboard',
      tone: 'green',
      trend: rate,
      hint: 'Cumul depuis janvier',
    },
    {
      id: 'planned',
      label: 'Activités prévues',
      value: formatInteger(latest(planned)),
      delta: variation(planned),
      icon: 'calendar',
      tone: 'green',
      trend: planned,
      hint: 'Au planning du mois',
    },
    {
      id: 'done',
      label: 'Activités réalisées',
      value: formatInteger(latest(done)),
      delta: variation(done),
      icon: 'check',
      tone: 'green',
      trend: done,
      hint: 'Réalisées ce mois-ci',
    },
    {
      id: 'late',
      label: 'Activités en retard',
      value: formatInteger(latest(lateCumul)),
      delta: variation(lateCumul),
      icon: 'alert',
      tone: 'green',
      trend: lateCumul,
      hint: 'Cumul depuis janvier',
    },
  ];
}
