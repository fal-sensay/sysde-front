import type {
  Plantation,
  PlantationDetail,
  PlantationDetailDto,
  PlantationDto,
} from './plantations.models';

const UNKNOWN = '—';

/** Convertit une plantation du back ; tolère les champs facultatifs absents. */
export function toPlantation(dto: PlantationDto): Plantation {
  return {
    id: dto.id,
    code: dto.code,
    name: dto.name?.trim() || dto.code,
    ...(dto.nationalNumber ? { nationalNumber: dto.nationalNumber } : {}),
    planter: {
      name: dto.planterName,
      nationalNumber: dto.planterNationalNumber?.trim() || UNKNOWN,
      ...(dto.planterCode ? { code: dto.planterCode } : {}),
    },
    village: dto.village?.trim() || UNKNOWN,
    operator: dto.operator,
    sectorCode: dto.sectorCode,
    sectorName: dto.sectorName,
    lot: dto.lot,
    section: dto.section,
    ...(dto.sectionId ? { sectionId: dto.sectionId, sectionName: dto.sectionName ?? '' } : {}),
    hectares: dto.hectares,
    plantedYear: dto.plantedYear ?? 0,
    ...(dto.tappingYear ? { tappingYear: dto.tappingYear } : {}),
    ...(dto.destroyedYear ? { destroyedYear: dto.destroyedYear } : {}),
    clone: dto.clone?.trim() || UNKNOWN,
    stage: dto.stage,
    geolocated: dto.geolocated,
    ...(dto.geoCode ? { geoCode: dto.geoCode } : {}),
  };
}

/** Convertit le détail : la plantation, la version, et le contact et la pièce quand le back les donne. */
export function toDetail(dto: PlantationDetailDto): PlantationDetail {
  return {
    plantation: toPlantation(dto),
    ...(dto.declaredHectares !== null && dto.declaredHectares !== undefined
      ? { declaredHectares: dto.declaredHectares }
      : {}),
    version: dto.version,
    ...(dto.planterContact ? { contact: dto.planterContact } : {}),
    ...(dto.idCardType ? { idCardType: dto.idCardType } : {}),
    ...(dto.idCardNumberMasked ? { idCardNumberMasked: dto.idCardNumberMasked } : {}),
  };
}
