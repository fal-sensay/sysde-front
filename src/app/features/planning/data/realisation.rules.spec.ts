import { describe, expect, it } from 'vitest';

import type { TrackedActivity } from './realisation.models';
import {
  ALL_MONTHS,
  anomalyView,
  dateNote,
  dateText,
  defaultMonth,
  inMonthOf,
  placeText,
  proofText,
  summarizeTracking,
  reportView,
} from './realisation.rules';

const activity = (rest: Partial<TrackedActivity> = {}): TrackedActivity => ({
  lineId: 'l1',
  spontaneous: false,
  activityId: 'a1',
  activity: 'Visite de plantation',
  category: 'VISITE',
  plannedOn: '2026-11-03',
  plannedEnd: '2026-11-03',
  state: 'A_VENIR',
  hasPosition: false,
  photoCount: 0,
  presentCount: 0,
  ...rest,
});

describe('suivi des réalisations', () => {
  it('écrit la date prévue, la période et ce qui s’en écarte', () => {
    expect(dateText(activity())).toBe('03/11/2026');
    expect(dateText(activity({ plannedEnd: '2026-11-07' }))).toBe('03/11/2026 – 07/11/2026');
    expect(dateNote(activity({ doneOn: '2026-11-04' }))).toBe('Faite le 04/11/2026');
    const spontaneous = activity({
      spontaneous: true,
      plannedOn: undefined,
      plannedEnd: undefined,
      doneOn: '2026-11-05',
    });
    expect(dateText(spontaneous)).toBe('05/11/2026');
    expect(dateNote(spontaneous)).toBe('Spontanée');
  });

  it('écrit le lieu et les preuves remontées', () => {
    expect(placeText(activity({ lotNumber: 3, sectionName: 'Nord' }))).toBe('Lot 3 · Nord');
    expect(placeText(activity({ groupName: 'Ayamé' }))).toBe('Groupe Ayamé');
    expect(placeText(activity())).toBe('—');
    expect(proofText(activity())).toBe('—');
    expect(
      proofText(
        activity({ realisationId: 'r', hasPosition: true, photoCount: 2, presentCount: 1 }),
      ),
    ).toBe('GPS · 2 photos · 1 présent');
    expect(proofText(activity({ realisationId: 'r' }))).toBe('Saisie sans GPS ni photo');
  });

  it('ne dit « Aucune » anomalie que d’une activité réalisée', () => {
    expect(anomalyView(activity()).label).toBe('—');
    expect(anomalyView(activity({ state: 'REALISEE' })).label).toBe('Aucune');
    expect(anomalyView(activity({ state: 'REALISEE', anomaly: 'COURTE' }))).toEqual({
      label: 'Durée très courte',
      tone: 'amber',
    });
  });

  it('compte les spontanées à part des prévues', () => {
    expect(
      summarizeTracking([
        activity({ state: 'REALISEE' }),
        activity({ state: 'EN_RETARD' }),
        activity({ spontaneous: true, state: 'REALISEE', anomaly: 'DOUBLON' }),
      ]),
    ).toEqual({ planned: 2, done: 1, late: 1, toCheck: 1, spontaneous: 1 });
  });
});

describe('filtre par mois', () => {
  it('ouvre sur le mois courant pour l’année en cours seulement', () => {
    expect(defaultMonth(2026, '2026-11-27')).toBe('11');
    expect(defaultMonth(2025, '2026-11-27')).toBe(ALL_MONTHS);
  });

  it('range une activité au mois de son premier jour', () => {
    expect(inMonthOf(activity(), '11')).toBe(true);
    expect(inMonthOf(activity(), '10')).toBe(false);
    expect(inMonthOf(activity({ plannedOn: undefined, doneOn: '2026-10-02' }), '10')).toBe(true);
    expect(inMonthOf(activity(), ALL_MONTHS)).toBe(true);
  });
});

describe('reportView', () => {
  const view = (rest: Partial<TrackedActivity>) =>
    reportView({ state: 'REALISEE', ...rest } as TrackedActivity).label;

  it('dit où en est le rapport, et rien pour une activité qui n’en a pas', () => {
    expect(view({})).toBe('—');
    expect(view({ reportStatus: 'AUCUN' })).toBe('Pas de rapport');
    expect(view({ reportStatus: 'PDF_ATTENDU', reportWithoutVisa: true })).toBe('PDF attendu');
    expect(view({ reportStatus: 'DISPONIBLE', reportWithoutVisa: true })).toBe('Reçu sans visa');
    expect(view({ reportStatus: 'DISPONIBLE', reportWithoutVisa: false })).toBe('Reçu');
  });
});
