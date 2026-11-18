import type { User } from '../../settings/data/settings.models';
import type { AnnualPlan } from './planning.models';

/**
 * Titulaire d'un planning. Le compte de la liste (qui porte aussi l'e-mail) l'emporte quand il est chargé ; sinon on s'appuie
 * sur ce que le planning dit de lui (`owner`), pour ne pas dépendre de la liste complète des comptes.
 */
export function ownerOf(plan: AnnualPlan, users: readonly User[]): User | undefined {
  const known = users.find((u) => u.id === plan.userId);
  if (known || !plan.owner) {
    return known;
  }
  return {
    id: plan.userId,
    lastName: plan.owner.lastName,
    firstName: plan.owner.firstName,
    email: '',
    phone: '',
    operatorId: '',
    poste: plan.owner.poste,
    active: true,
    ...(plan.owner.matricule ? { matricule: plan.owner.matricule } : {}),
  };
}
