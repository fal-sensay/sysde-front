import { PdfDocument, textWidth, winAnsi } from './pdf';

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => String.fromCharCode(b)).join('');

describe('pdf', () => {
  it('encode les accents français en WinAnsi', () => {
    expect(winAnsi('é')).toEqual([0xe9]);
    expect(winAnsi('à ç î ô')).toEqual([0xe0, 0x20, 0xe7, 0x20, 0xee, 0x20, 0xf4]);
    expect(winAnsi('’ — …')).toEqual([0x92, 0x20, 0x97, 0x20, 0x85]);
    expect(winAnsi('1 284')).toEqual([0x31, 0x20, 0x32, 0x38, 0x34]);
    expect(winAnsi('▲')).toEqual([63]);
  });

  it('mesure les textes (Helvetica)', () => {
    expect(textWidth('', 10)).toBe(0);
    expect(textWidth('i', 1000)).toBe(222);
    expect(textWidth('W', 1000, true)).toBe(944);
    expect(textWidth('é', 10)).toBe(textWidth('e', 10));
    expect(textWidth('Abc', 10, true)).toBeGreaterThan(textWidth('Abc', 10));
  });

  it('écrit un PDF valide : en-tête, table des références exacte, fin de fichier', () => {
    const doc = new PdfDocument('Reporting « test »');
    const page = doc.addPage();
    page.rect(10, 10, 100, 20, { fill: '#0f6b47', radius: 4 });
    page.text(20, 50, 'Taux (80 %) — réalisées', { bold: true, size: 12 });
    page.ringSegment(200, 200, 50, 30, 0, 288, '#0f6b47');
    page.line(0, 0, 100, 100, { dash: [3, 2] });
    doc.addPage().text(20, 30, 'Page 2');
    const bytes = doc.build();
    const text = latin1(bytes);

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('Taux \\(80 %\\) \\227 r\\351alis\\351es');

    // Chaque entrée de la table des références pointe exactement sur « n 0 obj ».
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const entries = text
      .slice(xrefAt)
      .split('\n')
      .slice(3)
      .filter((l) => /^\d{10} 00000 n/.test(l));
    expect(entries.length).toBe(9);
    entries.forEach((entry, i) => {
      const offset = Number(entry.slice(0, 10));
      expect(text.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });

    // La longueur déclarée d'un flux est celle de son contenu.
    for (const match of text.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
      const start = (match.index ?? 0) + match[0].length;
      expect(text.slice(start + Number(match[1]), start + Number(match[1]) + 10)).toBe(
        '\nendstream',
      );
    }
  });
});
