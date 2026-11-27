/** État de la plantation : jeune, en saignée, ou détruite (année de destruction atteinte). */
export type PlantationStage = 'SAIGNEE' | 'JEUNE' | 'DETRUITE';

export const STAGE_LABEL: Readonly<Record<PlantationStage, string>> = {
  SAIGNEE: 'En saignée',
  JEUNE: 'Jeune plantation',
  DETRUITE: 'Détruite',
};

/** Type de pièce d'identité du planteur. */
export type IdCardType = 'CNI' | 'CARTE_CONSULAIRE' | 'PASSEPORT' | 'EXTRAIT_NAISSANCE';

export const ID_CARD_LABEL: Readonly<Record<IdCardType, string>> = {
  CNI: 'Carte nationale d’identité',
  CARTE_CONSULAIRE: 'Carte consulaire',
  PASSEPORT: 'Passeport',
  EXTRAIT_NAISSANCE: 'Extrait de naissance',
};

/**
 * Plantation telle que SysDE l'affiche (voir `plantations.mapper.ts`). Elles sont saisies dans SysDE
 * (menu Plantations) ou importées ; le contact et la pièce du planteur n'y figurent jamais (fiche seulement).
 */
export interface Plantation {
  readonly id: string;
  /** Code donné par l'opérateur, à défaut le nom. */
  readonly code: string;
  readonly name: string;
  readonly nationalNumber?: string;
  readonly planter: {
    readonly name: string;
    readonly nationalNumber: string;
    readonly code?: string;
  };
  readonly village: string;
  readonly operator: string;
  readonly sectorCode: string;
  readonly sectorName: string;
  readonly lot: number;
  /** Nom de la section, vide si la plantation n'est pas affectée ; l'affectation est `sectionId`. */
  readonly section: string;
  readonly sectionId?: string;
  readonly sectionName?: string;
  readonly hectares: number;
  readonly plantedYear: number;
  readonly tappingYear?: number;
  readonly destroyedYear?: number;
  readonly clone: string;
  readonly stage: PlantationStage;
  readonly geolocated: boolean;
  readonly geoCode?: string;
}

/** Plantation telle que la renvoie le back (`GET /plantations`, camelCase) ; les champs `null` sont absents. */
export interface PlantationDto {
  readonly id: string;
  readonly code: string;
  readonly name?: string | null;
  readonly nationalNumber?: string | null;
  readonly planterName: string;
  readonly planterNationalNumber?: string | null;
  readonly planterCode?: string | null;
  readonly village?: string | null;
  /** Acronyme de l'opérateur titulaire du lot dans SysDE. */
  readonly operator: string;
  readonly sectorCode: string;
  readonly sectorName: string;
  readonly lot: number;
  readonly section: string;
  readonly sectionId?: string | null;
  readonly sectionName?: string | null;
  readonly hectares: number;
  readonly plantedYear?: number | null;
  readonly tappingYear?: number | null;
  readonly destroyedYear?: number | null;
  readonly clone?: string | null;
  readonly stage: PlantationStage;
  readonly geolocated: boolean;
  readonly geoCode?: string | null;
}

/** `GET /plantations/{id}` : la plantation à plat, plus la version et, pour qui gère le lot, contact et pièce (masquée). */
export interface PlantationDetailDto extends PlantationDto {
  readonly declaredHectares?: number | null;
  readonly version: number;
  readonly planterContact?: string | null;
  readonly idCardType?: IdCardType | null;
  readonly idCardNumberMasked?: string | null;
}

export interface PlantationDetail {
  readonly plantation: Plantation;
  readonly declaredHectares?: number;
  /** Version lue, renvoyée à la modification pour détecter une modification concurrente. */
  readonly version: number;
  readonly contact?: string;
  readonly idCardType?: IdCardType;
  /** `••••1234` ; le numéro entier n'est jamais renvoyé. */
  readonly idCardNumberMasked?: string;
}

/** Contour GeoJSON (polygone ou multi-polygone, WGS 84). */
export interface GeoGeometry {
  readonly type: 'Polygon' | 'MultiPolygon';
  readonly coordinates: unknown;
}

/**
 * Corps de `POST /plantations` et `PUT /plantations/{id}`. À la modification, tout remplace l'ancien sauf
 * `geometry` (absent : contour gardé) et `idCardNumber` (absent : gardé ; vide : effacé).
 */
export interface PlantationInput {
  readonly name: string;
  readonly nationalNumber?: string;
  readonly code?: string;
  readonly lotId: string;
  readonly planterNationalNumber?: string;
  readonly planterCode?: string;
  readonly planterName?: string;
  readonly planterContact?: string;
  readonly idCardNumber?: string;
  readonly idCardType?: IdCardType;
  readonly geoCode?: string;
  readonly geometry?: GeoGeometry;
  readonly declaredHectares?: number;
  readonly village?: string;
  readonly clone?: string;
  readonly plantedYear?: number;
  readonly tappingYear?: number;
  readonly destroyedYear?: number;
  readonly expectedVersion?: number;
}

export interface ImportRejection {
  /** Rang dans le fichier (en-tête CSV = ligne 1). */
  readonly line: number;
  readonly reason: string;
}

/** Rapport de `POST /plantations/import` ; en simulation, rien n'est enregistré. */
export interface ImportReport {
  readonly simulation: boolean;
  readonly total: number;
  readonly created: number;
  readonly updated: number;
  readonly rejected: number;
  readonly rejections: readonly ImportRejection[];
  readonly warnings: readonly string[];
}
