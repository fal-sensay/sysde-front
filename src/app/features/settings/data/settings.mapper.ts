import type {
  Activity,
  ActivityCategory,
  ActivityFrequency,
  FrequencyPeriod,
  FrequencyUnit,
  Operator,
  PlanningPoste,
  Poste,
  User,
} from './settings.models';

/** Postes qui ont un planning (et donc des activités). */
const PLANNING_POSTES: readonly string[] = ['CS', 'CF', 'CO', 'FS', 'MO', 'ES'];

// ------------------------------------------------------------------ opérateurs

/** `GET /operateurs` : l'e-mail et le téléphone sont absents quand ils ne sont pas renseignés. */
export interface OperatorDto {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly type: 'ORGANISME' | 'TECHNIQUE';
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly active: boolean;
  readonly logoVersion?: string | null;
}

export function toOperator(dto: OperatorDto): Operator {
  return {
    id: dto.id,
    acronym: dto.acronym,
    name: dto.name,
    type: dto.type,
    email: dto.email ?? '',
    phone: dto.phone ?? '',
    active: dto.active,
    ...(dto.logoVersion ? { logoVersion: dto.logoVersion } : {}),
  };
}

// ------------------------------------------------------------------ comptes → « utilisateurs »

/** Un compte du back (`GET /comptes`). Le territoire est celui de l'affectation en cours. */
export interface AccountDto {
  readonly id: string;
  readonly matricule: string;
  readonly profile: string;
  readonly operatorId: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly number?: string | null;
  readonly status: string;
  readonly sectorId?: string | null;
  readonly lotNumber?: number | null;
  readonly sections?: string | null;
}

/** Page du back : `{ content, page, size, totalElements, totalPages }`. */
export interface PageDto<T> {
  readonly content: readonly T[];
  readonly page: number;
  readonly totalPages: number;
  readonly totalElements?: number;
}

/**
 * Le front manipule des « utilisateurs » avec un poste ; le back distingue utilisateur, compte et profil. Un compte devient un
 * utilisateur (identifiant = celui du compte, poste = profil, `AD` pour un administrateur).
 */
export function toUsers(accounts: readonly AccountDto[]): readonly User[] {
  return accounts.map((a) => ({
    id: a.id,
    lastName: a.lastName,
    firstName: a.firstName,
    email: a.email ?? '',
    phone: a.phone ?? '',
    operatorId: a.operatorId,
    poste: a.profile as Poste,
    matricule: a.matricule,
    active: a.status === 'ACTIF',
    ...(a.sectorId ? { sectorId: a.sectorId } : {}),
    ...(typeof a.lotNumber === 'number' ? { lot: a.lotNumber } : {}),
    ...(a.sections ? { section: a.sections } : {}),
  }));
}

// ------------------------------------------------------------------ activités

/** Fréquence du back : une par tranche de superficie. */
export interface FrequencyDto {
  readonly count?: number | null;
  readonly period?: string | null;
  readonly per?: string | null;
}

/** Activité du back : une seule, **partagée entre profils** (chacun avec ses fréquences). */
export interface ActivityDto {
  readonly id: string;
  readonly label: string;
  readonly category: ActivityCategory;
  readonly durationDays: number;
  readonly active: boolean;
  readonly profiles: readonly {
    readonly profile: string;
    readonly frequencies: readonly FrequencyDto[];
  }[];
}

const PERIOD: Readonly<Record<string, FrequencyPeriod>> = {
  ANNEE: 'YEAR',
  SEMESTRE: 'SEMESTER',
  MOIS: 'MONTH',
};
const UNIT: Readonly<Record<string, FrequencyUnit>> = {
  PLANTATION: 'PLANTATION',
  SAIGNEUR: 'SAIGNEUR',
  MONITEUR: 'MONITEUR',
  GROUPE: 'GROUPE',
};

/** Première fréquence exprimable dans le modèle du front (an, semestre ou mois) ; sinon aucune. */
function toFrequency(frequencies: readonly FrequencyDto[]): ActivityFrequency | null {
  for (const f of frequencies) {
    const period = f.period ? PERIOD[f.period] : undefined;
    if (typeof f.count === 'number' && period) {
      return { count: f.count, period, unit: f.per ? (UNIT[f.per] ?? null) : null };
    }
  }
  return null;
}

/** Identifiant d'une ligne du front : activité du back + profil (« id:MO »). */
export function activityRowId(activityId: string, profile: string): string {
  return `${activityId}:${profile}`;
}

/**
 * Le front a une ligne par poste ; le back, une activité partagée. On aplatit : une ligne par (activité, profil de planning).
 * **Lecture seule** : une ligne ne représente qu'une part de l'activité (libellé, durée et catégorie sont communs à tous les profils).
 */
export function toActivityRows(activities: readonly ActivityDto[]): readonly Activity[] {
  return activities.flatMap((a) =>
    a.profiles
      .filter((p) => PLANNING_POSTES.includes(p.profile))
      .map((p) => ({
        id: activityRowId(a.id, p.profile),
        poste: p.profile as PlanningPoste,
        category: a.category,
        label: a.label,
        active: a.active,
        frequency: toFrequency(p.frequencies),
        durationDays: a.durationDays,
      })),
  );
}
