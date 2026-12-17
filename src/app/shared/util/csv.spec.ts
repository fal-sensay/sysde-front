import { csvBytes, decodeCsv, parseCsv, toCsv } from './csv';

describe('csv', () => {
  it('écrit toutes les cellules entre guillemets, séparées par « ; »', () => {
    expect(toCsv(['a', 'b'], [['x"y', 'z']])).toBe('"a";"b"\r\n"x""y";"z"');
  });

  it('relit ce qu’il a écrit, guillemets et retours à la ligne compris', () => {
    const lines = [
      ['x"y', 'a\nb'],
      ['', 'z'],
    ];
    expect(parseCsv(toCsv(['A', 'B'], lines))).toEqual([['A', 'B'], ...lines]);
  });

  it('reconnaît le séparateur « , » et la tabulation', () => {
    expect(parseCsv('a,b\r\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a\tb\n1\t2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('garde les lignes vides pour conserver la numérotation du fichier', () => {
    expect(parseCsv('a;b\n\n1;2')).toEqual([['a', 'b'], [], ['1', '2']]);
  });

  it('lit l’UTF-8 avec marque d’ordre des octets', () => {
    expect(decodeCsv(csvBytes('"Activité"'))).toBe('"Activité"\r\n');
  });

  it('lit un fichier Windows-1252 (CSV enregistré par Excel)', () => {
    const bytes = Uint8Array.from([0x41, 0x63, 0x74, 0x69, 0x76, 0x69, 0x74, 0xe9]); // « Activité »
    expect(decodeCsv(bytes)).toBe('Activité');
  });
});
