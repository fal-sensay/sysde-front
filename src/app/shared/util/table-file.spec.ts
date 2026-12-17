import { csvBytes, toCsv } from './csv';
import { readTableFile } from './table-file';

describe('readTableFile', () => {
  it('lit un modèle CSV et vide les lignes de commentaire sans changer la numérotation', async () => {
    const csv = toCsv(
      ['Date début', 'Activité'],
      [
        ['05/02/2026', 'Visite de plantation'],
        [''],
        ['# Aide : ignorée'],
        ['06/02/2026', 'Recyclage'],
      ],
    );
    const file = new File([csvBytes(csv) as BlobPart], 'modele.csv', { type: 'text/csv' });
    expect(await readTableFile(file)).toEqual([
      ['Date début', 'Activité'],
      ['05/02/2026', 'Visite de plantation'],
      [],
      [],
      ['06/02/2026', 'Recyclage'],
    ]);
  });
});
