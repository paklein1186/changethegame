# Structure des quêtes et visibilité, pour troistiers.space

Réponse de ChangeTheGame (CTG) au process des chantiers du 8/12/2026, qui remplace le message du 4/12 :

- une information vit dans une seule base ;
- 3TS ne garde que `ctg_quest_id` et lit le reste par le MCP ;
- aucune quête n'est créée automatiquement ;
- le Pilote lit sans écrire.

Ce document répond à la première question ouverte (la structure d'une quête et la visibilité de chaque champ). Il propose deux options chiffrées pour la visibilité. **Rien n'est codé avant la décision de PA.**

État de la production vérifié le 8/12 par des lectures anonymes, sans aucune écriture.

## 1. Prérequis

| Prérequis | État en production |
|---|---|
| PR 15 : salons, messages, réponses, pièces jointes | **Appliquée** (copie Lovable `0008`, 23/11). Un anonyme lit 0 salon. |
| PR 16 : décisions et votes | **Appliquée** (copie `0009`, 23/11). Un anonyme lit 0 décision. |
| Accès aux quêtes appliqué par la base | **Actif** : `quest_access_enforced()` renvoie `true`. |
| Flux public des quêtes (`site-feed`) | **Corrigé dans le code depuis le 3/12** (étape 0, copie `0052`) : le flux ne montre que les quêtes ouvertes à tous, sans brouillon. À confirmer par Lovable : `site-feed`, `website-feed` et `public-website` ont-elles été redéployées depuis ? |

Restent trois fuites, à corriger avant qu'une quête porte des réunions ou des liens non publics :

1. **Réunions** (`rituals`) : la politique « Anyone can view rituals » laisse lire à un anonyme la réunion d'une quête qu'il ne voit pas (1 cas constaté).
2. **Territoires des quêtes** (`quest_territories`) : sans règle d'accès. Un anonyme voit à quel territoire sont reliées 4 quêtes qu'il ne voit pas, ce qui révèle aussi qu'elles existent.
3. **Codes de site** (`site_codes`) : 3 codes lisibles par un anonyme. L'impact est faible depuis le correctif des flux, qui ne montrent plus que du public, mais ces codes devraient rester entre les mains de leurs propriétaires.

Les sous-tâches, besoins, nouvelles, participants et contributions suivent bien l'accès de la quête.

## 2. Ce qu'est une quête dans CTG

Une quête est une ligne de `quests` (sa **face**), à laquelle sont rattachés des **objets** dans d'autres tables. La base décide de ce que voit chacun avec `quest_access_level(quête, personne)`, qui renvoie l'un de ces trois niveaux :

- `none` : rien ;
- `teaser` : la face ;
- `full` : le contenu.

### 2.1 La face (`quests`)

| Groupe | Champs | Visibilité aujourd'hui |
|---|---|---|
| Identité | `title`, `description`, `cover_image_url`, `status`, `quest_nature`, `created_at`, `closed_at`, `guild_id`, `company_id`, `owner_type`/`owner_id`, `created_by_user_id` | Toute la ligne se lit au niveau `teaser` ou mieux |
| Accès | `access_mode` (`inherit`, `public`, `members`, `selected`, `hidden`), `access_min_level` (N2/N3), `access_plans`, `access_role_ids`, `class_id`, `is_draft` | Idem |
| Exposition web | `public_visibility`, `web_visibility_override`, `web_tags`, `web_scopes`, `featured_order`, `universe_visibility` | Idem ; ce que les flux de site montrent |
| Économie | `reward_xp`, `credit_reward`, `credit_budget`, `coin_budget`, `ctg_budget`, budgets de mission, `funding_goal_credits`, `allow_fundraising`, champs de séquestre, `pie_*`, `price_*` | Idem. Ces champs n'ont pas à être lus par 3TS |
| Générés | `ai_summary`, `features_config` | Idem |

**Limite à connaître** : la base protège des *lignes*, pas des *colonnes*. Quiconque voit la face voit toute la ligne, `description` comprise. Rendre un champ de la face plus discret que le titre demande de le sortir de la ligne (voir les options).

### 2.2 Les objets d'une quête

| Objet | Table | Visibilité propre aujourd'hui |
|---|---|---|
| Sous-tâches | `quest_subtasks` | Oui : `visibility` = `ouverte` (la face), `interne` (équipe), vide (le contenu) |
| Besoins | `quest_needs` | Oui : `is_public` (la face), sinon le contenu |
| Nouvelles (mises à jour) | `quest_updates` | Oui : `visibility` = `PUBLIC` (dès le suivi), sinon le contenu ; brouillons à l'auteur |
| Fils de discussion | `discussion_rooms` (portée quête) et `feed_posts` | Oui : audience par salon et par message (PR 15), plafonnée au contenu de la quête |
| Décisions et votes | `decision_polls` | Oui : audience de lecture et de vote (PR 16) |
| Commentaires (un seul fil, sur la quête) | `comments` | Non : le contenu |
| Fichiers | `attachments` | Non : le contenu |
| Participants (le registre) | `quest_participants` (`access_level` suivi, contributeur, equipe, lead ; `ends_at`) | Non : le contenu |
| Partenaires, lieu concerné, financeurs | `guild_entity_links` avec `quest_id` | Non : le contenu, une fois le lien validé par l'entité |
| Territoires | `quest_territories` | **Aucune règle** (fuite 2 ci-dessus) |
| Hôtes, affiliations | `quest_hosts`, `quest_affiliations` | Aucune fuite constatée (règles à relire) |
| Réunions | `rituals` avec `quest_id` | **Aucune règle** (fuite 1 ci-dessus) |
| Levée de fonds | `quest_campaigns`, `quest_funding_contributions` | Un anonyme n'en lit aucune (règles à relire avant usage) |
| Contributions (heures) | `contribution_logs` | Le contenu |
| Lien vers un outil externe | `quest_external_links` (quête), `external_source`/`external_ref` (sous-tâche) | Serveur seulement |

## 3. Les quatre niveaux demandés

| Niveau demandé | Qui voit | Équivalent CTG aujourd'hui |
|---|---|---|
| **publique** | tout le monde, même sans compte | quête `public` |
| **guilde** | membres de la guilde au niveau minimum de la quête (N2 ou N3) | la face d'une quête `members` |
| **membres de la quête** | les personnes inscrites au registre | le contenu (contributeur ou plus) |
| **fermée** | l'équipe et les responsables, plus les admins de la guilde (la coordination) | quête `hidden`, ou objet `interne` |

Ces quatre niveaux existent déjà pour la quête entière. Ce qui manque, c'est de les poser objet par objet avec un seul vocabulaire, au lieu des trois réglages actuels (`ouverte`/`interne`, `is_public`, `PUBLIC`).

## 4. Option (a) : une visibilité par objet

Chaque objet porte un réglage `visibilite` à quatre valeurs, `publique`, `guilde`, `quete` ou `fermee`, qui reprend par défaut le niveau de la quête. Une seule fonction de la base, `quest_object_visible(quête, visibilite, personne)`, décide pour tous les objets. Les politiques restrictives actuelles l'appellent au lieu de leurs trois règles.

**Objets couverts** : présentation détaillée, besoins, nouvelles, sous-tâches, partenaires, fichiers, réunions, fils de discussion. Les décisions gardent leurs audiences de guilde.

**La description.** `quests.description` reste la présentation, visible par qui voit la face. Un objet **« présentation détaillée »** (nouvelle table `quest_sections`) porte le texte qui doit rester plus discret. On peut en créer plusieurs, chacune avec sa visibilité.

**Règle de plafond proposée** : un objet n'est jamais plus visible que la face de sa quête. Un besoin `publique` sur une quête réservée à la guilde reste lu par la guilde seulement. La partie publique d'un chantier sensible est tenue par 3TS (« À publier »), pas par CTG.

**Coût estimé : 3 PR, soit environ une semaine de sessions**, plus l'application des migrations par Lovable :

1. Base et tests (2 jours) : la colonne `visibilite` sur les objets, avec reprise des trois réglages actuels ; `quest_sections` ; la fonction unique ; les règles des réunions et des territoires ; les tests SQL.
2. Écrans (2 jours) : un seul sélecteur de visibilité, repris sur les besoins, nouvelles, sous-tâches, partenaires, fichiers, réunions et sections.
3. MCP et documentation (1 jour) : la visibilité lue et écrite par le MCP.

**Risque faible** : le mécanisme existe déjà objet par objet ; on unifie et on complète.

## 5. Option (b) : une visibilité champ par champ

Chaque champ (titre, description, échéance d'une tâche, personnes assignées, montant d'un besoin…) porte sa propre visibilité.

La base ne sait pas cacher une colonne pour certaines lignes seulement. Il faut donc choisir entre deux solutions :

- **ranger les champs de contenu dans une table clé-valeur** (`quest_field_values`, une ligne par champ et par visibilité) ;
- **ou retirer la lecture directe des tables** et tout lire par des fonctions qui masquent les champs.

Dans les deux cas, il faut réécrire chaque lecteur, sous peine de fuite (un lecteur oublié) ou de panne (une lecture refusée) :

- environ 124 lectures de `quests` dans l'application et 77 dans les fonctions serveur, plus celles des sous-tâches et des besoins ;
- les copies de contenu : index de recherche, traductions champ par champ (`content_translations`), digests, aperçus de partage, Pi et les agents.

**Coût estimé : 10 à 15 PR, soit 4 à 6 semaines de sessions**, avec une longue traîne de corrections. Les réglages deviennent aussi lourds à tenir pour un référent : 4 niveaux pour chaque champ de chaque objet.

## 6. Recommandation

**L'option (a).** Elle couvre le besoin exprimé dans le document « Pont Pilote, site et ChangeTheGame », coûte environ un quart de (b) et ne touche pas aux lecteurs existants.

Le seul cas que (b) traiterait mieux, un champ discret sur une face visible, se règle en (a) par une présentation détaillée à part. La partie publique d'un chantier est de toute façon tenue par 3TS.

## 7. Ce qui suit la décision (rien n'est codé)

1. **MCP en lecture pour le lancement.** Le MCP de guilde (`guild-mcp`) lit déjà les quêtes avec une clé de la guilde. À faire :
   - une liste paginée par curseur, avec participants et niveaux, sous-tâches, besoins, territoires, affiliations et entités liées ;
   - corriger `get_quest_detail`, dont les nouvelles reviennent vides (colonne `author_user_id` au lieu de `author_id`).
2. **Clé en lecture seule pour le Pilote.** Elle existe déjà : depuis le 3/12, une clé MCP de guilde est en lecture seule par défaut (Réglages de la guilde → Clés MCP). Elle ne peut ni écrire, ni donner d'XP, ni donner de $CTG (droit séparé `economy`). Elle lit toutes les quêtes de la guilde, fermées comprises, ce qui correspond au périmètre de la coordination. Préférer l'en-tête à `?key=`, que les journaux peuvent garder.
3. **Écriture au nom de la personne.** Par le MCP personnel (`mcp`, connexion OAuth de la personne, règles de la base appliquées), jamais par une clé de guilde, qui écrit au nom de la personne qui l'a créée. Outils prévus :
   - créer une quête dans une guilde avec ses visibilités ;
   - ajouter ou retirer des membres (`set_quest_register_entry`, avec avis avant la première apparition ; le retrait est respecté par `quest_register_optouts`) ;
   - mettre à jour les champs ;
   - gérer les sous-tâches et les besoins ;
   - achever la quête (`close_quest`).
4. **Déplacement des tâches.** L'origine tient dans les colonnes `external_source` (`pilote` ou `3ts`) et `external_ref` (identifiant d'origine). L'index unique existant (`quest_id`, `external_source`, `external_ref`) empêche les doublons quand l'appel est rejoué.
5. **Contrôle de version.** La mise à jour d'une sous-tâche reçoit le `updated_at` lu au moment de la proposition. Ce champ est déjà tenu par un déclencheur. Si la valeur a changé, l'appel échoue avec le code `stale`, et 3TS marque la proposition « périmée ».

