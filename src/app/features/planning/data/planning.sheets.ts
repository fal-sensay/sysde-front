import { sheetName } from '@shared/util/xlsx';

import type { Activity } from '../../settings/data/settings.models';
import type { PlanLineInput } from './planning.models';
import {
  HEADER_ALIASES,
  MAX_IMPORT_ROWS,
  endFor,
  isBlank,
  normalizeText,
  parsePlanRows,
  validateLine,
  type ImportError,
  type ImportResult,
  type LineSource,
} from './planning.rules';

/** Feuille d'un classeur Excel à importer ; `name` vide pour un CSV, qui n'a qu'une seule feuille. */
export interface PlanSheet {
  readonly name: string;
  readonly rows: readonly (readonly unknown[])[];
}

/** Feuille d'explications du modèle Excel : elle n'est pas lue à l'import. */
export const PLAN_HELP_SHEET = 'Aide';

/** Colonnes des mois du modèle : Jan. à Déc. */
export const MONTH_HEADERS = [
  'Jan.',
  'Fév.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
] as const;

const MONTH_PREFIXES = [
  'jan',
  'fev',
  'mar',
  'avr',
  'mai',
  'juin',
  'juil',
  'aou',
  'sep',
  'oct',
  'nov',
  'dec',
];
const PLANTATION_HEADERS = ['plantation', 'nom plantation', 'nom de la plantation'];

/** Rang (0 à 11) du mois que nomme un en-tête (« Jan. », « janvier »…), ou -1. */
export function monthIndexOf(header: unknown): number {
  const name = normalizeText(String(header ?? '')).replace(/[.\s]/g, '');
  return name === '' ? -1 : MONTH_PREFIXES.findIndex((prefix) => name.startsWith(prefix));
}

export const isVisit = (activity: Activity): boolean => activity.category === 'VISITE';

/** En-tête de la feuille d'une activité : la plantation (visites seulement), le lot ou la section, puis les 12 mois. */
export function sheetHeader(activity: Activity): string[] {
  return [...(isVisit(activity) ? ['Plantation'] : []), 'Lot / section', ...MONTH_HEADERS];
}

const daysIn = (year: number, month: number): number =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

const pad = (n: number): string => String(n).padStart(2, '0');

/** Une ligne d'en-tête qui nomme au moins six mois : la feuille est une grille mois par mois. */
function isGrid(rows: readonly (readonly unknown[])[]): boolean {
  const head = rows.find((row) => row.some((cell) => !isBlank(cell)));
  return !!head && head.filter((cell) => monthIndexOf(cell) >= 0).length >= 6;
}

/** Jours d'une case de mois : « 5 », « 5, 20 », « 5 ; 20 » ou « 5 et 20 » ; `null` si une partie n'est pas un jour du mois. */
export function parseDays(cell: unknown, daysInMonth: number): number[] | null {
  if (isBlank(cell)) {
    return [];
  }
  const parts = String(cell)
    .trim()
    .split(/\s*(?:[,;/]|\bet\b)\s*|\s+/i)
    .filter((part) => part !== '');
  const days = parts.map((part) => (/^\d{1,2}$/.test(part) ? Number(part) : NaN));
  return days.every((day) => day >= 1 && day <= daysInMonth) ? days : null;
}

/**
 * Feuille « grille » d'une activité : une ligne par plantation (visites) ou par lot / section ; dans chaque colonne de
 * mois (Jan. à Déc.), les jours où l'activité a lieu. Une case vide : pas d'activité ce mois-là.
 */
