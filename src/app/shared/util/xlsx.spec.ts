import { buildXlsx, columnName, crc32, xmlText } from './xlsx';

const decode = (bytes: Uint8Array, from: number, length: number): string =>
  new TextDecoder().decode(bytes.slice(from, from + length));

/** Relit le zip : noms et contenus des entrées « stockées ». */
function entries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = decode(bytes, at + 30, nameLength);
    const dataAt = at + 30 + nameLength;
    const data = bytes.slice(dataAt, dataAt + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, new TextDecoder().decode(data));
    at = dataAt + size;
  }
  return out;
}

describe('xlsx', () => {
  it('calcule le CRC-32 de référence', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('nomme les colonnes comme Excel', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });

  it('échappe le XML et retire les caractères interdits', () => {
    expect(xmlText('a & <b> "c"\u0001')).toBe('a &amp; &lt;b&gt; &quot;c&quot;');
  });

  it('écrit un classeur complet et lisible', () => {
    const bytes = buildXlsx({
      name: 'Plantations / SAPH',
      header: ['Code', 'Superficie (ha)'],
      rows: [
        ['4502', 18],
        ['Été & co', null],
      ],
    });
    // Fin de zip : signature de fin et nombre d'entrées.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 22 + 10, true)).toBe(6);

    const files = entries(bytes);
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    expect(files.get('xl/workbook.xml')).toContain('name="Plantations   SAPH"');
    const sheet = files.get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Code</t>');
    expect(sheet).toContain('<c r="B2"><v>18</v></c>');
    expect(sheet).toContain('Été &amp; co');
    expect(sheet).not.toContain('r="B3"');
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>');
    expect(sheet).toContain('state="frozen"');
  });
});
