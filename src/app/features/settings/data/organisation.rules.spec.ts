import { describe, expect, it } from 'vitest';

import type { Plantation } from '../../plantations/data/plantations.models';
import {
  assignablePlantations,
  bucketSections,
  buildSectionViews,
  filterSections,
  matchReasons,
  orderSections,
  paginate,
  plantationsOfSection,
} from './organisation.rules';
import type { Group, Lot, Section, User } from './settings.models';
import { freeMonitors, hasVillage } from './settings.rules';

const lot = (id: string, number: number): Lot => ({ id, sectorId: 's1', number, description: '' });
const section = (
  id: string,
  lotId: string,
  name: string,
  extra: Partial<Section> = {},
): Section => ({
  id,
  lotId,
  name,
  description: '',
  monitorId: null,
  villages: [],
  ...extra,
});
const user = (id: string, lastName: string, extra: Partial<User> = {}): User =>
  ({
    id,
    lastName,
    firstName: 'Paul',
    poste: 'MO',
    active: true,
    operatorId: 'op',
    sectorId: 's1',
    ...extra,
  }) as User;
const group = (id: string, sectionId: string, name: string): Group => ({
  id,
  lotId: 'l1',
  sectionId,
  name,
  village: '',
  delegate: '',
  monitorId: 'u1',
});
const plantation = (id: string, extra: Partial<Plantation> = {}): Plantation =>
  ({
    id,
    lot: 1,
    sectorCode: '01',
    hectares: 10,
    stage: 'SAIGNEE',
    village: 'Bahoua',
    ...extra,
  }) as Plantation;

const lots = [lot('l1', 1), lot('l2', 2)];
const users = [user('u1', 'Kouassi'), user('u2', 'Koné')];
const sections = [
  section('a', 'l1', 'A', { monitorId: 'u1', villages: ['Bahoua', 'Toupah'] }),
  section('b', 'l1', 'B', { monitorId: 'u2', villages: ['Orbaff'] }),
  section('c', 'l2', 'C'),
];
const groups = [group('g1', 'a', 'GV Toupah'), group('g2', 'b', 'GV Orbaff')];
const plantations = [
  plantation('p1', { sectionId: 'a', hectares: 12.4 }),
  plantation('p2', { sectionId: 'a', hectares: 8.2 }),
  plantation('p3', { sectionId: 'a', stage: 'DETRUITE', hectares: 50 }),
  plantation('p4', { sectionId: 'b', hectares: 5 }),
  plantation('p5'),
  plantation('p6', { stage: 'DETRUITE' }),
  plantation('p7', { lot: 2 }),
];
const views = buildSectionViews(sections, groups, lots, users, plantations);
const view = (id: string) => views.find((v) => v.id === id)!;

describe('buildSectionViews', () => {
  it('compte les plantations vivantes et leurs hectares, sans les détruites', () => {
    expect(view('a').plantations).toBe(2);
    expect(view('a').hectares).toBe(20.6);
    expect(view('c').plantations).toBe(0);
  });

  it('nomme le moniteur et rattache les groupes', () => {
    expect(view('a').monitorName).toBe('Kouassi Paul');
    expect(view('c').monitorName).toBeNull();
    expect(view('a').groups.map((g) => g.name)).toEqual(['GV Toupah']);
  });
});

describe('matchReasons / filterSections', () => {
  it('cherche dans la section, le moniteur, les villages et les groupes, sans casse ni accents', () => {
    expect(matchReasons(view('b'), 'kone')).toEqual(['Moniteur : Koné Paul']);
    expect(matchReasons(view('a'), 'BAHOUA')).toEqual(['Village : Bahoua']);
    expect(matchReasons(view('a'), 'gv tou')).toEqual(['Groupe : GV Toupah']);
    expect(matchReasons(view('a'), 'xyz')).toEqual([]);
    expect(matchReasons(view('a'), '  ')).toEqual([]);
  });

  it('combine recherche, lot et filtre rapide', () => {
    const base = { query: '', lot: null, quick: 'none' } as const;
    expect(filterSections(views, base)).toHaveLength(3);
    expect(filterSections(views, { ...base, query: 'kone' }).map((v) => v.id)).toEqual(['b']);
    expect(filterSections(views, { ...base, lot: 2 }).map((v) => v.id)).toEqual(['c']);
    expect(filterSections(views, { ...base, quick: 'no-monitor' }).map((v) => v.id)).toEqual(['c']);
    expect(filterSections(views, { ...base, quick: 'no-plantation' }).map((v) => v.id)).toEqual([
      'c',
    ]);
    expect(filterSections(views, { ...base, quick: 'no-section' })).toEqual([]);
    expect(filterSections(views, { query: 'kone', lot: 2, quick: 'none' })).toEqual([]);
  });
});

describe('orderSections / bucketSections', () => {
  it('regroupe par lot', () => {
    const buckets = bucketSections(orderSections(views, 'lot'), 'lot');
    expect(buckets.map((b) => [b.label, b.sections.map((s) => s.id)])).toEqual([
      ['Lot 1', ['a', 'b']],
      ['Lot 2', ['c']],
    ]);
    expect(buckets[0]!.hectares).toBe(25.6);
  });

  it('regroupe par moniteur, sans moniteur en dernier', () => {
    const buckets = bucketSections(orderSections(views, 'monitor'), 'monitor');
    expect(buckets.map((b) => b.label)).toEqual(['Koné Paul', 'Kouassi Paul', null]);
  });
});

describe('paginate', () => {
  const items = [1, 2, 3, 4, 5];
  it('découpe et indique les bornes', () => {
    expect(paginate(items, 1, 3)).toMatchObject({
      items: [1, 2, 3],
      pages: 2,
      from: 1,
      to: 3,
      total: 5,
    });
    expect(paginate(items, 2, 3)).toMatchObject({ items: [4, 5], from: 4, to: 5 });
  });
  it('ramène la page dans les bornes et gère le vide', () => {
    expect(paginate(items, 9, 3).page).toBe(2);
    expect(paginate(items, 0, 3).page).toBe(1);
    expect(paginate([], 1, 3)).toMatchObject({ pages: 1, from: 0, to: 0, total: 0 });
  });
});

describe("plantations d'une section", () => {
  it('propose celles du lot sans section, vivantes', () => {
    expect(assignablePlantations(plantations, 1, '01').map((p) => p.id)).toEqual(['p5']);
  });
  it('liste celles déjà affectées, vivantes', () => {
    expect(plantationsOfSection(plantations, 'a').map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});

describe('freeMonitors / hasVillage', () => {
  const all = [
    ...users,
    user('u3', 'Aka'),
    user('u4', 'Inactif', { active: false }),
    user('u5', 'Ailleurs', { sectorId: 's2' }),
  ];
  it("exclut les moniteurs déjà responsables d'une section, les inactifs et ceux d'un autre secteur", () => {
    expect(freeMonitors(all, sections, 's1', 'op').map((u) => u.id)).toEqual(['u3']);
  });
  it('garde le moniteur actuel de la section modifiée', () => {
    expect(freeMonitors(all, sections, 's1', 'op', 'a').map((u) => u.id)).toEqual(['u3', 'u1']);
  });
  it('reconnaît un village sans tenir compte des accents', () => {
    expect(hasVillage(['Adzopé'], 'adzope')).toBe(true);
    expect(hasVillage(['Adzopé'], 'Bahoua')).toBe(false);
  });
});
