import { describe, expect, it } from 'vitest';

import { durationText, formatDateTime, participantViews, positionText } from './realisation.detail';
import type { RealisationDetail } from './realisation.models';

const detail: RealisationDetail = {
  id: 'r1',
  status: 'TERMINEE',
  startedAt: '2026-11-03T08:12:00Z',
  endedAt: '2026-11-03T09:17:00Z',
  receivedAt: '2026-11-03T18:00:00Z',
  attendance: [
    { participantId: 'p1', day: '2026-11-03', present: true },
    { participantId: 'p1', day: '2026-11-04', present: false },
    { participantId: 'p2', day: '2026-11-03', present: false },
  ],
  evaluations: [{ participantId: 'p1', criterion: 'PENTE', level: 'MOYEN' }],
  appreciations: [{ participantId: 'p1', verdict: 'NON_CONFORME', comment: 'À revoir' }],
  people: [
    { id: 'p1', lastName: 'KONÉ', firstName: 'Awa', village: 'Ayamé' },
    { id: 'p2', lastName: 'YAO', firstName: 'Serge' },
  ],
};

describe('fiche d’une réalisation', () => {
  it('écrit les heures en UTC, la durée et la position', () => {
    expect(formatDateTime('2026-11-03T09:12:00+01:00')).toBe('03/11/2026 à 08:12');
    expect(durationText(detail.startedAt, detail.endedAt)).toBe('1 h 05');
    expect(durationText(detail.startedAt)).toBe('—');
    expect(positionText(detail)).toBe('Non relevée');
    expect(positionText({ ...detail, latitude: 5.3, longitude: -4.01, accuracyM: 6.4 })).toBe(
      '5.300000, -4.010000 (à 6 m près)',
    );
  });

  it('réunit par personne la présence, l’appréciation et les notes', () => {
    const [kone, yao] = participantViews(detail, [{ code: 'PENTE', label: 'Pente' }]);
    expect(kone).toMatchObject({
      name: 'KONÉ Awa',
      presence: 'Présent 1 jour sur 2 (absent : 04/11)',
      absent: false,
      verdict: 'Non conforme',
      comment: 'À revoir',
      grades: [{ criterion: 'Pente', level: 'Moyen' }],
    });
    expect(yao).toMatchObject({ presence: 'Absent', absent: true, verdict: '', grades: [] });
  });
});