function parseGridSheet(
  sheet: PlanSheet,
  activity: Activity | undefined,
  year: number,
  taken: Map<string, Map<string, string>>,
): ImportResult {
  const where = `Feuille « ${sheet.name} » : `;
  const at = sheet.rows.findIndex((row) => row.some((cell) => !isBlank(cell)));
  const fail = (row: number, message: string): ImportResult => ({
    lines: [],
    errors: [{ row, message: where + message }],
  });
  if (!activity) {
    return fail(at + 1, 'activité inconnue pour votre poste (ne renommez pas les feuilles).');
  }
  const header = sheet.rows[at]!;
  const names = header.map((cell) => normalizeText(String(cell ?? '')));
  const placeColumn = names.findIndex((name) => HEADER_ALIASES.place.includes(name));
  const plantationColumn = names.findIndex((name) => PLANTATION_HEADERS.includes(name));
  const monthColumns = MONTH_HEADERS.map(() => -1);
  header.forEach((cell, column) => {
    const month = monthIndexOf(cell);
    if (month >= 0 && monthColumns[month] === -1) {
      monthColumns[month] = column;
    }
  });
  if (placeColumn < 0) {
    return fail(at + 1, 'colonne manquante : Lot / section.');
  }
  if (isVisit(activity) && plantationColumn < 0) {
    return fail(at + 1, 'colonne manquante : Plantation.');
  }

  const lines: PlanLineInput[] = [];
  const sources: LineSource[] = [];
  const errors: ImportError[] = [];
  sheet.rows.slice(at + 1).forEach((cells, offset) => {
    if (cells.every(isBlank)) {
      return;
    }
    const row = at + offset + 2;
    const place = String(cells[placeColumn] ?? '').trim();
    const plantation = plantationColumn >= 0 ? String(cells[plantationColumn] ?? '').trim() : '';
    const days = monthColumns.map((column, month) =>
      parseDays(column >= 0 ? cells[column] : null, daysIn(year, month)),
    );
    const bad = days.findIndex((list) => list === null);
    if (bad >= 0) {
      errors.push({
        row,
        message: `${where}${MONTH_HEADERS[bad]} : indiquez des jours du mois (ex. 5 ou 5, 20).`,
      });
      return;
    }
    if (days.every((list) => list!.length === 0)) {
      return;
    }
    if (isVisit(activity) && !plantation) {
      errors.push({ row, message: `${where}le nom de la plantation est obligatoire.` });
      return;
    }
    if (!place) {
      errors.push({ row, message: `${where}le lot ou la section est obligatoire.` });
      return;
    }
    const key = normalizeText(place);
    const used = taken.get(key) ?? new Map<string, string>();
    taken.set(key, used);
    days.forEach((list, month) => {
      for (const day of list!) {
        const start = `${year}-${pad(month + 1)}-${pad(day)}`;
        const other = used.get(start);
        if (other !== undefined) {
          errors.push({
            row,
            message: `${where}le ${day} ${MONTH_HEADERS[month]} est déjà pris pour « ${place} »${other ? ` (ligne ${other})` : ''} : une activité ne peut pas avoir lieu deux fois le même jour au même endroit.`,
          });
          continue;
        }
        used.set(start, String(row));
        const line: PlanLineInput = {
          date: start,
          endDate: endFor(start, activity.durationDays),
          activityId: activity.id,
          place,
          ...(plantation ? { plantation } : {}),
        };
        const message = validateLine(line, year, []);
        if (message) {
          errors.push({ row, message: where + message });
          continue;
        }
        lines.push(line);
        sources.push({ sheet: sheet.name, row });
      }
    });
  });
  return { lines, errors, sources };
}

/**
 * Importe un classeur Excel du modèle : une feuille par activité du poste. Une feuille « grille » (plantation ou lot /
 * section, puis Jan. à Déc.) donne des séances par mois ; une feuille « liste » (Date début, Date fin…) des dates exactes,
 * le nom de la feuille donnant l'activité quand la colonne Activité est vide. Chaque erreur porte sa feuille et sa ligne.
 * Un CSV (une feuille sans nom) passe tel quel.
 */
