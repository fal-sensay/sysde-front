// CSV d'échange : écriture (séparateur « ; », lisible directement par Excel en français) et lecture.

/** Marque d'ordre des octets : Excel lit ainsi le fichier en UTF-8. */
const BOM = '﻿';

/** Contenu CSV (séparateur « ; », toutes les cellules entre guillemets). */
export function toCsv(header: readonly string[], lines: readonly (readonly string[])[]): string {
  const cell = (v: string): string => `"${v.replaceAll('"', '""')}"`;
  return [header, ...lines].map((l) => l.map(cell).join(';')).join('\r\n');
}

/** Octets d'un fichier CSV prêt à télécharger (UTF-8 avec marque d'ordre des octets). */
export function csvBytes(csv: string): Uint8Array {
  return new TextEncoder().encode(`${BOM}${csv}\r\n`);
}

/** Texte d'un fichier CSV : UTF-8, ou Windows-1252 quand le fichier vient d'un « CSV » enregistré par Excel. */
export function decodeCsv(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.startsWith(BOM) ? text.slice(1) : text;
}

/** Séparateur du fichier : celui (« ; », « , » ou tabulation) qui revient le plus dans la première ligne non vide. */
function delimiterOf(text: string): string {
  const first = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const count = (d: string): number => first.split(d).length - 1;
  return [';', ',', '\t'].reduce((best, d) => (count(d) > count(best) ? d : best), ';');
}

/**
 * Lignes d'un CSV (guillemets doublés, retours à la ligne dans une cellule acceptés). Les lignes vides sont gardées,
 * pour que les numéros de ligne restent ceux du fichier.
 */
export function parseCsv(text: string): string[][] {
  const delimiter = delimiterOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = (): void => {
    row.push(cell);
    rows.push(row.length === 1 && row[0] === '' ? [] : row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') {
        i++;
      }
      endRow();
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length > 0) {
    endRow();
  }
  return rows;
}
