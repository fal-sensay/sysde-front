import { buildDemoPlantations } from './plantations.demo';
import {
  ALL,
  applyFilter,
  checkYears,
  geometryFromGeoJson,
  sectionsFor,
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

  it('totalise les plantations', () => {
    const t = totalsOf(rows);
    expect(t.count).toBe(rows.length);
    expect(t.hectares).toBe(rows.reduce((s, p) => s + p.hectares, 0));
    expect(t.geolocatedRate).toBeGreaterThan(0.8);
    expect(totalsOf([]).geolocatedRate).toBe(0);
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
