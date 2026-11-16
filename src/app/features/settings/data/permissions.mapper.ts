import type { IconName } from '@shared/ui/icon/icon.registry';

import type {
  PermissionCatalog,
  PermissionDef,
  PermissionKind,
  PermissionSection,
} from './permissions.catalog';

/** `GET /permissions/catalogue`, tel que le back le renvoie (`endpoints-back.md`, §2). */
export interface PermissionCatalogDto {
  readonly profiles: readonly {
    readonly code: string;
    readonly label: string;
    readonly order: number;
  }[];
  readonly permissions: readonly {
    readonly code: string;
    readonly domain: string;
    readonly label: string;
  }[];
}

/** Domaines du back, dans l'ordre d'affichage. Un domaine inconnu est affiché sous son nom, après les autres. */
const DOMAINS: readonly PermissionSection[] = [
  { id: 'ADMINISTRATION', label: 'Administration', icon: 'settings' },
  { id: 'COMPTE', label: 'Comptes', icon: 'users' },
  { id: 'TERRITOIRE', label: 'Territoire', icon: 'map' },
  { id: 'PLANNING', label: 'Planning', icon: 'calendar' },
  { id: 'ACTIVITE', label: 'Activités', icon: 'clipboard' },
  { id: 'ANALYSE', label: 'Analyse', icon: 'chart' },
  { id: 'TRACABILITE', label: 'Traçabilité', icon: 'history' },
];

/** Consulter et visualiser se « voient » ; tout le reste « fait » quelque chose. */
function kindOf(code: string): PermissionKind {
  return code.startsWith('CONSULTER_') || code.startsWith('VISUALISER_') ? 'voir' : 'faire';
}

/** Droits que l'administrateur ne peut pas se retirer : le back refuse (409) de le lui laisser faire. */
export const LOCKED_FOR_ADMINISTRATOR: ReadonlySet<string> = new Set([
  'GERER_PERMISSIONS',
  'GERER_REFERENTIEL',
]);

export function toPermissionCatalog(dto: PermissionCatalogDto): PermissionCatalog {
  const known = new Map(DOMAINS.map((d) => [d.id, d]));
  const used = new Set(dto.permissions.map((p) => p.domain));
  const extra: PermissionSection[] = [...used]
    .filter((d) => !known.has(d))
    .sort()
    .map((id) => ({ id, label: id, icon: 'layers' as IconName }));
  const sections = [...DOMAINS.filter((d) => used.has(d.id)), ...extra];
  const rank = new Map(sections.map((s, i) => [s.id, i]));
  const permissions: PermissionDef[] = [...dto.permissions]
    .sort(
      (a, b) =>
        (rank.get(a.domain) ?? 99) - (rank.get(b.domain) ?? 99) ||
        a.label.localeCompare(b.label, 'fr'),
    )
    .map((p) => ({ code: p.code, section: p.domain, kind: kindOf(p.code), label: p.label }));
  return {
    profiles: [...dto.profiles]
      .sort((a, b) => a.order - b.order)
      .map((p) => ({ code: p.code, label: p.label })),
    sections,
    permissions,
  };
}
