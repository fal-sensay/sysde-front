import { buildXlsx } from './xlsx';
import { columnIndex, readXlsx } from './xlsx-read';

describe('xlsx-read', () => {
  it('lit les références de colonne', () => {
    expect([columnIndex('A1'), columnIndex('B3'), columnIndex('Z9'), columnIndex('AA1')]).toEqual([
      0, 1, 25, 26,
    ]);
  });

  it('relit un classeur écrit par buildXlsx, lignes vides comprises', async () => {
    const bytes = buildXlsx(
      {
        name: 'Plantations',
        header: ['Lot', 'Nom', 'Superficie'],
        rows: [
          [1, 'Été & co', 8.94],
          [null, null, null],
          ['2', 'Autre', null],
        ],
      },
      { name: 'Notice', header: ['Colonne'], rows: [['ignorée']] },
    );
    const rows = await readXlsx(new Blob([bytes as BlobPart]));
    expect(rows[0]).toEqual(['Lot', 'Nom', 'Superficie']);
    expect(rows[1]).toEqual(['1', 'Été & co', '8.94']);
    expect(rows[2]?.every((c) => c === '') ?? true).toBe(true);
    expect(rows[3]).toEqual(['2', 'Autre']);
    expect(rows).toHaveLength(4);
  });

  it('refuse un fichier qui n’est pas un classeur', async () => {
    await expect(readXlsx(new Blob(['pas un zip']))).rejects.toThrow(/classeur Excel/);
  });
});
