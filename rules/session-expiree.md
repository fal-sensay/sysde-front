# Session expirée : retour automatique à la page de connexion

## Règle

Quand la session d'un utilisateur prend fin **sans qu'il l'ait demandé**, il est **automatiquement ramené à la page de connexion** (`/connexion`). Il n'est jamais laissé sur une page de l'application avec des données qui ne se chargent plus.

## Quand la session « expire »

| Cause                                                                                                                            | Ce qui se passe                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **15 minutes sans action**                                                                                                       | Voir [session-inactivite.md](session-inactivite.md). La session est fermée, l'utilisateur est ramené à la connexion, et un message lui dit pourquoi.                                                         |
| **Jeton d'accès expiré, puis renouvellement refusé** (jeton de rafraîchissement expiré, déjà utilisé, révoqué, compte désactivé) | Le web tente d'abord de renouveler la session une seule fois (`POST /auth/refresh`) et rejoue l'appel refusé. Si le renouvellement échoue, la session est fermée et l'utilisateur est ramené à la connexion. |
| **401 sans jeton de rafraîchissement**                                                                                           | Aucun renouvellement possible : la session est fermée et l'utilisateur est ramené à la connexion.                                                                                                            |
| **Session révoquée ailleurs** (autre appareil, autre onglet, réinitialisation du mot de passe par un administrateur)             | Au premier appel suivant, le serveur répond 401, le renouvellement échoue : même chemin que ci-dessus.                                                                                                       |
| **Navigateur rouvert** avec une session conservée par « Rester connecté »                                                        | La route est protégée par `authGuard` : sans session valable, l'utilisateur est renvoyé à la connexion. Au-delà de 15 minutes d'absence, voir la règle d'inactivité.                                         |

## Comportement précis

- **Le même chemin pour tous les cas** : toute fermeture de session passe par `AuthService.logout()`, qui efface la session locale (stockage local et de l'onglet, horloge d'activité) et **navigue vers `/connexion`**. Aucun écran ne gère lui-même ce retour.
- **Message** : seul le cas de l'inactivité affiche un message sur la page de connexion (« Vous avez été déconnecté pour cause de 15 minutes d'inactivité… »). Les autres cas ramènent à la connexion sans message.
- **Retour à la page d'avant** : une route protégée ouverte sans session renvoie vers `/connexion?retour=<chemin>` (`authGuard`), et la connexion y ramène après coup. Une session expirée **en cours de navigation** ramène à la connexion **sans** `retour` : après la reconnexion, l'utilisateur arrive sur la page d'accueil de son profil.
- **Jamais d'erreur affichée à la place** : un 401 n'affiche pas de message d'erreur « non autorisé » à l'utilisateur ; il déclenche le renouvellement, puis le retour à la connexion si celui-ci échoue.
- **Un 403** (droit insuffisant, compte désactivé hors envoi) **n'est pas une expiration** : l'utilisateur reste connecté et voit le message d'erreur.

## Où c'est codé

| Rôle                                                                          | Fichier                                            |
| ----------------------------------------------------------------------------- | -------------------------------------------------- |
| Fermeture de session et navigation vers `/connexion` (`logout()`, `expire()`) | `src/app/core/auth/auth.service.ts`                |
| 401 → renouvellement unique → rejeu, sinon fermeture                          | `src/app/core/auth/auth.interceptor.ts`            |
| **Ordre des intercepteurs** (`apiUrl`, `httpError`, puis `auth`) : `auth` doit venir **après** `httpError` pour voir l'erreur 401 brute avant sa conversion en `ApiError`. Inverser l'ordre désactive silencieusement tout ce qui précède. | `src/app/core/http/api-interceptors.ts` (testé par `api-interceptors.spec.ts`) |
| Protection des routes (`authGuard`, `?retour=`)                               | `src/app/core/auth/auth.guard.ts`                  |
| Inactivité (15 minutes)                                                       | `src/app/core/auth/inactivity.service.ts`          |
| Tests du retour à la connexion                                                | `auth.interceptor.spec.ts`, `auth.service.spec.ts` |

## Si on la change

Ne pas ajouter un second chemin de sortie : tout passe par `AuthService.logout()` (ou `expire()` pour l'inactivité). Tout nouveau cas d'expiration (nouvelle règle de sécurité, nouveau code d'erreur du back comme `SESSION_EXPIREE`) doit aboutir à cet appel, avec un test qui vérifie la navigation vers `/connexion`, puis ce fichier à mettre à jour. Le mobile a sa propre logique de session (voir `sysde-back/docs/mobile-alignement.md` §5).
