// Écriture d'un classeur Excel (.xlsx) d'une seule feuille, sans bibliothèque : un .xlsx est un zip de fichiers XML.
// Cellules : texte, nombre ou vide. Première ligne en gras, figée, avec filtre automatique.

export type XlsxCell = string | number | null | undefined;

export interface XlsxSheet {
  /** Nom de l'onglet (31 caractères au plus, sans `[ ] : * ? / \`). */
  readonly name: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly XlsxCell[])[];
  /** Largeur de chaque colonne, en caractères ; à défaut déduite du contenu. */
  readonly widths?: readonly number[];
  /** Colonnes (base 0) au format texte : Excel n'y supprime pas les zéros de tête d'un numéro de téléphone. */
  readonly textColumns?: readonly number[];
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const ENCODER = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Lettres de colonne : 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = '';
  let n = index;
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

/** Échappe le texte pour le XML et retire les caractères de contrôle qu'il interdit. */
export function xmlText(value: string): string {
  let kept = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    const forbidden =
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      code === 0xfffe ||
      code === 0xffff;
    if (!forbidden) {
      kept += char;
    }
  }
  return kept
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Nom d'onglet valide pour un libellé : caractères interdits remplacés, 31 caractères au plus. */
export function sheetName(name: string): string {
  return (
    name
      .replace(/[[\]:*?/\\]/g, ' ')
      .trim()
      .slice(0, 31) || 'Feuille1'
  );
}

function cellXml(ref: string, cell: XlsxCell, style: number, textStyle = 0): string {
  const s = style ? ` s="${style}"` : '';
  if (cell === null || cell === undefined || cell === '') {
    return style ? `<c r="${ref}"${s}/>` : '';
  }
  if (typeof cell === 'number' && Number.isFinite(cell)) {
    return `<c r="${ref}"${s}><v>${cell}</v></c>`;
  }
  const text = xmlText(String(cell));
  return `<c r="${ref}"${s || (textStyle ? ` s="${textStyle}"` : '')} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function worksheetXml(sheet: XlsxSheet): string {
  const columns = sheet.header.length;
  const widths = sheet.header.map((title, i) => {
    if (sheet.widths?.[i]) {
      return sheet.widths[i];
    }
    const longest = sheet.rows.reduce(
      (max, row) => Math.max(max, String(row[i] ?? '').length),
      title.length,
    );
    return Math.min(60, Math.max(8, longest + 2));
  });
  const head = sheet.header.map((title, i) => cellXml(`${columnName(i)}1`, title, 1)).join('');
  const body = sheet.rows
    .map((row, r) => {
      const cells = row
        .slice(0, columns)
        .map((cell, i) =>
          cellXml(`${columnName(i)}${r + 2}`, cell, 0, sheet.textColumns?.includes(i) ? 2 : 0),
        )
        .join('');
      return `<row r="${r + 2}">${cells}</row>`;
    })
    .join('');
  const last = `${columnName(Math.max(0, columns - 1))}${sheet.rows.length + 1}`;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${widths
      .map((w, i) => {
        const text = sheet.textColumns?.includes(i) ? ' style="2"' : '';
        return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${text}/>`;
      })
      .join('')}</cols>` +
    `<sheetData><row r="1">${head}</row>${body}</sheetData>` +
    `<autoFilter ref="A1:${last}"/>` +
    '</worksheet>'
  );
}

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFDFF3E6"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
  '</styleSheet>';

interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
}

function u16(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff];
}

function u32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

/** Zip sans compression (méthode « stockée ») : suffisant pour un classeur, et sans dépendance. */
export function zip(entries: readonly ZipEntry[]): Uint8Array {
  const time = 0; // 00:00:00
  const date = (1 << 5) | 1; // 01/01/1980
  const parts: number[][] = [];
  const central: number[][] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = [...ENCODER.encode(entry.name)];
    const crc = crc32(entry.data);
    const size = entry.data.length;
    const local = [
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0x0800),
      ...u16(0),
      ...u16(time),
      ...u16(date),
      ...u32(crc),
      ...u32(size),
      ...u32(size),
      ...u16(name.length),
      ...u16(0),
      ...name,
    ];
    parts.push(local);
    central.push([
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(0x0800),
      ...u16(0),
      ...u16(time),
      ...u16(date),
      ...u32(crc),
      ...u32(size),
      ...u32(size),
      ...u16(name.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset),
      ...name,
    ]);
    offset += local.length + size;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = [
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralSize),
    ...u32(offset),
    ...u16(0),
  ];
  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let at = 0;
  entries.forEach((entry, i) => {
    out.set(parts[i] ?? [], at);
    at += (parts[i] ?? []).length;
    out.set(entry.data, at);
    at += entry.data.length;
  });
  for (const c of central) {
    out.set(c, at);
    at += c.length;
  }
  out.set(end, at);
  return out;
}

/** Classeur .xlsx (octets) : une ou plusieurs feuilles ; la première est celle que lit l'import. */
export function buildXlsx(sheet: XlsxSheet, ...more: readonly XlsxSheet[]): Uint8Array {
  const sheets = [sheet, ...more];
  const text = (name: string, content: string): ZipEntry => ({
    name,
    data: ENCODER.encode(content),
  });
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zip([
    text(
      '[Content_Types].xml',
      `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    ),
    text(
      '_rels/.rels',
      `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>` +
        '</Relationships>',
    ),
    text(
      'xl/workbook.xml',
      `${xml}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}">` +
        `<sheets>${sheets
          .map(
            (s, i) =>
              `<sheet name="${xmlText(sheetName(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join('')}</sheets></workbook>`,
    ),
    text(
      'xl/_rels/workbook.xml.rels',
      `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    text('xl/styles.xml', STYLES_XML),
    ...sheets.map((s, i) => text(`xl/worksheets/sheet${i + 1}.xml`, worksheetXml(s))),
  ]);
}

/** Télécharge des octets sous un nom de fichier. */
export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
