# Mots de passe : 8 caractères au moins

## Règle

Un mot de passe choisi par l'utilisateur doit faire **au moins 8 caractères**. C'est la seule exigence : majuscules, minuscules, chiffres et caractères spéciaux sont **admis mais jamais obligatoires**. `abcdefgh` et `12345678` sont donc valides ; `Abc1!xy` (7 caractères, pourtant varié) ne l'est pas.

S'y ajoutent deux contrôles qui ne portent pas sur la composition :

- le nouveau mot de passe doit être **différent de l'actuel** ;
- la confirmation doit être **identique** au nouveau mot de passe.

## Où elle s'applique

- **Changement de mot de passe** (page « Mon compte », et premier changement après un mot de passe temporaire) : `POST /auth/mot-de-passe`.
- **Mots de passe temporaires** (création ou réinitialisation d'un compte) : générés par le serveur, 12 caractères mélangés ; la règle ne s'applique pas à leur génération, l'utilisateur doit en choisir un personnel à la première connexion.
- Le **mot de passe actuel** n'est jamais contrôlé sur sa longueur ou sa composition : seuls les comptes existants (parfois créés sous une autre règle) doivent pouvoir se connecter.

## Où c'est codé

| Côté                                                                               | Fichier                                                          |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Web : longueur minimale (`MIN_PASSWORD_LENGTH`), aide en direct sous le formulaire | `src/app/features/account/account.rules.ts`                      |
| Back (source de vérité à l'envoi) : `PasswordPolicy.LONGUEUR_MIN`                  | `sysde-back/src/main/java/ci/sysde/iam/auth/PasswordPolicy.java` |
| Erreur du back : 400 `MOT_DE_PASSE_FAIBLE` (« au moins 8 caractères »)             | `AuthService.changerMotDePasse`                                  |

## Si on la change

Le web et le back doivent changer **ensemble** : si le web est plus souple que le back, l'écran accepte un mot de passe que le serveur refuse ; s'il est plus strict, il refuse inutilement. Modifier `MIN_PASSWORD_LENGTH` (web), `PasswordPolicy.LONGUEUR_MIN` (back) et leurs tests, puis ce fichier et `docs/endpoints-back.md` côté back. Le mobile applique la même règle (voir `sysde-back/docs/mobile-alignement.md`).
