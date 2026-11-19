import { describe, expect, it } from 'vitest';

import { GROUP_TEMPLATE_HEADER, parseGroupRows } from './groups.import';
import type { Group, Lot, Section, User } from './settings.models';

const HEADER = [...GROUP_TEMPLATE_HEADER];
const lots = [
  { id: 'l3', sectorId: 's1', number: 3, description: '' },
  { id: 'l4', sectorId: 's1', number: 4, description: '' },
] as Lot[];
const sections = [
  { id: 'a3', lotId: 'l3', name: 'A', description: '' },
  { id: 'b3', lotId: 'l3', name: 'Nord', description: '' },
  { id: 'a4', lotId: 'l4', name: 'A', description: '' },
] as Section[];
const monitors = [
  { id: 'm1', matricule: 'SAPH-MO-00001', lastName: 'KONE', firstName: 'Awa' },
] as User[];
const groups = [{ id: 'g1', lotId: 'l3', sectionId: 'a3', name: 'Existant' }] as Group[];

const parse = (...lines: unknown[][]) =>
  parseGroupRows([HEADER, ...lines], lots, sections, monitors, groups);

describe('parseGroupRows', () => {
  it('prépare un groupe valide, le lot pouvant s’écrire « Lot 3 » et le matricule sans casse', () => {
    const result = parse(['Lot 3', 'nord', 'Les Aigles', 'Bonoua', 'Yao', 'saph-mo-00001']);
    expect(result.errors).toEqual([]);
    expect(result.ready).toHaveLength(1);
    expect(result.ready[0]).toMatchObject({
      row: 2,
      lotNumber: 3,
      sectionName: 'Nord',
      monitorName: 'KONE Awa',
      input: {
        lotId: 'l3',
        sectionId: 'b3',
        name: 'Les Aigles',
        village: 'Bonoua',
        delegate: 'Yao',
        monitorId: 'm1',
      },
    });
  });

  it('accepte un lot numérique et laisse village et délégué vides', () => {
    const result = parse([4, 'A', 'G1', '', '', 'SAPH-MO-00001']);
    expect(result.errors).toEqual([]);
    expect(result.ready[0]?.input).toMatchObject({ lotId: 'l4', village: '', delegate: '' });
  });

  it('refuse un lot inconnu, une section absente du lot et un moniteur inconnu', () => {
    const result = parse(
      [9, 'A', 'G', '', '', 'SAPH-MO-00001'],
      [3, 'Sud', 'G', '', '', 'SAPH-MO-00001'],
      [3, 'A', 'G', '', '', 'SAPH-MO-99999'],
      ['abc', 'A', 'G', '', '', 'SAPH-MO-00001'],
    );
    expect(result.ready).toEqual([]);
    expect(result.errors.map((e) => e.row)).toEqual([2, 3, 4, 5]);
    expect(result.errors[0]!.message).toContain('lot 9');
    expect(result.errors[1]!.message).toContain('« Sud »');
    expect(result.errors[2]!.message).toContain('SAPH-MO-99999');
  });

  it('compte un groupe déjà présent dans la section, et signale un doublon du fichier', () => {
    const result = parse(
      [3, 'A', 'existant', '', '', 'SAPH-MO-00001'],
      [3, 'A', 'Nouveau', '', '', 'SAPH-MO-00001'],
      [3, 'A', 'nouveau', '', '', 'SAPH-MO-00001'],
      [4, 'A', 'Nouveau', '', '', 'SAPH-MO-00001'],
    );
    expect(result.existing).toBe(1);
    expect(result.ready.map((r) => r.row)).toEqual([3, 5]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ row: 4 });
  });

  it('exige le nom, le matricule et limite le nom à 50 caractères', () => {
    const result = parse(
      [3, 'A', '', '', '', 'SAPH-MO-00001'],
      [3, 'A', 'G', '', '', ''],
      [3, 'A', 'x'.repeat(51), '', '', 'SAPH-MO-00001'],
    );
    expect(result.errors.map((e) => e.row)).toEqual([2, 3, 4]);
  });

  it('ignore les lignes vides et refuse un fichier sans colonnes ou sans lignes', () => {
    expect(parse([null, '', '', '', '', '']).fileError).toBeDefined();
    expect(
      parseGroupRows([['Lot', 'Section']], lots, sections, monitors, groups).fileError,
    ).toBeDefined();
    expect(
      parseGroupRows(
        [
          ['Lot', 'Section'],
          [3, 'A'],
        ],
        lots,
        sections,
        monitors,
        groups,
      ).fileError,
    ).toContain('colonnes');
  });
});
