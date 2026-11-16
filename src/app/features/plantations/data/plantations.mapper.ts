import type { Plantation, PlantationDto } from './plantations.models';

const UNKNOWN = '—';

/** Convertit une plantation du back ; tolère les champs facultatifs absents. */
export function toPlantation(dto: PlantationDto): Plantation {
  return {
    id: dto.id,
    code: dto.code,
    planter: { name: dto.planterName, phone: dto.planterPhone?.trim() || UNKNOWN },
    village: dto.village?.trim() || UNKNOWN,
    operator: dto.operator,
    sectorCode: dto.sectorCode,
    sectorName: dto.sectorName,
    lot: dto.lot,
    section: dto.section,
    ...(dto.sectionId ? { sectionId: dto.sectionId, sectionName: dto.sectionName ?? '' } : {}),
    hectares: dto.hectares,
    plantedYear: dto.plantedYear ?? 0,
    clone: dto.clone?.trim() || UNKNOWN,
    stage: dto.stage,
    geolocated: dto.geolocated,
  };
}
