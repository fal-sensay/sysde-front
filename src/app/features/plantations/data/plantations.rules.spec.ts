import { wholePercents } from '@shared/util/percent';

import { buildDemoPlantations } from './plantations.demo';
import {
  ALL,
  applyFilter,
  checkYears,
  EXPORT_HEADER,
  exportFileName,
  exportRows,
  geometryFromGeoJson,
  lifeOf,
  sectionsFor,
  shareBy,
  totalsOf,
} from './plantations.rules';

describe('plantations.rules', () => {
  const rows = buildDemoPlantations();

  it('filtre par opérateur puis par secteur', () => {
    const saph = applyFilter(rows, { operator: 'SAPH', sector: ALL });
    expect(saph.length).toBeGreaterThan(0);
    expect(saph.every((p) => p.operator === 'SAPH')).toBe(true);
    const sector = `SAPH/${saph[0]?.sectorCode}`;
    const one = applyFilter(rows, { operator: 'SAPH', sector });
    expect(one.every((p) => p.sectorCode === saph[0]?.sectorCode)).toBe(true);
  });

  it('filtre par lot', () => {
    const lot = String(rows[0]!.lot);
    const kept = applyFilter(rows, { operator: ALL, sector: ALL, lot });
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((p) => String(p.lot) === lot)).toBe(true);
    expect(applyFilter(rows, { operator: ALL, sector: ALL, lot: ALL })).toHaveLength(rows.length);
    expect(applyFilter(rows, { operator: ALL, sector: ALL })).toHaveLength(rows.length);
  });

  it('totalise les plantations', () => {
    const t = totalsOf(rows);
    expect(t.count).toBe(rows.length);
    expect(t.hectares).toBe(rows.reduce((s, p) => s + p.hectares, 0));
    expect(t.geolocatedRate).toBeGreaterThan(0.8);
    expect(totalsOf([]).geolocatedRate).toBe(0);
  });

  it('exporte une ligne par plantation, aussi large que l’en-tête', () => {
    const lines = exportRows(rows);
    expect(lines).toHaveLength(rows.length);
    expect(lines.every((l) => l.length === EXPORT_HEADER.length)).toBe(true);
    const first = lines[0]!;
    expect(first[0]).toBe(rows[0]!.operator);
    expect(first[10]).toBe(rows[0]!.hectares);
    expect(JSON.stringify(lines)).not.toMatch(/contact|idCard/i);
  });

  it('nomme le fichier d’export', () => {
    expect(exportFileName(ALL, '2026-12-04')).toBe('plantations-tous-operateurs-2026-12-04.xlsx');
    expect(exportFileName('SOGB', '2026-12-04')).toBe('plantations-SOGB-2026-12-04.xlsx');
  });

  it('donne la moyenne et le nombre de géolocalisées', () => {
    const t = totalsOf(rows);
    expect(t.averageHectares).toBeCloseTo(t.hectares / rows.length, 6);
    expect(t.geolocated).toBe(rows.filter((p) => p.geolocated).length);
    expect(totalsOf([]).averageHectares).toBe(0);
  });

  it('arrondit les parts pour faire 100', () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholePercents([141, 7, 20]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(wholePercents([0, 0])).toEqual([0, 0]);
    expect(wholePercents([])).toEqual([]);
  });

  it('répartit par clé, les plus étendus d’abord, parts à 100', () => {
    const split = shareBy(rows, (p) => ({ key: p.operator, label: p.operator }));
    expect(split.reduce((s, r) => s + r.count, 0)).toBe(rows.length);
    expect(split.reduce((s, r) => s + r.percent, 0)).toBe(100);
    for (let i = 1; i < split.length; i++) {
      expect(split[i - 1]!.hectares).toBeGreaterThanOrEqual(split[i]!.hectares);
    }
    expect(shareBy([], (p) => ({ key: p.operator, label: p.operator }))).toEqual([]);
  });

  describe('vie d’une plantation', () => {
    it('calcule l’âge et les années de saignée', () => {
      const life = lifeOf({ plantedYear: 2015, tappingYear: 2020 }, 2026);
      expect(life.age).toBe(11);
      expect(life.tappingYears).toBe(6);
      expect(life.tappingUpcoming).toBe(false);
      const t = life.timeline!;
      expect(t.youngPercent).toBeGreaterThan(0);
      expect(t.youngPercent + t.tappedPercent).toBeLessThan(100);
      expect(t.nowPercent).toBeGreaterThan(t.youngPercent);
    });

    it('signale une saignée qui commence plus tard', () => {
      const life = lifeOf({ plantedYear: 2023, tappingYear: 2030 }, 2026);
      expect(life.tappingUpcoming).toBe(true);
      expect(life.tappingYears).toBeUndefined();
      expect(life.timeline!.tappedPercent).toBe(0);
      expect(life.timeline!.youngPercent).toBeGreaterThan(life.timeline!.nowPercent);
    });

    it('arrête la saignée à la destruction', () => {
      const life = lifeOf({ plantedYear: 2000, tappingYear: 2007, destroyedYear: 2024 }, 2026);
      expect(life.tappingYears).toBe(17);
      expect(life.timeline!.end).toBe(2024);
    });

    it('reste sobre sans année de plantation', () => {
      const life = lifeOf({ plantedYear: 0 }, 2026);
      expect(life.age).toBeUndefined();
      expect(life.timeline).toBeUndefined();
    });
  });

  describe('sections d’une plantation', () => {
    const p1 = { ...rows[0]!, lot: 1, sectorCode: 'S01' };
    const p2 = { ...rows[1]!, lot: 2, sectorCode: 'S01' };
    const sectors = [{ id: 'sec1', code: 'S01' }];
    const lots = [
      { id: 'l1', sectorId: 'sec1', number: 1 },
      { id: 'l2', sectorId: 'sec1', number: 2 },
      { id: 'lx', sectorId: 'autre', number: 1 },
    ];
    const sections = [
      { id: 'sc1', lotId: 'l1', name: 'Nord' },
      { id: 'sc2', lotId: 'l2', name: 'Bloc 3' },
      { id: 'scx', lotId: 'lx', name: 'Ailleurs' },
    ];

    it('ne propose que les sections du lot de la plantation', () => {
      expect(sectionsFor(p1, sections, lots, sectors).map((s) => s.id)).toEqual(['sc1']);
      expect(sectionsFor(p2, sections, lots, sectors).map((s) => s.id)).toEqual(['sc2']);
    });
  });

  describe('checkYears', () => {
    it('accepte des années cohérentes et des champs vides', () => {
      expect(checkYears(2012, 2019, null, 2026)).toBeNull();
      expect(checkYears(null, null, null, 2026)).toBeNull();
      expect(checkYears(2012, null, 2027, 2026)).toBeNull();
    });

    it('refuse une année hors limites', () => {
      expect(checkYears(1850, null, null, 2026)).toContain('entre 1900 et 2027');
      expect(checkYears(2012, null, 2040, 2026)).toContain('entre 1900 et 2027');
    });

    it('refuse une saignée ou une destruction avant ce qui les précède', () => {
      expect(checkYears(2015, 2010, null, 2026)).toContain('saignée');
      expect(checkYears(2015, null, 2010, 2026)).toContain('destruction');
      expect(checkYears(2010, 2019, 2015, 2026)).toContain('saignée');
    });
  });

  describe('geometryFromGeoJson', () => {
    const polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-4, 5],
          [-3.9, 5],
          [-3.9, 5.1],
          [-4, 5],
        ],
      ],
    };

    it('lit un polygone, une entité et une collection', () => {
      expect(geometryFromGeoJson(JSON.stringify(polygon)).type).toBe('Polygon');
      expect(
        geometryFromGeoJson(JSON.stringify({ type: 'Feature', properties: {}, geometry: polygon }))
          .type,
      ).toBe('Polygon');
      const collection = {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: null },
          {
            type: 'Feature',
            geometry: { ...polygon, type: 'MultiPolygon', coordinates: [polygon.coordinates] },
          },
        ],
      };
      expect(geometryFromGeoJson(JSON.stringify(collection)).type).toBe('MultiPolygon');
    });

    it('refuse un fichier illisible ou sans polygone', () => {
      expect(() => geometryFromGeoJson('{pas du json')).toThrow('GeoJSON lisible');
      expect(() =>
        geometryFromGeoJson(JSON.stringify({ type: 'Point', coordinates: [-4, 5] })),
      ).toThrow('Aucun polygone');
    });
  });
});