export function parsePlanSheets(
  sheets: readonly PlanSheet[],
  year: number,
  activities: readonly Activity[],
): ImportResult {
  const filled = sheets.filter(
    (sheet) =>
      normalizeText(sheet.name) !== normalizeText(PLAN_HELP_SHEET) &&
      sheet.rows.some((row) => row.some((cell) => !isBlank(cell))),
  );
  if (filled.length === 0) {
    return parsePlanRows([], year, activities);
  }
  if (filled.length === 1 && !filled[0]!.name) {
    return parsePlanRows(filled[0]!.rows, year, activities);
  }

  const lines: PlanLineInput[] = [];
  const sources: (LineSource | undefined)[] = [];
  const errors: ImportError[] = [];
  const list = parseListSheets(
    filled.filter((sheet) => !isGrid(sheet.rows)),
    year,
    activities,
  );
  lines.push(...list.lines);
  sources.push(...list.lines.map(() => undefined));
  errors.push(...list.errors);

  const taken = new Map<string, Map<string, string>>();
  for (const sheet of filled.filter((s) => isGrid(s.rows))) {
    const wanted = normalizeText(sheet.name);
    const own = activities.find((a) => normalizeText(sheetName(a.label)) === wanted);
    const grid = parseGridSheet(sheet, own, year, taken);
    lines.push(...grid.lines);
    sources.push(...(grid.sources ?? []));
    errors.push(...grid.errors);
  }
  if (lines.length > MAX_IMPORT_ROWS) {
    errors.push({ row: 1, message: `Le fichier dépasse ${MAX_IMPORT_ROWS} lignes.` });
  }
  if (lines.length === 0 && errors.length === 0) {
    errors.push({ row: 2, message: 'Le fichier ne contient aucune ligne de données.' });
  }
  return { lines, errors, sources };
}

/** Feuilles « liste » : fusionnées en un seul tableau pour un seul contrôle, puis erreurs remises à leur feuille. */
function parseListSheets(
  sheets: readonly PlanSheet[],
  year: number,
  activities: readonly Activity[],
): ImportResult {
  if (sheets.length === 0) {
    return { lines: [], errors: [] };
  }
  const merged: (readonly unknown[])[] = [];
  const origin: { readonly sheet: string; readonly row: number }[] = [];
  const mismatched: ImportError[] = [];
  let header: string | null = null;
  let activityColumn = -1;
  for (const sheet of sheets) {
    const at = sheet.rows.findIndex((row) => row.some((cell) => !isBlank(cell)));
    const cells = sheet.rows[at]!;
    const signature = cells.map((cell) => normalizeText(String(cell ?? ''))).join('|');
    if (header === null) {
      header = signature;
      activityColumn = cells.findIndex((cell) =>
        HEADER_ALIASES.activityId.includes(normalizeText(String(cell ?? ''))),
      );
      merged.push(cells);
      origin.push({ sheet: sheet.name, row: at + 1 });
    } else if (signature !== header) {
      mismatched.push({
        row: at + 1,
        message: `Feuille « ${sheet.name} » : les colonnes ne sont pas celles du modèle.`,
      });
      continue;
    }
    const wanted = normalizeText(sheet.name);
    const own = activities.find((a) => normalizeText(sheetName(a.label)) === wanted);
    sheet.rows.slice(at + 1).forEach((row, offset) => {
      const copy = [...row];
      if (own && activityColumn >= 0 && copy.some((cell) => !isBlank(cell))) {
        if (isBlank(copy[activityColumn])) {
          copy[activityColumn] = own.label;
        }
      }
      merged.push(copy);
      origin.push({ sheet: sheet.name, row: at + offset + 2 });
    });
  }
  const result = parsePlanRows(merged, year, activities);
  return {
    lines: result.lines,
    errors: [
      ...mismatched,
      ...result.errors.map((error) => {
        const from = origin[error.row - 1];
        return from
          ? { row: from.row, message: `Feuille « ${from.sheet} » : ${error.message}` }
          : error;
      }),
    ],
  };
}
