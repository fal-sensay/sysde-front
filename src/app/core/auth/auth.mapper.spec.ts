import { toSession, type LoginResponseDto } from './auth.mapper';

const BASE: LoginResponseDto = {
  token: 'jeton',
  user: {
    accountId: 'c1',
    matricule: 'SAPH-MO-00348',
    firstNames: 'Awa',
    lastName: 'Koné',
    email: 'awa.kone@saph.ci',
    profile: 'CS',
    profileLabel: 'Chef secteur',
    administrator: false,
    operator: { id: 'o1', acronym: 'SAPH', name: 'SAPH' },
    sector: { code: '04', name: 'Aboisso' },
  },
};

describe('toSession', () => {
  it('traduit un chef secteur : poste, opérateur et secteur', () => {
    const { token, user } = toSession(BASE);
    expect(token).toBe('jeton');
    expect(user).toEqual({
      firstName: 'Awa',
      lastName: 'Koné',
      email: 'awa.kone@saph.ci',
      role: 'Chef secteur',
      administrator: false,
      poste: 'CS',
      operator: { acronym: 'SAPH', name: 'SAPH' },
      sector: { code: '04', name: 'Aboisso' },
    });
  });

  it("n'a pas de poste pour l'administrateur, ni de secteur sans affectation", () => {
    const { user } = toSession({
      ...BASE,
      user: {
        ...BASE.user,
        profile: 'AD',
        profileLabel: 'Administrateur',
        administrator: true,
        email: null,
        sector: null,
      },
    });
    expect(user.administrator).toBe(true);
    expect('poste' in user).toBe(false);
    expect('sector' in user).toBe(false);
    expect(user.email).toBe('');
  });
});
