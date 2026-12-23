import type { CurrentUser } from '@core/auth/current-user';

import type { Lot } from '../data/settings.models';
import type { SettingsStore } from '../state/settings.store';

/**
 * Lots que l'utilisateur peut subdiviser : pour un chef secteur, les lots de son secteur confiés à
 * son opérateur ; pour un administrateur, tous les lots.
 */
export function ownLots(store: SettingsStore, currentUser: CurrentUser): readonly Lot[] {
  if (!currentUser.isSectorHead()) {
    return store.lots.items();
  }
  const user = currentUser.user();
  const sector = store.sectors().find((s) => s.code === user.sector?.code);
  if (!sector) {
    return [];
  }
  return store.lotsOfOperator(sector.id, store.operatorByAcronym(user.operator.acronym)?.id);
}
