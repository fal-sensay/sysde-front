import { describe, expect, it } from 'vitest';

import { GROUP_TEMPLATE_HEADER, parseGroupRows } from './groups.import';
import type { Group, Lot, Section, User } from './settings.models';

const HEADER = [...GROUP_TEMPLATE_HEADER];
const lots = [
  { id: 'l3', sectorId: 's1', number: 3, description: '' },
  { id: 'l4', sectorId: 's1', number: 4, description: '' },
] as Lot[];
const sections = [
  { id: 'a3', lotId: 'l3', name: 'A', description: '', monitorId: 'm1', villages: ['Bonoua'] },
  { id: 'b3', lotId: 'l3', name: 'Nord', description: '', monitorId: 'm1', villages: ['Adzopé'] },
  { id: 'a4', lotId: 'l4', name: 'A', description: '', monitorId: null, villages: [] },
] as Section[];
const monitors = [{ id: 'm1', lastName: 'KONE', firstName: 'Awa' }] as User[];
const groups = [{ id: 'g1', lotId: 'l3', sectionId: 'a3', name: 'Existant' }] as Group[];

const parse = (...lines: unknown[][]) =>
  parseGroupRows([HEADER, ...lines], lots, sections, monitors, groups);

describe('parseGroupRows', () => {
  it('prépare un groupe valide : le lot peut s’écrire « Lot 3 », le moniteur est celui de la section', () => {
    const result = parse(['Lot 3', 'nord', 'Les Aigles', 'adzope', 'Yao']);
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
        village: 'Adzopé',
        delegate: 'Yao',
        monitorId: 'm1',
      },
    });
  });

  it('laisse village et délégué vides', () => {
    const result = parse([3, 'A', 'G1', '', '']);
    expect(result.errors).toEqual([]);
    expect(result.ready[0]?.input).toMatchObject({ village: '', delegate: '' });
  });

  it('refuse un lot inconnu ou invalide et une section absente du lot', () => {
    const result = parse([9, 'A', 'G', '', ''], [3, 'Sud', 'G', '', ''], ['abc', 'A', 'G', '', '']);
    expect(result.ready).toEqual([]);
    expect(result.errors.map((e) => e.row)).toEqual([2, 3, 4]);
    expect(result.errors[0]!.message).toContain('lot 9');
    expect(result.errors[1]!.message).toContain('« Sud »');
  });

  it('refuse une section sans moniteur et un village qui n’est pas celui de la section', () => {
    const result = parse([4, 'A', 'G', '', ''], [3, 'A', 'G', 'Adzopé', '']);
    expect(result.ready).toEqual([]);
    expect(result.errors[0]!.message).toContain('pas de moniteur');
    expect(result.errors[1]!.message).toContain('pas un village de la section');
  });

  it('compte un groupe déjà présent dans la section, et signale un doublon du fichier', () => {
    const result = parse(
      [3, 'A', 'existant', '', ''],
      [3, 'A', 'Nouveau', '', ''],
      [3, 'A', 'nouveau', '', ''],
      [3, 'Nord', 'Nouveau', '', ''],
    );
    expect(result.existing).toBe(1);
    expect(result.ready.map((r) => r.row)).toEqual([3, 5]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ row: 4 });
  });

  it('exige le nom et le limite à 50 caractères', () => {
    const result = parse([3, 'A', '', '', ''], [3, 'A', 'x'.repeat(51), '', '']);
    expect(result.errors.map((e) => e.row)).toEqual([2, 3]);
  });

  it('ignore les lignes vides et refuse un fichier sans colonnes ou sans lignes', () => {
    expect(parse([null, '', '', '', '']).fileError).toBeDefined();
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
