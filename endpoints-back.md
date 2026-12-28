# SysDE — endpoints que le back doit fournir au front

Document de suivi, mis à jour à chaque fois que le front appelle (ou prévoit d'appeler) une route du back. Il complète `decisions-back.md` (socle technique, modèle de données). Source : le code du front (`D:\projet_sysde\sysde-front`, classes `Http…Api`).

Dernière mise à jour : 26 octobre 2026 (carte : étendue du catalogue pour CS et SE).

## Comment lire ce document
- **Mode actuel du front** : `useDemoData: true` (données locales). Chaque route ci-dessous est celle que le front appellera au passage à `useDemoData: false`.
- **État** : 🔴 à faire · 🟡 à faire, point à trancher · ⚪ prévu côté front mais pas encore appelé. Rien n'est encore implémenté côté back pour ces routes.
- **Format des données** : les interfaces TypeScript du front font foi (fichier indiqué dans chaque section). Les champs JSON sont en anglais et en camelCase ; les chemins sont en français.

## Conventions générales
| Sujet | Ce que le front attend |
| --- | --- |
| URL de base | `apiBaseUrl` : `http://localhost:8080/api` en développement, `/api` en production. Tous les chemins ci-dessous sont relatifs à cette base. |
| Authentification | En-tête `Authorization: Bearer <jeton>` sur tous les appels, sauf `POST /auth/login`. |
| Étendue des données | **Toujours appliquée par le serveur à partir du jeton** (organisme, opérateur, secteur, lot). Le front n'envoie jamais l'identité de l'appelant. |
| Erreurs | Le front ne lit que le **code HTTP** et affiche son propre message : 400 requête invalide, 401 session expirée, 403 accès refusé, 404 introuvable, 409 conflit d'état, 5xx erreur serveur. Le corps de l'erreur n'est pas lu (à définir si on veut des messages métier : voir points ouverts). |
| Dates | ISO `aaaa-mm-jj` (jour) ou date-heure ISO 8601. |
| Identifiants | Chaînes opaques (UUID v7 prévus). |
| Suppression | Aucune route `DELETE` n'est appelée pour l'instant (suppression logique prévue côté back). |

## 1. Authentification (`core/auth/auth.api.ts`)
| État | Méthode et chemin | Corps / paramètres | Réponse | À savoir |
| --- | --- | --- | --- | --- |
| 🟡 | `POST /auth/login` | `{ email, password }` | `{ token, user }` ; `user` = `SessionUser` (`core/auth/current-user.ts` : prénom, nom, e-mail, libellé du rôle, `administrator`, `poste`, `operator {acronym, name}`, `sector {code, name}`) | **Écart avec `decisions-back.md`** : le front identifie par **e-mail**, le back prévoit la connexion par **matricule**. À aligner (le front devra changer ou le back accepter les deux). Le front dit « poste », le back « profil/compte ». |
| 🔴 | `POST /auth/mot-de-passe` | `{ currentPassword, newPassword }` | 204 sans corps | Refuser (400) si l'ancien mot de passe est faux ou si le nouveau ne respecte pas la règle de robustesse. |

## 2. Paramètres (`features/settings/data/settings.api.ts`)
Huit ressources identiques : **liste, création, modification** (pas de suppression appelée). Formats : `settings.models.ts` (`Xxx` pour la lecture, `XxxInput` pour l'écriture).

| État | Ressource | Routes |
| --- | --- | --- |
| 🔴 | Opérateurs | `GET /operateurs` · `POST /operateurs` · `PUT /operateurs/{id}` |
| 🟢 | Logos (28/11/2026, V25) | `PUT /operateurs/{id}/logo` (corps = le fichier PNG ou JPEG ; `GERER_REFERENTIEL` ; 1 Mio, `logo.taille_max_octets` ; 4000 px de côté au plus ; 413 `LOGO_TROP_VOLUMINEUX`) · `DELETE …/logo` · `GET …/logo` (**tout compte connecté**, 404 sans logo). `Operator` gagne `logoVersion?` (empreinte du fichier) ; `/mobile/amorcage` gagne `logos[{operatorId, acronym, type, version}]` : l'opérateur du compte et les organismes. |
| 🔴 | Contrats | `GET /contrats` · `POST /contrats` · `PUT /contrats/{id}` |
| 🔴 | Attributions | `GET /attributions` · `POST /attributions` · `PUT /attributions/{id}` |
| 🔴 | Exercices | `GET /exercices` · `POST /exercices` · `PUT /exercices/{id}` |
| 🟡 | Utilisateurs | `GET /utilisateurs` · `POST /utilisateurs` · `PUT /utilisateurs/{id}` |
| 🔴 | Secteurs | `GET /secteurs` · `POST /secteurs` · `PUT /secteurs/{id}` |
| 🔴 | Lots | `GET /lots` · `POST /lots` · `PUT /lots/{id}` |
| 🔴 | Sections (subdivisions d'un lot) | `GET /sections` · `POST /sections` · `PUT /sections/{id}` — `Section {id, lotId, name, description, monitorId, villages[]}` ; **le nom est saisi librement par le chef secteur, jamais généré** (50 caractères au plus), unique par lot sans tenir compte de la casse, des accents ni des espaces multiples (409 sinon) ; lot non modifiable. **Accessible au chef secteur (ajouté le 26/10/2026)** : il ne lit et n'écrit que les sections des lots de son secteur confiés à son opérateur (403 sinon). **Les administrateurs n'ont pas d'écran Sections** (décision du 27/10/2026) : seul le chef secteur les gère ; le back peut néanmoins leur laisser la lecture. **Depuis le 22/12/2026** : un moniteur par section (`monitorId`, compte MO libre de l'opérateur, 409 s'il a déjà une section) et une liste de `villages` remplacée en bloc par `PUT` ; détail dans le document du back. |
| 🔴 | Groupes de vulgarisation | `GET /groupes` · `POST /groupes` · `PUT /groupes/{id}` — `Group {id, lotId, sectionId, name, village, delegate, monitorId}` ; **ajouté le 26/10/2026**, gérés par le **chef secteur** (admin : pas d'écran pour l'instant). Règles : `name` requis (50 car. au plus), **unique dans la section** sans tenir compte de la casse ni des accents (409) ; `sectionId` doit appartenir à `lotId` (400) ; lot et section non modifiables ensuite ; `village` et `delegate` (texte libre, 80 car.) **facultatifs** ; `monitorId` **obligatoire** : utilisateur actif de poste **MO**, du même opérateur et du même secteur que le chef secteur (400 sinon). Le chef secteur ne lit et n'écrit que les groupes des lots de son secteur confiés à son opérateur (403 sinon). Le front charge `/groupes` avec le reste des Paramètres. **Depuis le 22/12/2026** : `monitorId` facultatif en entrée (le moniteur de la section s'applique) et `village` choisi parmi les villages de la section. |
| 🔴 | Activités (référentiel du planning) | `GET /activites` · `POST /activites` · `PUT /activites/{id}` |
| 🔴 | Droits par poste | `GET /permissions` · `PUT /permissions` (un seul bloc `Record<poste, codes[]>`, enregistré d'un coup) |

Points à trancher :
- Les listes sont renvoyées **en entier, sans pagination** (le front filtre et pagine lui-même). Incompatible avec 1 million de comptes : prévoir pagination et recherche côté serveur pour `/utilisateurs` avant la mise en production.
- `/utilisateurs` : le front manipule des « utilisateurs » avec un poste, un opérateur et un secteur ; le back distingue utilisateur, compte et profil. Le modèle de l'écran devra être réaligné (déjà noté dans `decisions-back.md`, « Front à renommer »).
- `/exercices` : le front utilise encore l'année ; le back prévoit numéro et période.
- `/activites` : définit, par poste, la fréquence et la durée utilisées par le planning (règles de contrôle). Format et règles à valider avec le client.

## 3. Planning annuel (`features/planning/data/planning.api.ts`, modèles dans `planning.models.ts`)
Objet central `AnnualPlan` : `id, userId, year, status (BROUILLON | SOUMIS | VALIDE), lines[], rejection? {reason, date}, submissions? [{activityId, status SOUMIS|VALIDE|REJETE, rejection?}], editedBy? (SELF | SECRETARY), editedAt?`.
`PlanLine` : `id, date, endDate (inclus), activityId, place (lot/section), plantation? (visites)`. **Plus de champ `hours` (retiré le 27/10/2026)** : le front ne l'envoie plus ; le back ne doit ni le stocker ni l'exiger (ignorer s'il arrive d'un ancien client).
**Invités (ajouté le 21/11/2026, back V23)** : `PlanLine.invitees?` (lecture : `{id, lastName, firstName, phone?, village?}[]`, triés par nom) et, à l'écriture, `PlanLineInput.inviteeIds?` (identifiants de participants, 300 au plus, doublons ignorés). Valable pour toute activité. Les invités sont des participants non supprimés de l'**opérateur du titulaire** (400 sinon) ; le `PUT …/lignes` remplace les lignes **et** leurs invités, donc le front renvoie toujours `inviteeIds` de chaque ligne (sinon ils seraient perdus). Les lignes d'une activité soumise ou validée gardent leurs invités (non modifiables). Le mobile les reçoit dans `GET /mobile/amorcage` et les propose d'emblée dans la liste de présence. Choix des invités : `features/planning/ui/invitees-picker.component.ts` (dans la fenêtre d'une ligne) ; l'import Excel ne porte pas d'invités.
Le paramètre `annee` est l'année du planning (ex. 2026).

### 3.1 Mon planning (tous les postes de terrain : CS, CF, CO, FS, MO, ES)
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles à appliquer côté serveur |
| --- | --- | --- | --- | --- |
| 🔴 | `GET /plannings/mon-planning?annee=` | | `AnnualPlan` | Crée un planning vide en BROUILLON s'il n'existe pas encore. |
| 🔴 | `PUT /plannings/mon-planning/lignes?annee=` | tableau de `PlanLineInput` (`PlanLine` sans `id`) | `AnnualPlan` | Remplace **toutes** les lignes. Refusé (409) si le planning est SOUMIS ou VALIDE. Les lignes d'une activité soumise ou validée (voir 3.3) ne peuvent pas être modifiées. Dates dans l'année du planning, `endDate ≥ date`. Les activités doivent être actives et propres au poste. |
| 🔴 | `POST /plannings/mon-planning/soumission?annee=` | `{}` | `AnnualPlan` | BROUILLON → SOUMIS pour les postes soumis au chef secteur. **Pour le chef secteur : VALIDE d'office** (personne au-dessus). Absorbe les activités soumises non encore validées. Refusé (409) si déjà soumis ou validé. |
| 🔴 | `POST /plannings/mon-planning/activites/{activiteId}/soumission?annee=` | `{}` | `AnnualPlan` | Soumet **une seule activité** au chef secteur (CF, CO, FS, MO, ES ; pas le CS). Exige au moins une date. Verrouille les dates de l'activité jusqu'à la décision. Réservée au titulaire. |

### 3.2 Validation par le chef secteur
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles |
| --- | --- | --- | --- | --- |
| 🟡 | `GET /plannings/a-valider?annee=` | | `AnnualPlan[]` | Réservé au CS. **Le front attend les plannings de tous les collaborateurs actifs de son secteur, quel que soit leur état** (brouillon compris), hors CS et SE, avec les activités soumises (`submissions`). Le nom « a-valider » est trompeur : le tri soumis / à examiner se fait côté front. À renommer ou à filtrer ? |
| 🔴 | `POST /plannings/{planId}/validation` | `{}` | `AnnualPlan` | CS du même secteur uniquement ; planning SOUMIS requis, sinon 409. → VALIDE. Crée une **notification** au collaborateur. |
| 🔴 | `POST /plannings/{planId}/rejet` | `{ motif }` (obligatoire) | `AnnualPlan` | Planning SOUMIS requis. Le planning **repasse en BROUILLON** avec `rejection = { reason, date }`. Notification au collaborateur. |
| 🔴 | `POST /plannings/{planId}/activites/{activiteId}/validation` | `{}` | `AnnualPlan` | Activité à l'état SOUMIS requise ; passe à VALIDE (reste verrouillée). Notification. |
| 🔴 | `POST /plannings/{planId}/activites/{activiteId}/rejet` | `{ motif }` (obligatoire) | `AnnualPlan` | Activité à l'état SOUMIS ; passe à REJETE avec motif, dates de nouveau modifiables. Notification. |

### 3.3 Équipe du secteur (chef secteur et secrétaire)
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles |
| --- | --- | --- | --- | --- |
| 🔴 | `GET /plannings/equipe?annee=` | | `AnnualPlan[]` | CS ou SE uniquement (403 sinon). Un plan par collaborateur **actif** du même opérateur et secteur, **y compris ceux qui n'ont pas encore de planning** (plan vide en BROUILLON, sans ligne). Exclut les SE. Le chef secteur est inclus **pour la secrétaire seulement** (le CS ne voit pas les CS). Sert au dashboard et à l'onglet Équipe de la secrétaire, et à la liste des membres du chef secteur. |

### 3.4 Saisie à la place d'un collaborateur (secrétaire) — ajouté le 25/10/2026
Mêmes formats et mêmes règles que 3.1, avec `{userId}` = collaborateur visé.
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles spécifiques |
| --- | --- | --- | --- | --- |
| 🔴 | `GET /plannings/collaborateurs/{userId}?annee=` | | `AnnualPlan` | |
| 🔴 | `PUT /plannings/collaborateurs/{userId}/lignes?annee=` | tableau de `PlanLineInput` | `AnnualPlan` | Renseigne `editedBy = SECRETARY` et `editedAt`. Sert aussi à l'**import Excel d'équipe** (le front appelle cette route une fois par personne ; pas d'endpoint d'import groupé). |
| 🔴 | `POST /plannings/collaborateurs/{userId}/soumission?annee=` | `{}` | `AnnualPlan` | Soumet « au nom de » la personne. Cible = CS : VALIDE d'office. **Notification** à la personne concernée. |

Règle d'accès commune : l'appelante doit être SE, du **même opérateur et du même secteur**, et la cible un utilisateur **actif** d'un poste à planning (CS, CF, CO, FS, MO, ES ; pas SE ni administrateur) ; sinon **403**. La soumission **par activité** reste réservée au titulaire (aucune route « collaborateurs » équivalente).

### 3.5 Règles métier que le front applique seul (à décider : le back les revérifie-t-il ?)
Le contrôle de cohérence d'une activité (`checkFrequency` dans `planning.rules.ts` : nombre de séances par période, par plantation/saigneur/groupe, durée = durée de l'activité, pas de chevauchement) n'existe **que dans le front**. Le résultat (Actif / Inactif / À vérifier) n'est pas enregistré. Le back doit au minimum refuser la soumission d'une activité sans date ; la reprise complète des règles côté serveur est à décider avec le client.

### 3.6 Participants (choix des invités) — ajouté le 21/11/2026
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles côté serveur |
| --- | --- | --- | --- | --- |
| 🟢 | `GET /participants?q=&size=&page=` | `q` : nom, prénoms ou village (facultatif) ; le front demande 20 résultats | page `{content: [{id, lastName, firstName, phone?, village?, externalRef?}], page, size, totalElements, totalPages}` | Participants de l'opérateur de l'appelant, triés par nom ; droit `PERM_CONSULTER_ACTIVITE`. |
| 🟢 | `POST /participants` | `{lastName, firstName, phone?, village?}` (sans `id` : le back en tire un) | `Participant` (201) | Droit `PERM_REALISER_ACTIVITE` ; crée dans l'opérateur de l'appelant. |
Port : `features/planning/data/participants.api.ts` (`ParticipantsApi`, démo `DemoParticipantsApi` sur `participants.demo.ts`, HTTP `HttpParticipantsApi`).

### 3.7 Suivi des réalisations (onglet Réalisation, retiré du front le 27/12/2026 ; les endpoints servent le Reporting) — ajouté le 27/11/2026
| État | Méthode et chemin | Corps / paramètres | Réponse | Règles côté serveur |
| --- | --- | --- | --- | --- |
| 🟢 | `GET /realisations/suivi?annee=&accountId=` | `accountId` absent : les siennes | `{account, year, activities[]}` (voir `data/realisation.models.ts`) | `CONSULTER_ACTIVITE` ; CS : son équipe de terrain ; secrétaire : CS compris ; sinon 404. |
| 🟢 | `GET /realisations/suivi/equipe?annee=` | | un technicien par ligne : compteurs `planned, done, late, toCheck, spontaneous`, `self`, `lots[]` (numéros des lots de l'affectation) | CS et secrétaire ; **depuis le 23/12/2026 le contrôleur de saignée** (lui, puis les CF et FS de ses lots) ; **depuis le 27/12/2026 le contrôleur ordinaire** (lui, puis les CO et MO de ses sections) ; 403 sinon. |
| 🟢 | `GET /realisations/{id}` · `…/{id}/photos` · `…/{id}/photos/{photoId}` | | fiche (dont `people[]`), liste des photos, fichier | Appelées par le tiroir ; même périmètre que la réalisation. |
| 🟢 | `GET /plannings/criteres-evaluation` | | `[{code, label, order}]` | Libellés des évaluations. |
Port : `features/planning/data/realisation.api.ts` (`RealisationApi`, démo ou HTTP).

## 4. Notifications (`core/notifications/notification.service.ts`)
Aujourd'hui, en démo, les notifications sont gardées dans le navigateur. Avec le back réel :
| État | Méthode et chemin | Corps / paramètres | Réponse | À savoir |
| --- | --- | --- | --- | --- |
| 🔴 | `GET /notifications` | | `AppNotification[]` : `id, title, message, tone (info/success/warning/error…), createdAt, read` | Destinataire déduit du jeton. Le champ `to` (e-mail) du front disparaît. Le front n'a pas de pagination : prévoir au moins une limite (les 50 dernières). |
| 🔴 | `POST /notifications/{id}/lue` | `{}` | 204 | **Nouvelle, non encore appelée par le front** (aujourd'hui `markRead` local). |
| 🔴 | `POST /notifications/lues` | `{}` | 204 | Idem, pour « tout marquer comme lu » (`markAllRead`). |

Les notifications doivent être **créées par le serveur**, comme effet des actions suivantes (le front ne les enverra pas) :
- validation ou rejet d'un planning → au collaborateur ;
- validation ou rejet d'une activité → au collaborateur ;
- soumission d'un planning par la secrétaire à la place d'un collaborateur → au collaborateur.
Le front affiche un toast « Vous avez N nouvelles notifications » à la connexion ; un rafraîchissement périodique reste à définir.

## 5. Dashboard (`features/dashboard/data/dashboard.api.ts`)
| État | Méthode et chemin | Corps / paramètres | Réponse | À savoir |
| --- | --- | --- | --- | --- |
| 🟡 | `GET /dashboard` | query : `profile`, `operator`, `sector?`, `filterOperator?`, `filterSector?` | `DashboardData` (`dashboard.models.ts` : production mensuelle, planteurs, hectares, taux de visite, visites du mois, échéances, secteurs) | Réservé aux profils AD, CD, CS, SU. **Les paramètres d'identité (`profile`, `operator`, `sector`) sont aujourd'hui envoyés par le front : le back doit les ignorer et déduire l'étendue du jeton**, seuls `filterOperator` et `filterSector` sont de vrais filtres. Les chiffres de production et de visites réalisées viendront du mobile (reportés côté back). |
| ⚪ | — | | | Les dashboards de terrain (CF, CO, FS, MO, ES) et de la secrétaire **n'appellent pas `/dashboard`** : ils se calculent à partir de `/plannings/mon-planning` et `/plannings/equipe`. |

## 6. Plantations (`features/plantations/data/plantations.api.ts`)
| État | Méthode et chemin | Réponse | À savoir |
| --- | --- | --- | --- |
| 🟢 | `GET /plantations?q&lot&sectorId&stage` | `PlantationDto[]` : `{id (uuid), code, name, nationalNumber?, planterName, planterNationalNumber?, planterCode?, village?, operator, sectorCode, sectorName, lot, section, sectionId?, sectionName?, hectares, plantedYear?, tappingYear?, destroyedYear?, clone?, stage (JEUNE \| SAIGNEE \| DETRUITE), geolocated, geoCode?}` | **Les plantations sont dans SysDE (24/11/2026, V24).** Étendue appliquée par le serveur. Le contact et la pièce du planteur n'y figurent jamais. `planterPhone` n'existe plus. Toutes les plantations sont renvoyées, détruites comprises ; le front filtre par colonne « État ». **Depuis le 23/12/2026** : un technicien affecté à un lot ne reçoit que les plantations de ce lot (moniteur : lot de sa section) ; le front affiche donc un sélecteur de lot pour ces profils. |
| 🟢 | `GET /plantations/{id}` | `PlantationDetailDto` : la plantation à plat + `declaredHectares?`, `version`, et pour qui gère le lot : `planterContact?`, `idCardType?`, `idCardNumberMasked?` (`••••1234`) | Sert la fiche (Consulter) et le formulaire de modification. |
| 🟢 | `POST /plantations` | `PlantationInput` → 201 `PlantationDetailDto` | Administrateur, ou chef secteur dans ses lots (`GERER_PLANTATION`). Conflits : 409 (code déjà pris chez l'opérateur, numéro national, code de géoréférencement). Contour : GeoJSON Polygon/MultiPolygon, invalide : 400. |
| 🟢 | `PUT /plantations/{id}` | `PlantationInput` (+ `expectedVersion?`) → `PlantationDetailDto` | Remplace tout, sauf `geometry` et `idCardNumber` absents (gardés). 409 `CONFLIT_DE_VERSION` ; 409 `VISITES_PLANIFIEES` si une destruction est saisie alors que des visites non réalisées existent à partir de cette année (le message liste les visites). |
| 🟢 | `DELETE /plantations/{id}` | 204 | Suppression logique ; 409 tant qu'un planning ou une réalisation la cite. |
| 🟢 | `POST /plantations/import?simulation=` | multipart `file` (CSV ou GeoJSON) → `ImportReport {simulation, total, created, updated, rejected, rejections[{line, reason}], warnings[]}` | Le front simule d'abord (`simulation=true`), affiche le rapport, puis confirme (`simulation=false`). Voir `sysde-data-plantation/README.md` pour les colonnes. |
| 🟢 | `PUT /plantations/{id}/section` | corps `{ sectionId: string \| null }` → `PlantationDto` | Chef secteur uniquement, plantation de son secteur ; la section doit appartenir au lot de la plantation (400). `PUT /plantations/affectations` **a disparu** : plus d'import Excel d'affectations. |
| 🟢 | `PlanLine.plantationRef` / `plantationName` (§3) | `plantationRef` = identifiant (uuid) d'une plantation de SysDE, `plantationName` = son nom | La visite du planning **choisit** une plantation du lot dans une liste (`GET /plantations?lot=`, sans les détruites) : un texte libre est refusé (400). Une plantation détruite à la date de la visite : 422. |

## 7. Carte (`features/map/data/map.api.ts`)
| État | Méthode et chemin | Paramètres | Réponse | À savoir |
| --- | --- | --- | --- | --- |
| 🔴 | `GET /carte/catalogue` | | `MapOperatorOption[]` (opérateurs, secteurs, lots, sections disponibles pour l'appelant) | Étendue selon le profil : AD et SU tous les opérateurs ; CD son opérateur (tous ses secteurs) ; **CS et SE leur opérateur et leur seul secteur** (le front verrouille le filtre sur ce secteur, mais le serveur doit aussi le garantir). |
| 🔴 | `GET /carte/plantations` | `operatorId` (obligatoire), `sectorId?`, `lot?` (nombre), `section?` | `MapPlantation[]` : plantations avec polygone | Les contours viendront de PostGIS (WGS 84, MultiPolygon). Format de géométrie (GeoJSON ?) à fixer. |

## 7bis. Reporting du secteur (`features/reporting/data/sector-report.*`) — ajouté le 27/10/2026
Réservé au chef secteur (les autres profils gardent les rapports mensuels). Le front est en démonstration ; le back devra alimenter ceci depuis les activités remontées par le mobile hors-ligne.

| Route | Rôle |
| --- | --- |
| `GET /reporting/secteur/activites?mois=AAAA-MM` | Activités du secteur du chef secteur, prévues dans le mois (au besoin plusieurs mois pour le graphique : `?du=AAAA-MM&au=AAAA-MM`). Champs : `id`, `user_id`, `categorie` (`VISITE`/`FORMATION`/`RENCONTRE`), `prevue_le`, `realisee_le` (null tant que non réalisée), `anomalie` (`SANS_GEO`/`COURTE`/`HORS_SECTEUR`/`DOUBLON`, nullable). |
| `GET /reporting/secteur/collaborateurs` | Collaborateurs du secteur : `id`, `nom`, `poste`. |
| `GET /reporting/secteur/synchronisation` | `derniere_synchro`, `appareils_total`, `appareils_a_jour`, `appareils_en_retard[{nom, jours}]`. |

Règles appliquées par le front (le back peut les recalculer s'il préfère agréger lui-même) : taux = réalisées / prévues ; À jour ≥ 90 %, Léger retard ≥ 75 %, sinon En retard ; en retard = non réalisée et prévue avant la date du jour ; « à vérifier » = activité portant une anomalie.
**Chef de département** (même écran au niveau secteur, ajouté le 27/10/2026) :

| Route | Rôle |
| --- | --- |
| `GET /reporting/departement/secteurs` | Secteurs de l'opérateur du chef de département : `id`, `code`, `nom`, `chef_secteur`, `collaborateurs`, `plannings{valides, soumis, brouillon}`. |
| `GET /reporting/departement/activites?mois=AAAA-MM` | Mêmes champs que `/reporting/secteur/activites`, plus `secteur_id`. |

Mêmes règles de calcul ; plannings = plannings annuels des collaborateurs de chaque secteur, par statut.

**Administrateur et superviseur** (même écran au niveau opérateur, ajouté le 27/10/2026) :

| Route | Rôle |
| --- | --- |
| `GET /reporting/national/operateurs` | Opérateurs techniques : `id`, `sigle`, `nom`, `secteurs`, `collaborateurs`, `rapport_mensuel` (`TRANSMIS`/`EN_COURS`/`EN_RETARD`), `plannings{valides, soumis, brouillon}`. |
| `GET /reporting/national/activites?mois=AAAA-MM` | Mêmes champs que `/reporting/secteur/activites`, plus `operateur_id`. |
| `GET /reporting/national/analyse?operateurId&du&au` | **Livré le 28/12/2026.** `{from, to, cells[{operatorId, profile, category, planned, done, late}]}` : un groupe par opérateur × poste × famille (voir le document du back). Le front l'appelle sans `operateurId` (année : `du=aaaa-01&au=aaaa-12`, ou un mois). |

Mêmes règles de calcul, sans données de synchronisation (non exposées à l'administrateur ni au superviseur). Le rapport mensuel par opérateur existait déjà dans l'ancien écran ; son origine reste à préciser.

Points ouverts : l'anomalie est-elle calculée par le mobile ou par le back ? seuil de « durée courte » ? règle d'« activité hors secteur » ? un doublon = même collaborateur, même plantation, même jour ? agrégation côté serveur ou liste brute (volumétrie) ?

## 8. Prévu côté front, pas encore appelé
- Historique/traçabilité, reprise de compte, import de contours, permissions fines : écrans pas encore faits (voir « Points ouverts » de `decisions-back.md`).
- Rafraîchissement du jeton : le front ne gère que l'expiration (401 → reconnexion).

## Points ouverts transverses
1. Connexion par e-mail (front) ou par matricule (back) ?
2. Format du corps d'erreur (code métier + message) pour afficher des messages précis, par exemple « planning déjà soumis ».
3. Pagination et recherche serveur (utilisateurs, plantations, notifications).
4. Concurrence : la secrétaire et le collaborateur peuvent modifier le même brouillon ; prévoir un contrôle de version (ETag ou numéro de révision, 409 en cas de conflit).
5. Où vivent les règles de fréquence (voir 3.5).
6. Fréquence de rafraîchissement des notifications (sondage ou temps réel).

## Journal des mises à jour
| Date | Changement |
| --- | --- |
| 26/10/2026 | Création du document à partir de tout ce que le front appelle (auth, paramètres, planning, dashboard, plantations, carte). Ajout des routes `/plannings/collaborateurs/{userId}…` (saisie par la secrétaire, 25/10) et des routes de notifications. Correction côté front : `HttpPlanningApi` ignorait `userId` ; il appelle désormais bien `/plannings/collaborateurs/{userId}` (+ test). |
| 26/10/2026 | Carte : le filtre est ouvert à la secrétaire ; pour CS et SE, `/carte/catalogue` ne doit renvoyer que leur secteur (et `/carte/plantations` refuser tout autre secteur). |
| 26/10/2026 | Paramètres : le chef secteur obtient le menu avec le seul onglet Références > Sections. Nouvelle ressource `/sections`. Le front charge toujours en bloc `/operateurs`, `/contrats`, `/attributions`, `/exercices`, `/utilisateurs`, `/secteurs`, `/lots`, `/sections`, `/activites` à l'ouverture des Paramètres : le chef secteur doit pouvoir lire au minimum ses contrats, attributions, secteurs et lots (ou le front passera à des appels ciblés). |
| 26/10/2026 | Sections : champ `code` remplacé par `name` (nom libre, saisi par le chef secteur, jamais généré) ; plus aucune section préremplie. |
| 26/10/2026 | Plantations : le chef secteur affecte une plantation à une section (`PUT /plantations/{id}/section`) ou en lot via import Excel (`PUT /plantations/affectations`) ; `PlantationDto` gagne `section_id` / `section_nom`. Le back ne crée jamais de plantation depuis l'import : il n'affecte que des plantations existantes. |
| 26/10/2026 | Paramètres > Références du chef secteur : nouvelle ressource `/groupes` (groupe de vulgarisation : lot + section + nom, village et délégué facultatifs, moniteur obligatoire). |
| 27/10/2026 | Planning : suppression des heures. `PlanLine.hours` disparaît (modèle, saisie, import Excel, totaux : seuls restent le nombre d'activités et de jours). Le front n'envoie plus `hours`. |
| 27/10/2026 | Références : l'administrateur n'a plus ni Sections ni Groupes (seulement Secteurs et Lots). Sections et groupes sont réservés au chef secteur. |
| 27/10/2026 | Reporting du secteur (chef secteur, écran 1 Synthèse) : nouvelle section 7bis (routes proposées pour les activités remontées du mobile, collaborateurs, synchronisation) et règles de calcul. |
| 27/10/2026 | Reporting du département (chef de département) : routes `/reporting/departement/secteurs` et `/reporting/departement/activites` ajoutées au §7bis. |
| 27/10/2026 | Reporting national (administrateur, superviseur) : routes `/reporting/national/operateurs` et `/reporting/national/activites` ajoutées au §7bis. |
| 27/10/2026 | Reporting national : suppression de toute donnée de synchronisation des appareils (`/reporting/national/operateurs` ne renvoie plus `appareils_*`, `jours_sans_synchro`, `derniere_synchro`) ; l'état des rapports mensuels (`rapport_mensuel`) est mis en avant. |
| 27/10/2026 | Reporting du département : suppression des données de synchronisation (`/reporting/departement/secteurs` ne renvoie plus `appareils_*`, `jours_sans_synchro`, `derniere_synchro`). La synchronisation des appareils n'est suivie que par le chef secteur. |
| 21/11/2026 | **Invités d'une ligne de planning** : `PlanLine.invitees` (lecture) et `PlanLineInput.inviteeIds` (écriture) au §3, nouvelle sous-section 3.6 (`GET`/`POST /participants`) pour choisir et créer les invités. Droits (V7) : CS, CF, CO, FS, MO et ES ont `CONSULTER_ACTIVITE` et `REALISER_ACTIVITE` (recherche et création) ; la secrétaire SE n'a que la consultation : elle choisit des invités existants mais ne peut pas en créer (le back répond 403, le front affiche le message). |
| 25/11/2026 | **Plantations dans SysDE** (V24 du back) : le menu Plantations crée, modifie, supprime et importe (voir §6) ; `PlantationStage` gagne `DETRUITE` ; l'import Excel d'affectations et son modèle disparaissent ; la visite du planning choisit une plantation dans une liste (`plantationRef` = identifiant, `plantationName` = nom). |
| 27/11/2026 | **Onglet Réalisation** du Planning : `GET /realisations/suivi` et `/realisations/suivi/equipe` (§3.7), livrées par le back. |
| 28/11/2026 | **Logo des opérateurs** : zone de chargement dans Paramètres > Opérateurs (`data/operator-logo.api.ts`, `tabs/operator-logo.field.ts`). |
| 22/12/2026 | Sections : moniteur et villages portés par la section (`Section.monitorId`, `villages`) ; groupes de vulgarisation : moniteur hérité de la section, village pris dans la section ; écran Références > Sections du chef secteur refait (recherche, regroupement par lot ou moniteur, villages, groupes, plantations). |
| 23/12/2026 | Plantations : périmètre d'un technicien limité aux lots de son affectation (liste et fiche) ; sélecteur de lot sur la page Plantations pour tous sauf administrateur et superviseur. |
| 23/12/2026 | Reporting du contrôleur de saignée : menu Reporting ouvert au CF, même page que le chef secteur (postes CF et FS de ses lots, filtre Lot) ; `TechnicianTracking.lots`. |
| 27/12/2026 | Reporting du contrôleur ordinaire : menu Reporting ouvert au CO, même page que le chef secteur (postes CO et MO de ses sections, titre « Reporting de la section »). |
| 27/12/2026 | Plantations du contrôleur ordinaire et du moniteur : seules celles de leurs sections (`GET /plantations`, `GET /plantations/{id}`), liste « Section » en haut à droite de la page. |
| 27/12/2026 | Onglet Planning › Réalisation retiré du front : aucun endpoint ne change (le suivi sert le Reporting). |
| 28/12/2026 | Reporting national (administrateur) calqué sur celui du contrôleur ordinaire : filtres Période / Opérateur / Poste, 4 chiffres, cartes par famille, tableau par opérateur et détail ; nouvel appel `GET /reporting/national/analyse`. Le bandeau « rapports mensuels » et le graphique « Taux par opérateur » disparaissent. |
| 28/12/2026 | Reporting national : `/reporting/national/synthese`, `/operateurs` et `/analyse` comptent désormais le chef secteur (CS) ; dashboard administrateur et reporting concordent. |
