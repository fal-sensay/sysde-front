import type { Plantation } from '../../plantations/data/plantations.models';
import { areaByLot, totalArea } from './dashboard.plantations';

const plantation = (lot: number, stage: Plantation['stage'], hectares: number): Plantation =>
  ({ lot, stage, hectares }) as Plantation;

describe('areaByLot', () => {
  it('somme les hectares par lot, en saignée (CER) et en jeunes plantations (CNER), lots triés', () => {
    const lots = areaByLot([
      plantation(2, 'JEUNE', 3.25),
      plantation(1, 'SAIGNEE', 10.5),
      plantation(1, 'SAIGNEE', 4.25),
      plantation(1, 'JEUNE', 2),
    ]);
    expect(lots).toEqual([
      { lot: 1, tapping: 14.8, young: 2, total: 16.8 },
      { lot: 2, tapping: 0, young: 3.3, total: 3.3 },
    ]);
  });

  it("ignore les plantations détruites et n'affiche pas un lot qui n'en a plus que de détruites", () => {
    expect(areaByLot([plantation(1, 'DETRUITE', 9), plantation(2, 'SAIGNEE', 5)])).toEqual([
      { lot: 2, tapping: 5, young: 0, total: 5 },
    ]);
    expect(areaByLot([])).toEqual([]);
  });
});

describe('totalArea', () => {
  it('additionne tous les lots', () => {
    const total = totalArea(areaByLot([plantation(1, 'SAIGNEE', 10), plantation(2, 'JEUNE', 2.5)]));
    expect(total).toEqual({ tapping: 10, young: 2.5, total: 12.5 });
  });
});
