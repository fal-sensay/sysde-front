# Déconnexion après 15 minutes d'inactivité

## Règle

Une session web est **fermée automatiquement après 15 minutes sans action de l'utilisateur**. L'utilisateur revient sur la page de connexion, avec ce message :

> Vous avez été déconnecté pour cause de 15 minutes d'inactivité. Reconnectez-vous pour continuer.

Le message disparaît à la connexion suivante. Le retour à la connexion est l'application de la règle générale [session-expiree.md](session-expiree.md). Une déconnexion voulue (bouton « Se déconnecter ») n'affiche aucun message.

## Ce qui compte comme une action

Souris (clic, déplacement), clavier, molette ou défilement, toucher. **Ne comptent pas** : les appels réseau faits en arrière-plan (relecture des notifications, flux temps réel, rafraîchissement du jeton). Une page laissée ouverte sans que personne y touche se déconnecte donc, même si elle continue d'échanger avec le serveur.

## Comportements précis

- **Plusieurs onglets** : l'activité est partagée (clé `sysde-last-activity` du stockage local). Le dernier onglet actif fait foi : tant qu'un onglet est utilisé, les autres ne sont pas déconnectés.
- **Navigateur fermé puis rouvert** : une session conservée par « Rester connecté » est contrôlée **à l'ouverture** ; si la dernière action date de plus de 15 minutes, la session est fermée tout de suite. « Rester connecté » garde donc la session pendant 15 minutes d'absence au plus, pas davantage.
- **Onglet en arrière-plan, ordinateur en veille** : les minuteurs du navigateur sont retardés ; la règle est recontrôlée dès que l'onglet redevient visible.
- **Connexion** : elle compte comme une action (elle remet le compteur à zéro).
- **Déconnexion** : elle révoque le jeton de rafraîchissement côté serveur (`POST /auth/logout`) et efface la session locale, comme une déconnexion manuelle.

## Où c'est codé

| Rôle                                                                | Fichier                                                        |
| ------------------------------------------------------------------- | -------------------------------------------------------------- |
| Durée (`INACTIVITY_LIMIT_MS`), message, horloge d'activité partagée | `src/app/core/auth/inactivity.ts`                              |
| Surveillance (un minuteur réglé sur l'échéance, écoute des actions) | `src/app/core/auth/inactivity.service.ts`, instancié par `App` |
| Fermeture et message (`AuthService.expire()`, `notice`)             | `src/app/core/auth/auth.service.ts`                            |
| Affichage du message                                                | `src/app/features/auth/login.page.*` (bloc `.notice`)          |
| Tests                                                               | `inactivity.service.spec.ts`, `auth.service.spec.ts`           |

## Si on la change

- Changer la durée : `INACTIVITY_LIMIT_MS` **et** le texte de `INACTIVITY_MESSAGE` (le nombre de minutes y est écrit), puis ce fichier.
- Cette règle ne concerne que le web. Le mobile fonctionne hors ligne et a sa propre logique de session (voir `sysde-back/docs/mobile-alignement.md` §5).
- Elle est indépendante de la durée du jeton d'accès (15 minutes, renouvelé par `/auth/refresh`) : le jeton se renouvelle tout seul tant que l'utilisateur est présent ; l'inactivité est une règle de présence, pas de validité du jeton.
