import {
  activityRowId,
  toActivityRows,
  toOperator,
  toUsers,
  type AccountDto,
  type ActivityDto,
} from './settings.mapper';

describe('toOperator', () => {
  it('remplace un e-mail et un téléphone absents par une chaîne vide', () => {
    const op = toOperator({
      id: '1',
      acronym: 'SAPH',
      name: 'SAPH',
      type: 'TECHNIQUE',
      active: true,
    });
    expect(op.email).toBe('');
    expect(op.phone).toBe('');
  });
});

describe('toUsers', () => {
  const base: AccountDto = {
    id: 'c1',
    matricule: 'SAPH-MO-00007',
    profile: 'MO',
    operatorId: 'o1',
    lastName: 'Koné',
    firstName: 'Awa',
    status: 'ACTIF',
    sectorId: 's1',
    lotNumber: 4,
    sections: 'A, B',
  };

  it('traduit un compte en utilisateur : poste, matricule, territoire, actif', () => {
    expect(toUsers([base])).toEqual([
      {
        id: 'c1',
        lastName: 'Koné',
        firstName: 'Awa',
        email: '',
        phone: '',
        operatorId: 'o1',
        poste: 'MO',
        matricule: 'SAPH-MO-00007',
        active: true,
        sectorId: 's1',
        lot: 4,
        section: 'A, B',
      },
    ]);
  });

  it('garde les administrateurs (poste AD) et marque inactif un compte désactivé', () => {
    const users = toUsers([
      { ...base, id: 'ad', profile: 'AD' },
      { ...base, id: 'off', status: 'DESACTIVE', sectorId: null, lotNumber: null, sections: null },
    ]);
    expect(users.map((u) => [u.id, u.poste])).toEqual([
      ['ad', 'AD'],
      ['off', 'MO'],
    ]);
    expect(users[1]?.active).toBe(false);
    expect('sectorId' in (users[1] ?? {})).toBe(false);
  });
});

describe('toActivityRows', () => {
  const activity: ActivityDto = {
    id: 'a1',
    label: 'Visite de plantation',
    category: 'VISITE',
    durationDays: 1,
    active: true,
    profiles: [
      {
        profile: 'MO',
        frequencies: [{ count: 4, period: 'ANNEE', per: 'PLANTATION' }],
      },
      { profile: 'CO', frequencies: [] },
      { profile: 'SE', frequencies: [{ count: 1, period: 'ANNEE' }] },
    ],
  };

  it('aplatit une activité partagée en une ligne par poste de planning', () => {
    const rows = toActivityRows([activity]);
    expect(rows.map((r) => r.id)).toEqual([activityRowId('a1', 'MO'), activityRowId('a1', 'CO')]);
    expect(rows[0]).toMatchObject({
      poste: 'MO',
      label: 'Visite de plantation',
      frequency: { count: 4, period: 'YEAR', unit: 'PLANTATION' },
    });
    expect(rows[1]?.frequency).toBeNull();
  });

  it('ignore les périodes que le front ne sait pas exprimer (trimestre, semaine)', () => {
    const rows = toActivityRows([
      {
        ...activity,
        profiles: [{ profile: 'MO', frequencies: [{ count: 1, period: 'TRIMESTRE' }] }],
      },
    ]);
    expect(rows[0]?.frequency).toBeNull();
  });
});
