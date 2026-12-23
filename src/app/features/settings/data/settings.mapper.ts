import type {
  Activity,
  ActivityCategory,
  ActivityInput,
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
  /** Tranche de superficie (ha) à laquelle la fréquence s'applique ; absente : toutes les plantations. */
  readonly minAreaHa?: number | null;
  readonly maxAreaHa?: number | null;
  readonly rule?: string | null;
}

/** Activité du back : une seule, **partagée entre profils** (chacun avec ses fréquences). */
export interface ActivityDto {
  readonly id: string;
  /** Immuable après la création ; les champs ci-dessous, absents du modèle du front, sont renvoyés tels quels à la modification. */
  readonly code?: string;
  readonly label: string;
  readonly category: ActivityCategory;
  readonly durationDays: number;
  readonly planned?: boolean;
  readonly withAttendance?: boolean;
  readonly withEvaluation?: boolean;
  readonly withReport?: boolean;
  readonly minParticipants?: number | null;
  readonly maxParticipants?: number | null;
  readonly monthFrom?: number | null;
  readonly monthTo?: number | null;
  readonly order?: number | null;
  readonly active: boolean;
  readonly profiles: readonly {
    readonly profile: string;
    readonly frequencies: readonly FrequencyDto[];
  }[];
}

const PERIOD: Readonly<Record<string, FrequencyPeriod>> = {
  ANNEE: 'YEAR',
  SEMESTRE: 'SEMESTER',
  TRIMESTRE: 'QUARTER',
  MOIS: 'MONTH',
};
const UNIT: Readonly<Record<string, FrequencyUnit>> = {
  LOT: 'LOT',
  PLANTATION: 'PLANTATION',
  SAIGNEUR: 'SAIGNEUR',
  MONITEUR: 'MONITEUR',
  GROUPE: 'GROUPE',
};

/** Première fréquence exprimable dans le modèle du front (an, semestre, trimestre ou mois) ; sinon aucune. */
function toFrequency(frequencies: readonly FrequencyDto[]): ActivityFrequency | null {
  for (const f of frequencies) {
    const period = f.period ? PERIOD[f.period] : undefined;
    if (typeof f.count === 'number' && period) {
      return { count: f.count, period, unit: f.per ? (UNIT[f.per] ?? null) : null };
    }
  }
  return null;
}

// ------------------------------------------------------------------ activités : écriture

/** Fréquence envoyée au back (`PUT /activites/{id}`). */
export interface FrequencyRequest {
  readonly count: number | null;
  readonly period: string | null;
  readonly per: string | null;
  readonly minAreaHa: number | null;
  readonly maxAreaHa: number | null;
  readonly rule: string | null;
}

/** Corps de `POST /activites` et `PUT /activites/{id}` : l'activité entière, avec tous ses profils. */
export interface ActivityRequest {
  readonly code?: string;
  readonly label: string;
  readonly category: ActivityCategory;
  readonly durationDays: number;
  readonly planned: boolean;
  readonly withAttendance: boolean;
  readonly withEvaluation: boolean;
  readonly withReport: boolean;
  readonly minParticipants: number | null;
  readonly maxParticipants: number | null;
  readonly monthFrom: number | null;
  readonly monthTo: number | null;
  readonly order: number | null;
  readonly active: boolean;
  readonly profiles: readonly {
    readonly profile: string;
    readonly frequencies: readonly FrequencyRequest[];
  }[];
}

const PERIOD_OUT: Readonly<Record<FrequencyPeriod, string>> = {
  YEAR: 'ANNEE',
  SEMESTER: 'SEMESTRE',
  QUARTER: 'TRIMESTRE',
  MONTH: 'MOIS',
};

function expressible(f: FrequencyDto): boolean {
  return typeof f.count === 'number' && !!f.period && f.period in PERIOD;
}

function asRequest(f: FrequencyDto): FrequencyRequest {
  return {
    count: f.count ?? null,
    period: f.period ?? null,
    per: f.per ?? null,
    minAreaHa: f.minAreaHa ?? null,
    maxAreaHa: f.maxAreaHa ?? null,
    rule: f.rule ?? null,
  };
}

/**
 * Fréquences d'un poste après modification : la première fréquence que le front sait exprimer est remplacée (sa tranche de
 * superficie et sa règle sont gardées) ou retirée ; les autres tranches restent intactes.
 */
