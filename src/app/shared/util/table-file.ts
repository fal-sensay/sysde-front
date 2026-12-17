import { csvBytes, decodeCsv, parseCsv, toCsv } from './csv';
import { downloadBytes } from './xlsx';

/** Une ligne dont la première cellule commence par « # » est un commentaire du modèle : elle est ignorée à l'import. */
const isComment = (row: readonly string[]): boolean => row[0]?.trimStart().startsWith('#') ?? false;

/**
 * Lecture d'un fichier à importer : CSV d'échange (le modèle), ou classeur .xlsx enregistré depuis Excel.
 * Rend les lignes de la première feuille ; les commentaires du modèle sont vidés sans changer la numérotation.
 */
export async function readTableFile(file: File): Promise<readonly (readonly unknown[])[]> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const rows = parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
    return rows.map((row) => (isComment(row) ? [] : row));
  }
  const { readSheet } = await import('read-excel-file/browser');
  return readSheet(file);
}

/** Fichier accepté à l'import : le CSV d'échange, ou un classeur Excel. */
export const TABLE_FILE_ACCEPT =
  '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const TABLE_FILE_PATTERN = /\.(csv|xlsx)$/i;
export const TABLE_FILE_ERROR = 'Choisissez un fichier CSV (.csv), ou Excel (.xlsx).';

/**
 * Télécharge un modèle CSV : en-tête, exemples, puis l'aide en lignes de commentaire (« # … »), un bloc après l'autre.
 */
export function downloadCsvModel(
  header: readonly string[],
  examples: readonly (readonly (string | number)[])[],
  help: readonly (readonly string[])[],
  filename: string,
): void {
  const comments = help.flatMap((block) => [[''], ...block.map((line) => [`# ${line}`])]);
  const csv = toCsv(header, [...examples.map((row) => row.map(String)), ...comments]);
  downloadBytes(csvBytes(csv), filename, 'text/csv;charset=utf-8');
}
