import { toPermissionCatalog, type PermissionCatalogDto } from './permissions.mapper';

const DTO: PermissionCatalogDto = {
  profiles: [
    { code: 'CS', label: 'Chef secteur', order: 4 },
    { code: 'AD', label: 'Administrateur', order: 1 },
  ],
  permissions: [
    { code: 'VISUALISER_CARTE', domain: 'ANALYSE', label: 'Visualiser la carte' },
    { code: 'GERER_REFERENTIEL', domain: 'ADMINISTRATION', label: 'Gérer le référentiel' },
    { code: 'CONSULTER_DASHBOARD', domain: 'ANALYSE', label: 'Consulter le tableau de bord' },
    { code: 'NOUVEAU_DROIT', domain: 'AUTRE', label: 'Un droit futur' },
  ],
};

describe('toPermissionCatalog', () => {
  const catalog = toPermissionCatalog(DTO);

  it("range les profils dans l'ordre du back", () => {
    expect(catalog.profiles.map((p) => p.code)).toEqual(['AD', 'CS']);
    expect(catalog.profiles[0]?.label).toBe('Administrateur');
  });

  it('groupe les droits par domaine, dans un ordre stable, et garde un domaine inconnu à la fin', () => {
    expect(catalog.sections.map((s) => s.id)).toEqual(['ADMINISTRATION', 'ANALYSE', 'AUTRE']);
    expect(catalog.permissions.map((p) => p.code)).toEqual([
      'GERER_REFERENTIEL',
      'CONSULTER_DASHBOARD',
      'VISUALISER_CARTE',
      'NOUVEAU_DROIT',
    ]);
  });

  it('distingue ce qui se voit de ce qui se fait', () => {
    const kinds = Object.fromEntries(catalog.permissions.map((p) => [p.code, p.kind]));
    expect(kinds).toMatchObject({
      CONSULTER_DASHBOARD: 'voir',
      VISUALISER_CARTE: 'voir',
      GERER_REFERENTIEL: 'faire',
    });
  });
});
