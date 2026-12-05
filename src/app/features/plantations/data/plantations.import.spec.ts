import {
  IMPORT_COLUMNS,
  convertImportRows,
  importTemplate,
  normalizeHeader,
  reasonInFrench,
} from './plantations.import';

const labels = IMPORT_COLUMNS.map((c) => c.label);

describe('plantations.import', () => {
  it('reconnaît les en-têtes sans tenir compte des accents, de la casse ni des étoiles', () => {
    expect(normalizeHeader('Lot (numéro) *')).toBe(normalizeHeader('LOT (NUMERO)'));
    expect(normalizeHeader('Année de saignée')).toBe('annee de saignee');
  });

  it('propose un modèle dont les en-têtes sont tous reconnus', () => {
    const [sheet, notice] = importTemplate();
    expect(sheet.header).toEqual(labels);
    expect(notice.rows.length).toBeGreaterThan(IMPORT_COLUMNS.length);
    // Sans ligne de données, seul « aucune plantation » est signalé : l'en-tête est conforme.
    const result = convertImportRows([sheet.header]);
    expect(result).toEqual({
      ok: false,
      errors: [
        'Le classeur ne contient aucune plantation : remplissez la feuille à partir de la ligne 2.',
      ],
    });
  });

  it('convertit en CSV avec les noms de colonnes du back, lignes vides comprises', () => {
    const result = convertImportRows([
      ['Lot (numéro) *', 'Nom de la plantation *', 'Village', 'Année de plantation'],
      ['1', 'Plantation A', 'Gnagne', '2015'],
      [],
      ['2', 'Plantation "B"; test', '', ''],
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows).toBe(2);
      expect(result.csv).toBe(
        String.fromCharCode(0xfeff) +
          'ref_lot;nom_plantation;village;annee_planting\r\n' +
          '1;Plantation A;Gnagne;2015\r\n' +
          '\r\n' +
          '2;"Plantation ""B""; test";;\r\n',
      );
    }
  });

  it('accepte aussi les noms de colonnes du back', () => {
    const result = convertImportRows([
      ['ref_lot', 'nom_plantation'],
      ['3', 'X'],
    ]);
    expect(result.ok).toBe(true);
  });

  it('signale les colonnes obligatoires absentes, inconnues ou en double', () => {
    const result = convertImportRows([
      ['Village', 'Couleur', 'Village'],
      ['a', 'b', 'c'],
    ]);
    expect(result).toEqual({
      ok: false,
      errors: [
        'Colonnes obligatoires absentes : « Lot (numéro) » et « Nom de la plantation ».',
        'Colonnes inconnues : « Couleur ». Utilisez les en-têtes du modèle d’import.',
        'Colonnes en double : « Village ».',
      ],
    });
  });

  it('refuse un classeur vide', () => {
    expect(convertImportRows([])).toMatchObject({ ok: false });
    expect(convertImportRows([['', '']])).toMatchObject({ ok: false });
  });

  it('remplace les noms de colonnes des motifs de rejet par les en-têtes du modèle', () => {
    expect(
      reasonInFrench('« abc » n’est pas un nombre entier valide (colonne « annee_planting »).'),
    ).toBe('« abc » n’est pas un nombre entier valide (colonne « Année de plantation »).');
    expect(reasonInFrench('La colonne « ref_lot » est obligatoire.')).toBe(
      'La colonne « Lot (numéro) » est obligatoire.',
    );
    expect(reasonInFrench('Ce code existe déjà.')).toBe('Ce code existe déjà.');
  });
});
