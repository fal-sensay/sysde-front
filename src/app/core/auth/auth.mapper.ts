import type { Session } from './auth.models';

/**
 * Réponse de `POST /auth/login` (et de `POST /auth/refresh`), telle que le back la renvoie. Les noms sont ceux du back
 * (`endpoints-back.md`, §1) ; seul ce fichier les connaît.
 */
export interface LoginResponseDto {
  readonly token: string;
  readonly expiresAt?: string;
  readonly mustChangePassword?: boolean;
  readonly refreshToken?: string;
  readonly user: {
    readonly accountId: string;
    readonly matricule: string;
    readonly firstNames: string;
    readonly lastName: string;
    readonly email?: string | null;
    /** Code du profil : AD, SU, CD, CS, CF, CO, FS, MO, ES, SE. */
    readonly profile: string;
    readonly profileLabel: string;
    readonly administrator: boolean;
    readonly operator: { readonly id: string; readonly acronym: string; readonly name: string };
    readonly sector?: { readonly code: string; readonly name: string } | null;
    readonly lot?: { readonly number: number } | null;
    readonly section?: { readonly name: string } | null;
    readonly permissions?: readonly string[];
  };
}

/** Convertit la réponse du back en `Session` : le poste est le profil, absent pour l'administrateur. */
export function toSession(dto: LoginResponseDto): Session {
  const { user } = dto;
  return {
    token: dto.token,
    ...(dto.refreshToken ? { refreshToken: dto.refreshToken } : {}),
    ...(dto.mustChangePassword ? { mustChangePassword: true } : {}),
    user: {
      firstName: user.firstNames,
      lastName: user.lastName,
      email: user.email ?? '',
      role: user.profileLabel,
      administrator: user.administrator,
      ...(user.administrator ? {} : { poste: user.profile }),
      operator: { acronym: user.operator.acronym, name: user.operator.name },
      ...(user.sector ? { sector: { code: user.sector.code, name: user.sector.name } } : {}),
      ...(user.lot ? { lot: { number: user.lot.number } } : {}),
      ...(user.section?.name ? { section: { name: user.section.name } } : {}),
    },
  };
}