### Le chemin d'une tâche (décisions de PA du 8/12)

- **Avant la quête** : une tâche repérée par le Pilote est proposée au référent ; validée, elle devient une « prochaine action » du chantier dans 3TS. Elle n'apparaît **pas** dans ChangeTheGame, ni dans l'onglet Travail des parties prenantes : des tâches qui engagent plusieurs personnes sont le signe qu'il faut activer la quête.
- **À l'activation** : les tâches non faites sont déplacées une seule fois dans la quête (porteurs, échéance, estimation, origine). Leurs porteurs les retrouvent dans leur onglet Travail.
- **Ensuite** : une tâche repérée par le Pilote est proposée au référent, qui la valide ; elle est écrite dans la quête en son nom (contrôle de version : périmée si la tâche a changé entre-temps). Aucune recopie continue.

## 8. Ce que le 8/12 rend caduc

Ces éléments, construits pour le message du 4/12, contredisent le process du 8/12 :

- **`guild-quest-sync`, actions `create_auto`, `tasks_push`, `register_push`.** Elles créent des quêtes à la publication d'un projet et synchronisent tâches et registre depuis la base 3TS. Proposition : les retirer et garder la lecture (`guild_quests`, `changes`) le temps du lancement. Le refus de clé du site en cours (401) n'aurait alors plus d'objet pour les écritures.
- **Classes de la guilde Trois-Tiers.** Quatre classes sont posées (`missions`, `projet_structurant`, `groupe_de_travail`, `socle`). Le mécanisme reste générique pour les autres guildes. Pour Trois-Tiers, un admin peut les retirer (archivage) ; les quêtes déjà classées gardent leur classe tant qu'on ne leur donne pas un mode propre.

## 9. Questions pour PA

1. Option (a) ou (b) ?
2. « Membres de la quête » : tout le registre, suivi compris, ou à partir de contributeur ?
3. La règle de plafond : un objet jamais plus visible que la face de sa quête, d'accord ?
4. Retirer `create_auto`, `tasks_push` et `register_push`, et archiver les classes de Trois-Tiers ?
5. Corriger tout de suite les trois fuites (réunions, territoires, codes de site), dans une PR séparée ?
