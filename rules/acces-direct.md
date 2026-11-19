# Accès direct aux pages : tout renvoie à l'accueil

## Règle

Une page interne de l'application **ne s'ouvre jamais parce que l'adresse a été modifiée** : adresse tapée dans la barre du navigateur, lien collé ou reçu, favori, ou page actualisée (F5). Dans tous ces cas l'utilisateur arrive sur l'**accueil** (Dashboard) s'il est connecté, sur la **connexion** sinon. Seule la navigation de l'application elle-même (menus, onglets, boutons, et boutons précédent / suivant du navigateur) mène aux autres pages.

## Comportement précis

- **Au chargement de l'application** (c'est ce que fait tout changement d'adresse : le navigateur recharge la page), l'adresse est lue **avant** le routeur : si ce n'est ni la racine ni `/connexion`, elle est remplacée par `/` (historique non pollué : la page tapée n'y reste pas).
- **Paramètres écartés** : tout ce qui suit `?` ou `#` est retiré. Un `/connexion?retour=/parametres/…` collé ne rouvre donc aucune page interne après la connexion.
- **Actualiser (F5)** sur une page interne ramène à l'accueil : la page courante est perdue. C'est le prix de la règle, voulu.
- **Précédent / suivant du navigateur** restent des navigations de l'application : ils fonctionnent.
- **Les droits par profil restent en vigueur** (voir `core/auth/route-guards.spec.ts`) : cette règle s'ajoute à eux, elle ne les remplace pas. Elle ne protège pas les données : le serveur contrôle chaque appel.
- **Pas de lien profond** : un lien vers une page précise (par e-mail, dans un message, un favori) ne mène qu'à l'accueil. Les notifications du serveur ne doivent donc pas contenir d'adresse de page à ouvrir.

## Où c'est codé

| Rôle                                                                            | Fichier                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Détection et remplacement de l'adresse (`entryPathFor`, `redirectDirectAccess`) | `src/app/core/routing/direct-access.ts`                |
| Branchement au démarrage, avant le routeur                                      | `src/app/app.config.ts` (`provideDirectAccessGuard()`) |
| Tests                                                                           | `src/app/core/routing/direct-access.spec.ts`           |
| Droits par profil (règle voisine)                                               | `src/app/core/auth/auth.guard.ts`                      |

## Si on la change

Pour autoriser une page à s'ouvrir par son adresse (par exemple un lien profond vers une notification), ajouter son chemin aux entrées admises dans `entryPathFor` **et** compléter `direct-access.spec.ts`. Ne pas contourner la règle dans un composant : elle est appliquée une seule fois, au démarrage.