function replaceFrequency(
  existing: readonly FrequencyDto[],
  frequency: ActivityFrequency | null,
): readonly FrequencyRequest[] {
  const list = existing.map(asRequest);
  const index = existing.findIndex(expressible);
  if (frequency === null) {
    return index < 0 ? list : list.filter((_, i) => i !== index);
  }
  const base = list[index >= 0 ? index : 0];
  const next: FrequencyRequest = {
    ...(base ?? asRequest({})),
    count: frequency.count,
    period: PERIOD_OUT[frequency.period],
    per: frequency.unit,
  };
  if (!base) {
    return [next];
  }
  return list.map((f) => (f === base ? next : f));
}

function profilesOf(
  dto: ActivityDto,
  poste: string,
  frequency: ActivityFrequency | null | undefined,
) {
  const profiles = dto.profiles.map((p) => ({
    profile: p.profile,
    frequencies:
      p.profile === poste && frequency !== undefined
        ? replaceFrequency(p.frequencies, frequency)
        : p.frequencies.map(asRequest),
  }));
  return profiles.some((p) => p.profile === poste) || frequency === undefined
    ? profiles
    : [...profiles, { profile: poste, frequencies: replaceFrequency([], frequency) }];
}

function carryOver(dto: ActivityDto) {
  return {
    code: dto.code,
    category: dto.category,
    planned: dto.planned ?? true,
    withAttendance: dto.withAttendance ?? true,
    withEvaluation: dto.withEvaluation ?? false,
    withReport: dto.withReport ?? true,
    minParticipants: dto.minParticipants ?? null,
    maxParticipants: dto.maxParticipants ?? null,
    monthFrom: dto.monthFrom ?? null,
    monthTo: dto.monthTo ?? null,
    order: dto.order ?? null,
  };
}

/**
 * Modification d'une ligne (activité, poste) : libellé, durée et activation s'appliquent à l'activité entière, donc à tous ses
 * postes ; seule la fréquence est propre au poste. Tout le reste est renvoyé tel quel.
 */
export function toUpdateRequest(
  dto: ActivityDto,
  poste: string,
  input: ActivityInput,
): ActivityRequest {
  return {
    ...carryOver(dto),
    category: input.category,
    label: input.label.trim(),
    durationDays: input.durationDays,
    active: input.active,
    profiles: profilesOf(dto, poste, input.frequency),
  };
}

/** Ajoute un poste à une activité qui existe déjà : sa durée et son activation ne changent pas. */
export function toAttachRequest(
  dto: ActivityDto,
  poste: string,
  frequency: ActivityFrequency | null,
): ActivityRequest {
  return {
    ...carryOver(dto),
    label: dto.label,
    durationDays: dto.durationDays,
    active: dto.active,
    profiles: profilesOf(dto, poste, frequency),
  };
}

/** Nouvelle activité : présence et rapport attendus ; évaluation pour les formations et les visites. */
export function toCreateRequest(input: ActivityInput, code: string): ActivityRequest {
  return {
    code,
    label: input.label.trim(),
    category: input.category,
    durationDays: input.durationDays,
    planned: true,
    withAttendance: true,
    withEvaluation: input.category !== 'RENCONTRE',
    withReport: true,
    minParticipants: null,
    maxParticipants: null,
    monthFrom: null,
    monthTo: null,
    order: null,
    active: input.active,
    profiles: [
      {
        profile: input.poste,
        frequencies: input.frequency ? replaceFrequency([], input.frequency) : [],
      },
    ],
  };
}

/** Code technique d'une activité (majuscules et tirets bas, 40 caractères) déduit de son libellé, sans doublon. */
export function deriveActivityCode(label: string, taken: ReadonlySet<string>): string {
  const base =
    label
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toUpperCase()
      .replace(/[^A-Z]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || 'ACTIVITE';
  let code = base;
  // Le code n'accepte pas de chiffres : on suffixe par des lettres (_B, _C…).
  for (let i = 0; taken.has(code); i++) {
    code = `${base}_${String.fromCharCode(66 + (i % 25))}${i >= 25 ? 'X'.repeat(Math.floor(i / 25)) : ''}`;
  }
  return code;
}

/** Libellé comparé sans accent ni casse (deux activités de même nom, même catégorie : la même). */
export function sameActivityLabel(a: string, b: string): boolean {
  const n = (s: string) =>
    s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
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
