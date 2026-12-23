import {
  activityRowId,
  deriveActivityCode,
  toActivityRows,
  toAttachRequest,
  toCreateRequest,
  toOperator,
  toUpdateRequest,
  toUsers,
  type AccountDto,
  type ActivityDto,
} from './settings.mapper';
import type { ActivityInput } from './settings.models';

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

  it('garde l’unité « par lot » (formation initiale : 2 par an et par lot)', () => {
    const rows = toActivityRows([
      {
        ...activity,
        profiles: [{ profile: 'CF', frequencies: [{ count: 2, period: 'ANNEE', per: 'LOT' }] }],
      },
    ]);
    expect(rows[0]?.frequency).toEqual({ count: 2, period: 'YEAR', unit: 'LOT' });
  });

  it('lit la fréquence par trimestre', () => {
    const rows = toActivityRows([
      {
        ...activity,
        profiles: [{ profile: 'MO', frequencies: [{ count: 1, period: 'TRIMESTRE' }] }],
      },
    ]);
    expect(rows[0]?.frequency).toEqual({ count: 1, period: 'QUARTER', unit: null });
  });

  it('ignore les périodes que le front ne sait pas exprimer (semaine)', () => {
    const rows = toActivityRows([
      {
        ...activity,
        profiles: [{ profile: 'MO', frequencies: [{ count: 1, period: 'SEMAINE' }] }],
      },
    ]);
    expect(rows[0]?.frequency).toBeNull();
  });
});

describe('écriture des activités', () => {
  const dto: ActivityDto = {
    id: 'a1',
    code: 'VISITE_PLANTATION',
    label: 'Visite de plantation',
    category: 'VISITE',
    durationDays: 1,
    planned: true,
    withAttendance: true,
    withEvaluation: false,
    withReport: true,
    minParticipants: null,
    maxParticipants: null,
    monthFrom: null,
    monthTo: null,
    order: 5,
    active: true,
    profiles: [
      { profile: 'CS', frequencies: [{ count: 3, period: 'ANNEE', per: 'PLANTATION', rule: 'x' }] },
      {
        profile: 'MO',
        frequencies: [
          {
            count: 4,
            period: 'ANNEE',
            per: 'PLANTATION',
            minAreaHa: 0,
            maxAreaHa: 10,
            rule: 'petites',
          },
          { count: 2, period: 'TRIMESTRE', minAreaHa: 10, maxAreaHa: null, rule: 'grandes' },
        ],
      },
    ],
  };
  const input = (over: Partial<ActivityInput> = {}): ActivityInput => ({
    poste: 'MO',
    category: 'VISITE',
    label: ' Visite de plantation ',
    active: true,
    frequency: { count: 6, period: 'MONTH', unit: null },
    durationDays: 1,
    ...over,
  });

  it('remplace la fréquence du poste et recopie le reste (autres postes, tranche, règle, indicateurs)', () => {
    const r = toUpdateRequest(dto, 'MO', input());
    expect(r.code).toBe('VISITE_PLANTATION');
    expect(r.label).toBe('Visite de plantation');
    expect(r.order).toBe(5);
    const cs = r.profiles.find((p) => p.profile === 'CS');
    expect(cs?.frequencies).toEqual([
      { count: 3, period: 'ANNEE', per: 'PLANTATION', minAreaHa: null, maxAreaHa: null, rule: 'x' },
    ]);
    const mo = r.profiles.find((p) => p.profile === 'MO');
    // la première tranche est modifiée en gardant sa superficie et sa règle ; la seconde (trimestre) est intacte
    expect(mo?.frequencies[0]).toEqual({
      count: 6,
      period: 'MOIS',
      per: null,
      minAreaHa: 0,
      maxAreaHa: 10,
      rule: 'petites',
    });
    expect(mo?.frequencies[1]).toMatchObject({ count: 2, period: 'TRIMESTRE', minAreaHa: 10 });
  });

  it('retire seulement la fréquence expressible quand on la vide', () => {
    const r = toUpdateRequest(dto, 'MO', input({ frequency: null }));
    expect(r.profiles.find((p) => p.profile === 'MO')?.frequencies).toHaveLength(1);
    expect(r.profiles.find((p) => p.profile === 'CS')?.frequencies).toHaveLength(1);
  });

  it('applique libellé, durée et activation à l’activité entière', () => {
    const r = toUpdateRequest(
      dto,
      'CS',
      input({ label: 'Visite', durationDays: 2, active: false }),
    );
    expect(r).toMatchObject({ label: 'Visite', durationDays: 2, active: false });
  });

  it('ajoute un poste à une activité existante sans toucher à sa durée ni à son état', () => {
    const r = toAttachRequest(dto, 'ES', { count: 2, period: 'YEAR', unit: 'PLANTATION' });
    expect(r.profiles.map((p) => p.profile)).toEqual(['CS', 'MO', 'ES']);
    expect(r.profiles[2]?.frequencies[0]).toMatchObject({
      count: 2,
      period: 'ANNEE',
      per: 'PLANTATION',
    });
    expect(r).toMatchObject({ durationDays: 1, active: true, label: 'Visite de plantation' });
  });

  it('crée une activité avec ses valeurs par défaut', () => {
    const r = toCreateRequest(
      input({ poste: 'ES', category: 'RENCONTRE', label: 'Nouvelle rencontre' }),
      'NOUVELLE_RENCONTRE',
    );
    expect(r).toMatchObject({
      code: 'NOUVELLE_RENCONTRE',
      planned: true,
      withAttendance: true,
      withEvaluation: false,
      withReport: true,
    });
    expect(r.profiles).toEqual([
      {
        profile: 'ES',
        frequencies: [
          { count: 6, period: 'MOIS', per: null, minAreaHa: null, maxAreaHa: null, rule: null },
        ],
      },
    ]);
  });

  it('déduit un code valide (majuscules et tirets bas) et évite les doublons', () => {
    expect(deriveActivityCode('Réunion d’équipe n° 2', new Set())).toBe('REUNION_D_EQUIPE_N');
    expect(deriveActivityCode('Visite', new Set(['VISITE']))).toBe('VISITE_B');
    expect(deriveActivityCode('123', new Set())).toBe('ACTIVITE');
  });
});
