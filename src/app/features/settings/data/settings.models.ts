/** ORGANISME : APROMAC ou FIRCA (administrateurs). TECHNIQUE : opérateur d'encadrement. */
export type OperatorType = 'ORGANISME' | 'TECHNIQUE';

export interface Operator {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly type: OperatorType;
  readonly email: string;
  readonly phone: string;
  readonly active: boolean;
  /** Change avec le fichier du logo ; absent sans logo. */
  readonly logoVersion?: string;
}
export type OperatorInput = Omit<Operator, 'id' | 'logoVersion'>;

/** Donnée de référence : zone géographique d'encadrement, divisée en lots. */
export interface Sector {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export type SectorInput = Omit<Sector, 'id'>;

/** Donnée de référence : subdivision numérotée d'un secteur. */
export interface Lot {
  readonly id: string;
  readonly sectorId: string;
  readonly number: number;
  readonly description: string;
}
export type LotInput = Omit<Lot, 'id'>;

/**
 * Donnée de référence : subdivision d'un lot, espace de travail d'un moniteur (un seul moniteur par section et une seule
 * section par moniteur, règle du profil MO). Elle porte la liste de ses villages.
 */
export interface Section {
  readonly id: string;
  readonly lotId: string;
  /** Nom donné par le chef secteur, unique au sein du lot (ex. « A », « Section Nord »). */
  readonly name: string;
  readonly description: string;
  /** Compte du moniteur responsable ; `null` tant qu'aucun n'est désigné. */
  readonly monitorId: string | null;
  /** Villages de la section : un groupe de vulgarisation choisit le sien parmi eux. */
  readonly villages: readonly string[];
}
/** `monitorId` absent : le moniteur reste inchangé ; `villages` absent : liste inchangée (remplacée sinon, en bloc). */
export type SectionInput = Omit<Section, 'id' | 'monitorId' | 'villages'> & {
  readonly monitorId?: string;
  readonly villages?: readonly string[];
};

/**
 * Groupe de vulgarisation : toujours dans une section précise d'un lot ; son moniteur est celui de sa section. Le village
 * (parmi ceux de la section) et le délégué du groupe sont facultatifs.
 */
export interface Group {
  readonly id: string;
  readonly lotId: string;
  readonly sectionId: string;
  /** Nom du groupe, unique au sein de la section. */
  readonly name: string;
  readonly village: string;
  /** Délégué du groupe (un planteur), en texte libre. */
  readonly delegate: string;
  /** Moniteur (compte de poste MO) qui gère le groupe : celui de la section, imposé par le serveur. */
  readonly monitorId: string;
}
export type GroupInput = Omit<Group, 'id' | 'monitorId'> & { readonly monitorId?: string };

export const CONTRACT_YEARS = 3;

/** Contrat triennal d'un opérateur technique. Dates ISO (aaaa-mm-jj), bornes incluses. */
export interface Contract {
  readonly id: string;
  readonly reference: string;
  readonly operatorId: string;
  readonly startDate: string;
  readonly endDate: string;
}
export type ContractInput = Omit<Contract, 'id'>;

/**
 * Attribution : ensemble des lots d'un secteur confiés à un opérateur, pour la période
 * de son contrat. Il n'en existe qu'une par couple contrat / secteur.
 */
export interface Attribution {
  readonly id: string;
  readonly contractId: string;
  readonly sectorId: string;
  readonly lots: readonly number[];
}
export type AttributionInput = Omit<Attribution, 'id'>;

/** Exercice annuel d'un contrat, rattaché à une attribution (un lot d'un secteur). */
export interface Exercise {
  readonly id: string;
  readonly attributionId: string;
  readonly contractId: string;
  readonly sectorId: string;
  readonly year: number;
  readonly closingDate: string;
}
export type ExerciseInput = Omit<Exercise, 'id'>;

export type Poste = 'AD' | 'CD' | 'CS' | 'CF' | 'CO' | 'FS' | 'MO' | 'ES' | 'SE' | 'SU';

export interface User {
  readonly id: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly email: string;
  readonly phone: string;
  readonly operatorId: string;
  readonly poste: Poste;
  /** Secteur d'affectation (chefs secteur et collaborateurs) ; absent pour les autres postes. */
  readonly sectorId?: string;
  /** Matricule du collaborateur (ex. SAPH-CS-00001). */
  readonly matricule?: string;
  /** Lot d'affectation, dans le secteur du collaborateur. */
  readonly lot?: number;
  /** Section(s) d'affectation, en texte libre (ex. « A » ou « A, B »). */
  readonly section?: string;
  readonly active: boolean;
}
export type UserInput = Omit<User, 'id'>;

/** Critères d'une page de comptes ; le serveur filtre et pagine. */
export interface UserQuery {
  /** Nom, prénoms ou matricule (sans casse ni accents). */
  readonly q?: string;
  /** Un ou plusieurs postes. */
  readonly postes?: readonly Poste[];
  readonly active?: boolean;
  readonly operatorId?: string;
  /** Filtres de colonne : matricule, et nom ou prénoms (contient, sans casse ni accents). */
  readonly matricule?: string;
  readonly name?: string;
  /** Adresse e-mail (contient, sans casse ni accents). */
  readonly email?: string;
  /** Territoire d'affectation : secteur, numéro de lot, nom de section (contient, sans casse ni accents). */
  readonly sectorId?: string;
  readonly lot?: number;
  readonly section?: string;
  /** Page, en base 0. */
  readonly page: number;
  readonly size: number;
}

/** Une page de comptes et le nombre total qui répondent aux critères. */
export interface UserPage {
  readonly items: readonly User[];
  readonly total: number;
}

/** Postes qui ont un planning d'activités. */
export type PlanningPoste = Extract<Poste, 'CS' | 'CF' | 'CO' | 'FS' | 'MO' | 'ES'>;

/** Catégories d'activité d'un planning. */
export type ActivityCategory = 'FORMATION' | 'VISITE' | 'RENCONTRE';

/** Période sur laquelle la fréquence s'apprécie. */
export type FrequencyPeriod = 'YEAR' | 'SEMESTER' | 'QUARTER' | 'MONTH';
/** Ce que la fréquence répète : une séance par plantation, par saigneur, etc. */
export type FrequencyUnit = 'LOT' | 'PLANTATION' | 'SAIGNEUR' | 'MONITEUR' | 'GROUPE';

/** « 3 par an et par plantation » : `count` séances par `period`, pour chaque `unit` (si défini). */
export interface ActivityFrequency {
  readonly count: number;
  readonly period: FrequencyPeriod;
  readonly unit: FrequencyUnit | null;
}

/**
 * Activité qu'un poste peut inscrire à son planning. Une activité désactivée n'est plus
 * proposée, mais reste lisible dans les plannings où elle figure déjà.
 */
export interface Activity {
  readonly id: string;
  readonly poste: PlanningPoste;
  readonly category: ActivityCategory;
  readonly label: string;
  readonly active: boolean;
  /** Fréquence demandée ; `null` : aucune fréquence n'est définie. */
  readonly frequency: ActivityFrequency | null;
  /** Durée d'une séance, en jours (1 au minimum). */
  readonly durationDays: number;
}
export type ActivityInput = Omit<Activity, 'id'>;
