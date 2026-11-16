/** État de la plantation. */
export type PlantationStage = 'SAIGNEE' | 'JEUNE';

export const STAGE_LABEL: Readonly<Record<PlantationStage, string>> = {
  SAIGNEE: 'En saignée',
  JEUNE: 'Jeune plantation',
};

/**
 * Plantation telle que SysDE l'affiche. Les plantations viennent d'une base externe, via le back
 * (voir `plantations.mapper.ts`) : SysDE les consulte, il ne les crée ni ne les modifie.
 */
export interface Plantation {
  readonly id: string;
  readonly code: string;
  readonly planter: { readonly name: string; readonly phone: string };
  readonly village: string;
  readonly operator: string;
  readonly sectorCode: string;
  readonly sectorName: string;
  readonly lot: number;
  /** Section indiquée par la base externe (texte brut) ; l'affectation faite dans SysDE est `sectionId`. */
  readonly section: string;
  /** Section de SysDE à laquelle le chef secteur a affecté la plantation ; absente tant qu'elle ne l'est pas. */
  readonly sectionId?: string;
  readonly sectionName?: string;
  readonly hectares: number;
  readonly plantedYear: number;
  readonly clone: string;
  readonly stage: PlantationStage;
  readonly geolocated: boolean;
}

/** Plantation telle que la renvoie le back (`GET /plantations`, vocabulaire camelCase) ; les champs `null` sont absents. */
export interface PlantationDto {
  readonly id: string;
  readonly code: string;
  readonly planterName: string;
  readonly planterPhone?: string | null;
  readonly village?: string | null;
  /** Acronyme de l'opérateur titulaire du lot dans SysDE. */
  readonly operator: string;
  readonly sectorCode: string;
  readonly sectorName: string;
  readonly lot: number;
  readonly section: string;
  /** Affectation faite dans SysDE (section créée par le chef secteur). */
  readonly sectionId?: string | null;
  readonly sectionName?: string | null;
  readonly hectares: number;
  readonly plantedYear?: number | null;
  readonly clone?: string | null;
  readonly stage: PlantationStage;
  readonly geolocated: boolean;
}
