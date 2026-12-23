import type { Group, GroupInput, Lot, Section, User } from './settings.models';

/** Colonnes du fichier d'import des groupes, dans l'ordre du modèle. */
export const GROUP_TEMPLATE_HEADER = ['Lot', 'Section', 'Groupe', 'Village', 'Délégué'] as const;

const MAX_NAME = 50;
const MAX_TEXT = 80;

export interface GroupImportItem {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  readonly row: number;
  readonly input: GroupInput;
  readonly lotNumber: number;
  readonly sectionName: string;
  readonly monitorName: string;
}
export interface GroupImportError {
  readonly row: number;
  readonly message: string;
}
export interface GroupImport {
  readonly ready: readonly GroupImportItem[];
  readonly errors: readonly GroupImportError[];
  /** Groupes déjà présents dans la section (même nom) : ignorés. */
  readonly existing: number;
  /** Fichier inutilisable (colonnes absentes, vide). */
  readonly fileError?: string;
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** « 3 », « Lot 3 » ou « lot n°3 » → 3 ; `null` si le texte n'est pas un numéro de lot. */
function lotNumberOf(text: string): number | null {
  const match = /^(?:lot\s*(?:n\s*[°o]?\s*)?)?(\d{1,3})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}

/**
 * Lit un fichier de groupes de vulgarisation : lot, section (existante dans ce lot, avec un moniteur), nom du groupe,
 * village (parmi ceux de la section) et délégué facultatifs. Le moniteur du groupe est celui de sa section ; une colonne
 * « Matricule du moniteur » d'un ancien modèle est ignorée. Une ligne en erreur n'empêche pas d'enregistrer les autres.
 */
export function parseGroupRows(
  rows: readonly (readonly unknown[])[],
  lots: readonly Lot[],
  sections: readonly Section[],
  monitors: readonly User[],
  groups: readonly Group[],
): GroupImport {
  const empty = { ready: [], errors: [], existing: 0 } as const;
  const [header, ...body] = rows;
  if (!header || body.every((r) => r.every((c) => cellText(c) === ''))) {
    return { ...empty, fileError: 'Le fichier ne contient aucune ligne à importer.' };
  }
  const names = header.map((h) => normalize(cellText(h)));
  const col = (...labels: string[]) => names.findIndex((n) => labels.includes(n));
  const lotCol = col('lot');
  const sectionCol = col('section');
  const nameCol = col('groupe', 'nom du groupe');
  const villageCol = col('village');
  const delegateCol = col('delegue', 'delegue du groupe');
  if (lotCol < 0 || sectionCol < 0 || nameCol < 0) {
    return {
      ...empty,
      fileError:
        'Les colonnes « Lot », « Section » et « Groupe » sont introuvables sur la première ligne.',
    };
  }

  const monitorById = new Map(monitors.map((m) => [m.id, m]));
  const taken = new Set(groups.map((g) => `${g.sectionId}|${normalize(g.name)}`));
  const inFile = new Set<string>();
  const ready: GroupImportItem[] = [];
  const errors: GroupImportError[] = [];
  let existing = 0;

  body.forEach((cells, index) => {
    const row = index + 2;
    const text = (c: number) => (c < 0 ? '' : cellText(cells[c]));
    const [lotText, sectionText, name, village, delegate] = [
      text(lotCol),
      text(sectionCol),
      text(nameCol),
      text(villageCol),
      text(delegateCol),
    ];
    if (![lotText, sectionText, name, village, delegate].some(Boolean)) {
      return;
    }
    const fail = (message: string): void => {
      errors.push({ row, message });
    };

    const number = lotNumberOf(lotText);
    if (number === null) {
      return fail(
        lotText ? `Le lot « ${lotText} » n’est pas un numéro de lot.` : 'Le lot n’est pas indiqué.',
      );
    }
    const lot = lots.find((l) => l.number === number);
    if (!lot) {
      return fail(`Le lot ${number} n’est pas dans votre secteur.`);
    }
    if (!sectionText) {
      return fail('La section n’est pas indiquée.');
    }
    const section = sections.find(
      (s) => s.lotId === lot.id && normalize(s.name) === normalize(sectionText),
    );
    if (!section) {
      return fail(`La section « ${sectionText} » n’existe pas dans le lot ${number}.`);
    }
    if (!name) {
      return fail('Le nom du groupe n’est pas indiqué.');
    }
    if (name.length > MAX_NAME) {
      return fail(`Le nom du groupe dépasse ${MAX_NAME} caractères.`);
    }
    if (village.length > MAX_TEXT || delegate.length > MAX_TEXT) {
      return fail(`Le village et le délégué sont limités à ${MAX_TEXT} caractères.`);
    }
    if (!section.monitorId) {
      return fail(`La section « ${section.name} » n’a pas de moniteur : désignez-en un d’abord.`);
    }
    const matched = village
      ? section.villages.find((v) => normalize(v) === normalize(village))
      : undefined;
    if (village && !matched) {
      return fail(
        `Le village « ${village} » n’est pas un village de la section « ${section.name} » : ajoutez-le d’abord à la section.`,
      );
    }
    const monitor = monitorById.get(section.monitorId);
    const key = `${section.id}|${normalize(name)}`;
    if (taken.has(key)) {
      existing += 1;
      return;
    }
    if (inFile.has(key)) {
      return fail(`Le groupe « ${name} » figure déjà dans le fichier pour cette section.`);
    }
    inFile.add(key);
    ready.push({
      row,
      lotNumber: number,
      sectionName: section.name,
      monitorName: monitor ? `${monitor.lastName} ${monitor.firstName}` : 'Moniteur de la section',
      input: {
        lotId: lot.id,
        sectionId: section.id,
        name: name.replace(/\s+/g, ' '),
        village: matched ?? '',
        delegate,
        monitorId: section.monitorId,
      },
    });
  });

  return { ready, errors, existing };
}
