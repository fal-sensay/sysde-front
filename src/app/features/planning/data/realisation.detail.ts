import { formatDate } from '@shared/util/format';

import type { Criterion, Person, RealisationDetail, VisitReport } from './realisation.models';

const LEVEL = { BON: 'Bon', MOYEN: 'Moyen', MAUVAIS: 'Mauvais' } as const;
const VERDICT = { CONFORME: 'Conforme', NON_CONFORME: 'Non conforme' } as const;

/** « 03/11/2026 à 08:12 », en heure UTC (celle de la Côte d'Ivoire). */
export function formatDateTime(iso: string): string {
  const utc = new Date(iso).toISOString();
  return `${formatDate(utc)} à ${utc.slice(11, 16)}`;
}

export function durationText(start: string, end?: string): string {
  if (!end) {
    return '—';
  }
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} h ${String(rest).padStart(2, '0')}` : `${rest} min`;
}

export function positionText(detail: RealisationDetail): string {
  if (detail.latitude === undefined || detail.longitude === undefined) {
    return 'Non relevée';
  }
  const accuracy =
    detail.accuracyM === undefined ? '' : ` (à ${Math.round(detail.accuracyM)} m près)`;
  return `${detail.latitude.toFixed(6)}, ${detail.longitude.toFixed(6)}${accuracy}`;
}

export interface ParticipantView {
  readonly id: string;
  readonly name: string;
  readonly village: string;
  /** Vide si l'activité n'a pas de feuille de présence pour cette personne. */
  readonly presence: string;
  readonly absent: boolean;
  readonly verdict: string;
  readonly nonCompliant: boolean;
  readonly comment: string;
  readonly grades: readonly { readonly criterion: string; readonly level: string }[];
}

function presenceOf(detail: RealisationDetail, id: string): { text: string; absent: boolean } {
  const days = detail.attendance
    .filter((a) => a.participantId === id)
    .sort((a, b) => a.day.localeCompare(b.day));
  if (days.length === 0) {
    return { text: '', absent: false };
  }
  const missed = days.filter((d) => !d.present);
  if (days.length === 1) {
    return { text: missed.length ? 'Absent' : 'Présent', absent: missed.length > 0 };
  }
  const count = days.length - missed.length;
  const present = `Présent ${count} jour${count > 1 ? 's' : ''} sur ${days.length}`;
  return {
    text: missed.length
      ? `${present} (absent : ${missed.map((d) => formatDate(d.day).slice(0, 5)).join(', ')})`
      : present,
    absent: missed.length === days.length,
  };
}

/** Une entrée par personne citée : présence, appréciation et notes réunies. */
export function participantViews(
  detail: RealisationDetail,
  criteria: readonly Criterion[],
): readonly ParticipantView[] {
  const labels = new Map(criteria.map((c) => [c.code, c.label]));
  return detail.people.map((person: Person) => {
    const presence = presenceOf(detail, person.id);
    const appreciation = detail.appreciations.find((a) => a.participantId === person.id);
    return {
      id: person.id,
      name: `${person.lastName} ${person.firstName}`,
      village: person.village ?? '',
      presence: presence.text,
      absent: presence.absent,
      verdict: appreciation ? VERDICT[appreciation.verdict] : '',
      nonCompliant: appreciation?.verdict === 'NON_CONFORME',
      comment: appreciation?.comment ?? '',
      grades: detail.evaluations
        .filter((e) => e.participantId === person.id)
        .map((e) => ({
          criterion: labels.get(e.criterion) ?? e.criterion,
          level: LEVEL[e.level],
        })),
    };
  });
}

/** « Présent », « Représenté par … » ou « Absent ». */
export function planterText({ content }: VisitReport): string {
  if (content.planter.present) {
    return 'Présent';
  }
  const name = content.planter.representativeName;
  return name ? `Représenté par ${name}` : 'Absent';
}

export function visaText(report: VisitReport): string {
  if (!report.controllerSigned) {
    return 'Sans visa';
  }
  return `Signé par ${report.content.controller.name ?? 'le contrôleur'}`;
}
