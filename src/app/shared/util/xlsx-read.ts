// Lecture de la première feuille d'un classeur Excel (.xlsx), sans bibliothèque : zip (entrées stockées ou « deflate »)
// puis XML. Rend les cellules en texte, ligne par ligne, avec les lignes vides conservées pour garder la numérotation d'Excel.

export class XlsxReadError extends Error {}

const DECODER = new TextDecoder('utf-8');

interface ZipFileEntry {
  readonly method: number;
  readonly compressedSize: number;
  readonly dataStart: number;
}

function zipEntries(bytes: Uint8Array): Map<string, ZipFileEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) {
    throw new XlsxReadError('Ce fichier n’est pas un classeur Excel (.xlsx) valide.');
  }
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = new Map<string, ZipFileEntry>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) {
      throw new XlsxReadError('Ce fichier n’est pas un classeur Excel (.xlsx) valide.');
    }
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    const name = DECODER.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    entries.set(name, {
      method,
      compressedSize,
      dataStart: localOffset + 30 + localNameLength + localExtraLength,
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new XlsxReadError(
      'Ce navigateur ne sait pas lire un fichier Excel : enregistrez le fichier en CSV.',
    );
  }
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function fileText(
  bytes: Uint8Array,
  entries: ReadonlyMap<string, ZipFileEntry>,
  name: string,
): Promise<string | null> {
  const entry = entries.get(name);
  if (!entry) {
    return null;
  }
  const raw = bytes.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
  if (entry.method === 0) {
    return DECODER.decode(raw);
  }
  if (entry.method === 8) {
    return DECODER.decode(await inflate(raw));
  }
  throw new XlsxReadError('Ce classeur Excel utilise une compression non prise en charge.');
}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new XlsxReadError('Ce classeur Excel est illisible.');
  }
  return doc;
}

/** Texte d'un élément `<si>` ou `<is>` : les `<t>` mis bout à bout, sans la prononciation (`<rPh>`). */
function richText(element: Element): string {
  let out = '';
  for (const t of Array.from(element.getElementsByTagName('t'))) {
    if (t.parentElement?.localName !== 'rPh') {
      out += t.textContent ?? '';
    }
  }
  return out;
}

/** « B3 » → 1 ; « AA1 » → 26. */
export function columnIndex(ref: string): number {
  let n = 0;
  for (const char of ref) {
    const code = char.charCodeAt(0);
    if (code < 65 || code > 90) {
      break;
    }
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

/** Lit la première feuille d'un .xlsx : une liste de lignes, chacune une liste de cellules en texte. */
export async function readXlsx(file: Blob): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = zipEntries(bytes);

  const workbook = await fileText(bytes, entries, 'xl/workbook.xml');
  if (workbook === null) {
    throw new XlsxReadError('Ce fichier n’est pas un classeur Excel (.xlsx) valide.');
  }
  const first = parseXml(workbook).getElementsByTagName('sheet')[0];
  const relId = first?.getAttribute('r:id');
  const rels = await fileText(bytes, entries, 'xl/_rels/workbook.xml.rels');
  let sheetPath = 'xl/worksheets/sheet1.xml';
  if (relId && rels) {
    const target = Array.from(parseXml(rels).getElementsByTagName('Relationship'))
      .find((r) => r.getAttribute('Id') === relId)
      ?.getAttribute('Target');
    if (target) {
      sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    }
  }
  const sheet = await fileText(bytes, entries, sheetPath);
  if (sheet === null) {
    throw new XlsxReadError('La première feuille du classeur est introuvable.');
  }

  const sharedXml = await fileText(bytes, entries, 'xl/sharedStrings.xml');
  const shared = sharedXml
    ? Array.from(parseXml(sharedXml).getElementsByTagName('si')).map(richText)
    : [];

  const rows: string[][] = [];
  for (const row of Array.from(parseXml(sheet).getElementsByTagName('row'))) {
    const rowIndex = Number(row.getAttribute('r') ?? rows.length + 1) - 1;
    const cells: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const ref = c.getAttribute('r');
      const at = ref ? columnIndex(ref) : cells.length;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value: string;
      if (type === 's') {
        value = shared[Number(v)] ?? '';
      } else if (type === 'inlineStr') {
        const inline = c.getElementsByTagName('is')[0];
        value = inline ? richText(inline) : '';
      } else if (type === 'b') {
        value = v === '1' ? 'Oui' : 'Non';
      } else {
        value = v;
      }
      while (cells.length < at) {
        cells.push('');
      }
      cells[at] = value;
    }
    while (rows.length < rowIndex) {
      rows.push([]);
    }
    rows[rowIndex] = cells;
  }
  return rows;
}
