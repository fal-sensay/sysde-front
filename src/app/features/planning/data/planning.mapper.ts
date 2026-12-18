import type { Poste } from '../../settings/data/settings.models';
import type { FrequencyCheck } from './planning.rules';
import type {
  ActivityStatus,
  AnnualPlan,
  Invitee,
  PlanLine,
  PlanRejection,
} from './planning.models';

/** Formats du back (`PlanningDtos`). Les champs `null` sont absents du JSON. */
export interface PersonRefDto {
  readonly id: string;
  readonly profile: string;
  readonly matricule?: string;
  readonly lastName?: string;
  readonly firstName?: string;
}

export interface PlanLineDto {
  readonly id: string;
  readonly date: string;
  readonly endDate?: string;
  readonly activityId: string;
  readonly lotId?: string;
  readonly lotNumber?: number;
  readonly sectionId?: string;
  readonly sectionName?: string;
  /** Identifiant (uuid) de la plantation visitée et son nom. */
  readonly plantationRef?: string;
  readonly plantationName?: string;
  /** Groupe de vulgarisation animé (identifiant). */
  readonly groupId?: string;
  readonly invitees?: readonly InviteeDto[];
}

/** Invité d'une ligne (`PlanningDtos.Invitee`) ; les champs vides sont absents. */
export interface InviteeDto {
  readonly id: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly phone?: string;
  readonly village?: string;
}

export interface PlanLineInputDto {
  readonly date: string;
  readonly endDate: string;
  readonly activityId: string;
  readonly lotId?: string;
  readonly sectionId?: string;
  readonly plantationRef?: string;
  readonly groupId?: string;
  /** Identifiants des participants invités (de l'opérateur du titulaire). */
  readonly inviteeIds?: readonly string[];
}

export interface RejectionDto {
  readonly reason: string;
  readonly date: string;
}

export interface SubmissionDto {
  readonly activityId: string;
  readonly status: ActivityStatus;
  readonly rejection?: RejectionDto;
}

export interface AnnualPlanDto {
  readonly id?: string;
  readonly account: PersonRefDto;
  readonly year: number;
  readonly status: AnnualPlan['status'];
  readonly lines: readonly PlanLineDto[];
  readonly rejection?: RejectionDto;
  readonly submissions?: readonly SubmissionDto[];
  readonly editedBy?: 'SELF' | 'SECRETARY';
  readonly editedAt?: string;
}

/**
 * Le front a une activité par poste (« id:PROFIL », voir `activityRowId`), le back une activité partagée entre profils :
 * on ajoute le profil du titulaire en lecture et on le retire en écriture.
 */
export function frontActivityId(activityId: string, profile: string): string {
  return `${activityId}:${profile}`;
}

export function backActivityId(activityId: string): string {
  const cut = activityId.indexOf(':');
  return cut < 0 ? activityId : activityId.slice(0, cut);
}

/** « Lot 3 » ou « Lot 3 · Section B » : le lieu en texte du front. */
export function placeLabel(lotNumber: number | undefined, sectionName: string | undefined): string {
  const lot = lotNumber === undefined ? '' : `Lot ${lotNumber}`;
  return [lot, sectionName ?? ''].filter((part) => part !== '').join(' · ');
}

export function toInvitee(dto: InviteeDto): Invitee {
  return {
    id: dto.id,
    lastName: dto.lastName,
    firstName: dto.firstName,
    ...(dto.phone ? { phone: dto.phone } : {}),
    ...(dto.village ? { village: dto.village } : {}),
  };
}

function toRejection(dto: RejectionDto | undefined): PlanRejection | undefined {
  return dto ? { reason: dto.reason, date: dto.date } : undefined;
}

export function toPlan(dto: AnnualPlanDto): AnnualPlan {
  const profile = dto.account.profile;
  const lines: PlanLine[] = dto.lines.map((l) => ({
    id: l.id,
    date: l.date,
    endDate: l.endDate ?? l.date,
    activityId: frontActivityId(l.activityId, profile),
    place: placeLabel(l.lotNumber, l.sectionName),
    ...(l.lotId ? { lotId: l.lotId } : {}),
    ...(l.sectionId ? { sectionId: l.sectionId } : {}),
    ...(l.plantationRef
      ? { plantationId: l.plantationRef, plantation: l.plantationName ?? l.plantationRef }
      : {}),
    ...(l.groupId ? { groupId: l.groupId } : {}),
    ...(l.invitees && l.invitees.length > 0 ? { invitees: l.invitees.map(toInvitee) } : {}),
  }));
  const rejection = toRejection(dto.rejection);
  return {
    // Un collaborateur sans planning enregistré n'a pas encore d'identifiant : il est créé à la première saisie.
    id: dto.id ?? '',
    userId: dto.account.id,
    ...(dto.account.lastName !== undefined && dto.account.firstName !== undefined
      ? {
          owner: {
            lastName: dto.account.lastName,
            firstName: dto.account.firstName,
            poste: profile as Poste,
            ...(dto.account.matricule ? { matricule: dto.account.matricule } : {}),
          },
        }
      : {}),
    year: dto.year,
    status: dto.status,
    lines,
    ...(rejection ? { rejection } : {}),
    ...(dto.submissions && dto.submissions.length > 0
      ? {
          submissions: dto.submissions.map((s) => ({
            activityId: frontActivityId(s.activityId, profile),
            status: s.status,
            ...(s.rejection ? { rejection: toRejection(s.rejection)! } : {}),
          })),
        }
      : {}),
    ...(dto.editedBy ? { editedBy: dto.editedBy } : {}),
    ...(dto.editedAt ? { editedAt: dto.editedAt } : {}),
  };
}

export function toPlans(dtos: readonly AnnualPlanDto[]): readonly AnnualPlan[] {
  return dtos.map(toPlan);
}

/** Résultat du contrôle des fréquences d'une activité, tel que le back le renvoie. */
export interface FrequencyCheckDto {
  readonly activityId: string;
  readonly label: string;
  readonly ok: boolean;
  readonly expected?: number;
  readonly actual: number;
  readonly issues: readonly string[];
  readonly warnings?: readonly string[];
}

/** Contrôles du back → un résultat par activité du front (identifiant « activité:PROFIL »). */
export function toChecks(
  dtos: readonly FrequencyCheckDto[],
  profile: string,
): ReadonlyMap<string, FrequencyCheck> {
  return new Map(
    dtos.map((d) => [
      frontActivityId(d.activityId, profile),
      {
        ok: d.ok,
        expected: d.expected ?? null,
        actual: d.actual,
        issues: d.issues,
        warnings: d.warnings ?? [],
      },
    ]),
  );
}
