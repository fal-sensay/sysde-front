import { describe, expect, it } from 'vitest';

import { DEMO_ACTIVITIES } from '../../settings/data/settings.demo';
import {
  MONTH_HEADERS,
  monthIndexOf,
  parseDays,
  parsePlanSheets,
  sheetHeader,
} from './planning.sheets';

const CO = DEMO_ACTIVITIES.filter((a) => a.poste === 'CO');
const MO = DEMO_ACTIVITIES.filter((a) => a.poste === 'MO');
const VISIT = CO.find((a) => a.label === 'Visite de plantation')!;
const GROUP = MO.find((a) => a.category !== 'VISITE')!;

/** Une ligne de grille : début de ligne, puis les 12 mois (les jours donnés, vide ailleurs). */
const grid = (start: unknown[], days: Record<number, unknown>): unknown[] => [
  ...start,
  ...MONTH_HEADERS.map((_, m) => days[m] ?? ''),
];

describe('en-têtes du modèle', () => {
  it('reconnaît les mois, abrégés ou en toutes lettres', () => {
    expect(MONTH_HEADERS.map((h) => monthIndexOf(h))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(monthIndexOf('Janvier')).toBe(0);
    expect(monthIndexOf('Août')).toBe(7);
    expect(monthIndexOf('Lot / section')).toBe(-1);
  });

  it('met la plantation en tête pour une visite, pas pour les autres activités', () => {
    expect(sheetHeader(VISIT).slice(0, 2)).toEqual(['Plantation', 'Lot / section']);
    expect(sheetHeader(GROUP)[0]).toBe('Lot / section');
    expect(sheetHeader(VISIT)).toHaveLength(14);
  });
});

describe('parseDays', () => {
  it('lit un jour, plusieurs jours, ou rien', () => {
    expect(parseDays(12, 31)).toEqual([12]);
    expect(parseDays('5, 20', 31)).toEqual([5, 20]);
    expect(parseDays('5 ; 20', 31)).toEqual([5, 20]);
    expect(parseDays('5 et 20', 31)).toEqual([5, 20]);
    expect(parseDays('', 31)).toEqual([]);
    expect(parseDays(null, 31)).toEqual([]);
  });

  it("refuse ce qui n'est pas un jour du mois", () => {
    expect(parseDays(31, 28)).toBeNull();
    expect(parseDays(0, 31)).toBeNull();
    expect(parseDays('5 mars', 31)).toBeNull();
    expect(parseDays(1.5, 31)).toBeNull();
  });
});

describe('parsePlanSheets : grille mois par mois', () => {
  const HEAD = sheetHeader(VISIT);

  it('crée une ligne par jour indiqué, à la date exacte du mois', () => {
    const result = parsePlanSheets(
      [
        {
          name: 'Visite de plantation',
          rows: [
            HEAD,
            grid(['Plantation A', 'Lot 1'], { 2: '5, 20', 4: 12 }),
            grid(['Plantation B', 'Lot 1'], { 2: 6 }),
          ],
        },
      ],
      2026,
      CO,
    );
    expect(result.errors).toEqual([]);
    expect(result.lines.map((l) => [l.plantation, l.date, l.place])).toEqual([
      ['Plantation A', '2026-03-05', 'Lot 1'],
      ['Plantation A', '2026-03-20', 'Lot 1'],
      ['Plantation A', '2026-05-12', 'Lot 1'],
      ['Plantation B', '2026-03-06', 'Lot 1'],
    ]);
    expect(result.lines.every((l) => l.activityId === VISIT.id)).toBe(true);
    expect(result.sources?.[0]).toEqual({ sheet: 'Visite de plantation', row: 2 });
  });

  it('accepte une grille sans plantation pour une activité qui n’est pas une visite', () => {
    const result = parsePlanSheets(
      [{ name: GROUP.label, rows: [sheetHeader(GROUP), grid(['Lot 2'], { 0: 3, 5: '1, 15' })] }],
      2026,
      MO,
    );
    expect(result.errors).toEqual([]);
    expect(result.lines.map((l) => l.date)).toEqual(['2026-01-03', '2026-06-01', '2026-06-15']);
    expect(result.lines.every((l) => l.plantation === undefined)).toBe(true);
  });

  it('signale par feuille et ligne : jour invalide, plantation ou lot manquant, feuille inconnue', () => {
    const result = parsePlanSheets(
      [
        {
          name: 'Visite de plantation',
          rows: [
            HEAD,
            grid(['Plantation A', 'Lot 1'], { 1: 30 }),
            grid(['', 'Lot 1'], { 2: 1 }),
            grid(['Plantation C', ''], { 2: 1 }),
          ],
        },
        { name: 'Autre', rows: [HEAD, grid(['Plantation D', 'Lot 1'], { 1: 1 })] },
      ],
      2026,
      CO,
    );
    expect(result.errors.map((e) => e.row)).toEqual([2, 3, 4, 1]);
    expect(result.errors[0]!.message).toContain('Fév.');
    expect(result.errors[1]!.message).toContain('plantation est obligatoire');
    expect(result.errors[2]!.message).toContain('lot ou la section est obligatoire');
    expect(result.errors[3]!.message).toContain('activité inconnue');
  });

  it('refuse deux visites le même jour au même lot, et un jour en double', () => {
    const result = parsePlanSheets(
      [
        {
          name: 'Visite de plantation',
          rows: [
            HEAD,
            grid(['Plantation A', 'Lot 1'], { 2: '5, 5' }),
            grid(['Plantation B', 'Lot 1'], { 2: 5 }),
            grid(['Plantation C', 'Lot 2'], { 2: 5 }),
          ],
        },
      ],
      2026,
      CO,
    );
    expect(result.errors.map((e) => e.row)).toEqual([2, 3]);
    expect(result.errors[1]!.message).toContain('déjà pris');
  });

  it('refuse un modèle laissé vide', () => {
    const result = parsePlanSheets([{ name: 'Visite de plantation', rows: [HEAD] }], 2026, CO);
    expect(result.errors[0]!.message).toContain('aucune ligne');
  });
});

describe('parsePlanSheets : feuilles en liste de dates', () => {
  const HEAD = ['Date début', 'Date fin', 'Activité', 'Lot / section'];

  it("range chaque ligne dans l'activité de sa feuille quand la colonne Activité est vide", () => {
    const result = parsePlanSheets(
      [
        { name: 'Visite de plantation', rows: [HEAD, ['05/02/2026', '', '', 'Lot 1']] },
        { name: 'Visite de conformité', rows: [HEAD, ['06/02/2026', '', '', 'Lot 2']] },
        { name: 'Aide', rows: [['Comment remplir ce modèle'], ['texte']] },
      ],
      2026,
      CO,
    );
    expect(result.errors).toEqual([]);
    expect(result.lines.map((l) => [l.activityId, l.place])).toEqual([
      ['ac-7', 'Lot 1'],
      ['ac-8', 'Lot 2'],
    ]);
  });

  it('ignore une feuille sans ligne et situe une erreur par sa feuille et sa ligne', () => {
    const result = parsePlanSheets(
      [
        { name: 'Visite de plantation', rows: [HEAD] },
        {
          name: 'Visite de conformité',
          rows: [HEAD, ['', '', '', ''], ['pas une date', '', '', 'Lot 2']],
        },
      ],
      2026,
      CO,
    );
    expect(result.lines).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ row: 3 });
    expect(result.errors[0]!.message).toContain('Feuille « Visite de conformité »');
  });

  it('refuse une feuille dont les colonnes ne sont pas celles du modèle', () => {
    const other = parsePlanSheets(
      [
        { name: 'Visite de plantation', rows: [HEAD, ['05/02/2026', '', '', 'Lot 1']] },
        {
          name: 'Visite de conformité',
          rows: [
            ['Autre', 'chose'],
            ['x', 'y'],
          ],
        },
      ],
      2026,
      CO,
    );
    expect(other.errors[0]!.message).toContain('les colonnes ne sont pas celles du modèle');
  });

  it('lit un CSV (une feuille sans nom) comme avant', () => {
    const result = parsePlanSheets(
      [
        {
          name: '',
          rows: [
            ['Date', 'Activité', 'Lot'],
            ['05/02/2026', 'Visite de plantation', 'Lot 1'],
          ],
        },
      ],
      2026,
      CO,
    );
    expect(result.errors).toEqual([]);
    expect(result.lines).toHaveLength(1);
  });
});
