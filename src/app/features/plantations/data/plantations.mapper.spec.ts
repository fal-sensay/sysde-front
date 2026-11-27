import { toDetail, toPlantation } from './plantations.mapper';
import type { PlantationDetailDto, PlantationDto } from './plantations.models';

const BASE: PlantationDto = {
  id: 'p1',
  code: 'PL-001',
  planterName: 'Kouassi Adjoua',
  operator: 'SAPH',
  sectorCode: 'S01',
  sectorName: 'Aboisso',
  lot: 2,
  section: '',
  hectares: 54,
  stage: 'JEUNE',
  geolocated: false,
};

describe('toPlantation', () => {
  it('renseigne les champs facultatifs absents par défaut', () => {
    const p = toPlantation(BASE);
    expect(p.planter.nationalNumber).toBe('—');
    expect(p.village).toBe('—');
    expect(p.clone).toBe('—');
    expect(p.name).toBe('PL-001');
    expect(p.stage).toBe('JEUNE');
    expect(p.geolocated).toBe(false);
    expect(p.tappingYear).toBeUndefined();
    expect(p.destroyedYear).toBeUndefined();
  });

  it('reprend l’état, les années et la géolocalisation', () => {
    const p = toPlantation({
      ...BASE,
      stage: 'SAIGNEE',
      geolocated: true,
      plantedYear: 2012,
      tappingYear: 2019,
    });
    expect(p.stage).toBe('SAIGNEE');
    expect(p.geolocated).toBe(true);
    expect(p.plantedYear).toBe(2012);
    expect(p.tappingYear).toBe(2019);
  });

  it('accepte une plantation détruite', () => {
    const p = toPlantation({ ...BASE, stage: 'DETRUITE', destroyedYear: 2025 });
    expect(p.stage).toBe('DETRUITE');
    expect(p.destroyedYear).toBe(2025);
  });

  it('reprend l’affectation faite dans SysDE', () => {
    expect(toPlantation(BASE).sectionId).toBeUndefined();
    const p = toPlantation({ ...BASE, sectionId: 'sc1', sectionName: 'Nord' });
    expect(p.sectionId).toBe('sc1');
    expect(p.sectionName).toBe('Nord');
  });
});

describe('toDetail', () => {
  const DETAIL: PlantationDetailDto = { ...BASE, version: 3 };

  it('garde la version, sans contact ni pièce quand le back ne les donne pas', () => {
    const d = toDetail(DETAIL);
    expect(d.version).toBe(3);
    expect(d.contact).toBeUndefined();
    expect(d.idCardNumberMasked).toBeUndefined();
  });

  it('reprend le contact et la pièce masquée', () => {
    const d = toDetail({
      ...DETAIL,
      planterContact: '0700000000',
      idCardType: 'CNI',
      idCardNumberMasked: '••••5678',
      declaredHectares: 12.5,
    });
    expect(d.contact).toBe('0700000000');
    expect(d.idCardType).toBe('CNI');
    expect(d.idCardNumberMasked).toBe('••••5678');
    expect(d.declaredHectares).toBe(12.5);
    expect(d.plantation.id).toBe('p1');
  });
});
