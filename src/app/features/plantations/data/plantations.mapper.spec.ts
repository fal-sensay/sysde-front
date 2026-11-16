import { toPlantation } from './plantations.mapper';
import type { PlantationDto } from './plantations.models';

const BASE: PlantationDto = {
  id: 'p1',
  code: 'PL-001',
  planterName: 'Kouassi Adjoua',
  operator: 'SAPH',
  sectorCode: 'S01',
  sectorName: 'Aboisso',
  lot: 2,
  section: 'A',
  hectares: 54,
  stage: 'JEUNE',
  geolocated: false,
};

describe('toPlantation', () => {
  it('renseigne les champs facultatifs absents par défaut', () => {
    const p = toPlantation(BASE);
    expect(p.planter.phone).toBe('—');
    expect(p.village).toBe('—');
    expect(p.clone).toBe('—');
    expect(p.stage).toBe('JEUNE');
    expect(p.geolocated).toBe(false);
  });

  it('déduit l’état et la géolocalisation', () => {
    const p = toPlantation({
      ...BASE,
      stage: 'SAIGNEE',
      geolocated: true,
      plantedYear: 2012,
    });
    expect(p.stage).toBe('SAIGNEE');
    expect(p.geolocated).toBe(true);
    expect(p.plantedYear).toBe(2012);
  });

  it('reprend l’affectation faite dans SysDE', () => {
    expect(toPlantation(BASE).sectionId).toBeUndefined();
    const p = toPlantation({ ...BASE, sectionId: 'sc1', sectionName: 'Nord' });
    expect(p.sectionId).toBe('sc1');
    expect(p.sectionName).toBe('Nord');
  });
});
