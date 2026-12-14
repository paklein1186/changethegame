# Quêtes de la guilde pour troistiers.space (fonction `guild-quests`)

```
GET /functions/v1/guild-quests?guild_id=4964c699-4684-43a9-b508-cee21c77e24e
Authorization: Bearer <jeton de la personne>   (facultatif)
```

- **Sans jeton** (page publique « Projets » du site) : quêtes de la guilde, propres ou affiliées, publiées, non
  supprimées, réglées sur **Public** dans « Web visibility », non masquées, **et ouvertes à tous** (accès
  « Transparence complète »). Champs : titre, description, nature, statut, image, adresse du site (`website_url`),
  étiquettes, dates, lien vers la quête. Jamais de budget, de cagnotte, de récompense ni de personne.
- **Avec le jeton d'une personne connectée** (membre, accompagnant…) : `mode: "member"`. Les quêtes publiées et non
  masquées que **cette personne** peut voir selon les règles d'accès de changethegame, même si elles ne sont pas
  exposées sur le web. Chaque quête porte `access` :
  - `"full"` : la personne voit tout (mêmes champs que le mode public) ;
  - `"teaser"` : elle ne voit que la fiche (titre, résumé, nature, statut, image, étiquettes) ; afficher un bouton
    « Demander l'accès » vers `request_access_url` (page de la quête sur changethegame, demande ouverte). Les admins
    de la quête y sont prévenus, accordent ou refusent, et peuvent retirer l'accès plus tard.
  Une quête que la personne ne doit pas voir n'est pas renvoyée. Le site n'a aucune règle à refaire : c'est
  changethegame qui décide, à chaque appel (réponse `private, no-store`).
- **Avec le jeton d'un·e admin de la guilde** (liaison à la main sur le site) : toutes les quêtes non supprimées,
  brouillons et quêtes privées compris, avec leurs réglages de visibilité et d'accès (`access_mode`). Les admins des
  entités qui administrent la guilde sont admins aussi.

Qui voit une quête suit le contrat commun avec le site (troistiers-site, `docs/quetes/visibilite.md`) :
`public` (tout le monde voit tout) ou `members` à partir d'un niveau, **N2** (adhésion active) ou **N3** (rôles ou
formules de membrane, selon la table N3 de la guilde) : ce niveau voit la **fiche**, le **contenu** reste à l'équipe
de la quête (participants, accès personnels) et à ses admins. Réglages sur changethegame : Paramètres de la guilde →
« Quest Access & Co-admins » (réglage par défaut et table N3), Paramètres de la quête → onglet **Access** (s'écarter
du défaut, demandes, accès personnels avec date de fin facultative).

Pour qu'une quête apparaisse sur le site : Paramètres de la quête → onglet Web → **Public**.

Le filtre est fait côté serveur ; la base applique les mêmes règles d'accès (politiques sur les quêtes et leur contenu).
Remarque : `site-feed` n'expose ni brouillon ni quête réservée, mais suit les réglages d'exposition du site et non
« Public » ; préférer `guild-quests` pour Trois-Tiers.

# Publication automatique depuis troistiers.space (fonction `guild-quest-sync`, palier 2)

Le site publie la face publique d'un projet en quête de la guilde, puis la tient à jour.

- **Création** (activation explicite d'un chantier, process du 8/12) : clé du site (`X-Site-Key`) + jeton CTG de la
  personne qui active : un·e admin de la guilde (coordination), ou le ou la référent·e du chantier, avec
  `"referent": true`. Le site l'atteste : ses référents sont validés par la coordination, donc CTG ne demande pas de
  seconde validation, seulement un lien avec la guilde (refus `coordination_ou_referent`, 403). Le ou la référent·e
  entre au registre comme lead ; la réponse porte `active_par` (`coordination` ou `referent`). La quête est créée au
  nom de cette personne, dans la guilde, publique, et reliée au projet dans `quest_external_links` (un projet = une quête :
  une seconde publication renvoie la même quête). Seule une face publique peut être publiée.
- **Mises à jour** : clé du site seule, et seulement sur la quête que la fonction a reliée au projet, dans la guilde.
  Champs touchés : titre, description (résumé validé + besoins publics), nature, statut, adresse de la fiche,
  étiquettes, visibilité (une face qui n'est plus publique retire la quête des sites). Jamais budget, personnes,
  récompenses ni autre réglage.
- **Retrait** : clé du site seule ; si la face du projet n'est plus publique, la quête repasse en brouillon privé, sans
  qu'aucun contenu du projet soit envoyé. Une face redevenue publique la remet en ligne.

**Adresse de retour.** Chaque création ou mise à jour porte `face.lien_retour`, dont l'origine doit être dans
`SITE_SYNC_ORIGINS` (avec ou sans `www.`, le reste exact : schéma, domaine, port). Sinon la fonction répond 422
`invalid_face` « adresse de retour hors du site » et rien n'est publié, alors que la lecture (`guild_quests`,
`changes`) continue de marcher : c'est le signe à chercher si les quêtes de CTG s'affichent sur le site mais pas
l'inverse.

**Fermée par défaut.** Elle ne s'ouvre qu'avec trois secrets Supabase (à poser après la convention
Trois-Tiers × ChangeTheGame) :

| Secret | Valeur |
| --- | --- |
| `SITE_SYNC_KEY` | clé longue (32 caractères au moins), la même que `CTG_SITE_SYNC_KEY` dans le `.env` du site |
| `SITE_SYNC_GUILD_ID` | `4964c699-4684-43a9-b508-cee21c77e24e` |
| `SITE_SYNC_ORIGINS` | `https://www.troistiers.space,https://troistiers.space` (et `http://localhost:4321` pour les essais) |

## Publication et accès propres (`guild-quest-sync`, `guild-member-profile`)

- `guild-quest-sync` accepte `"visibilite": {"mode": "public"}` ou `{"mode": "membres", "niveau_minimum": "N2" | "N3"}`.
  Chaque réponse porte `visibilite_appliquee_par_la_base`, **mesuré** dans la base à chaque appel (la politique
  restrictive sur les quêtes existe et est active). Tant qu'il est faux, `membres` est refusé (422
  `visibility_not_enforced`). `{"action": "status"}` lit cet état sans rien publier.
- `guild-member-profile` renvoie `acces_quetes` : `[{quest_id, niveau, accorde_par, accorde_le, expire_le}]` pour les
  quêtes reliées à un projet (`quest_external_links`, source `trois-tiers` par défaut, `?source=` sinon).
  `lecture` = accès personnel, `equipe` = participant, `admin` = co-admin de la quête (ADMIN, OWNER, HOST, CO_HOST) ;
  les admins hérités de la guilde n'y figurent pas. `accorde_par` est vide pour l'équipe (non enregistré).
  `null` si la base n'est pas encore à jour, `[]` si aucun accès.
- Test du contrat (quatre personnes lisent la même quête dans la base) : `supabase/tests/quest_access_levels.sql`,
  dans une transaction annulée :
  `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_access_levels.sql`.

## Nouvelles de quête depuis le site (palier 2, B3)

`guild-quest-sync` `{ "action": "news", "projet_id", "quest_id", "nouvelle": { "id", "titre", "texte" }, "auteur"? }`,
clé du site seule : publie une nouvelle (`quest_updates`, `posted_as_label` « Trois-Tiers ») sur une quête reliée au
projet. Une même nouvelle du site (`id`) n'est publiée qu'une fois (`quest_update_external_links`). Auteur : la personne
qui l'a validée sur le site si elle est membre de la guilde, sinon la personne qui a créé la quête. La nouvelle suit les
règles d'accès de la quête (contenu à l'équipe pour une quête réservée). Typiquement : un changement d'étape du projet,
dont le référent a validé le texte sur le site.

## Besoins et propositions d'aide depuis le site (palier 2, B4)

Toujours par `guild-quest-sync`, clé du site seule, sur une quête reliée au projet :

- `needs` : besoins de la quête (avec l'identifiant du site quand il y en a un) et nombre de propositions en attente.
- `needs_push` `{ besoins: [{ id, need_id?, titre, description, categorie, statut, supprime? }], auteur? }` : écrit les
  besoins retenus par le site. Un besoin né ici et repris par le site garde le même `quest_needs` (lien posé à ce moment).
  Un besoin retiré sur le site est fermé (`CLOSED`), jamais effacé. Lien : `quest_need_external_links`.
- `proposals` : propositions d'aide en attente, lues en direct pour le référent (nom et identifiant de profil, jamais
  d'e-mail ; le site ne les enregistre pas, il ne garde qu'un compteur).
- `proposal_decide` `{ proposal_id, decision: "accept" | "reject", auteur? }` : accepte ou refuse par la fonction de
  la base `decide_quest_proposal`, **la même que l'écran de la quête** : statut, crédits demandés versés (QUEST_REWARD),
  XP et notification d'un bloc. Les euros demandés ne sont pas versés par la plateforme : la personne est prévenue
  qu'ils se règlent directement avec l'équipe.

`decide_quest_proposal` corrige aussi l'écran de la quête, qui versait les crédits avec un type refusé par la base
(« EARNED_ACTION ») : la proposition passait acceptée sans versement. Peuvent décider : la personne qui a créé la
quête, un·e admin de la guilde hôte, un·e admin de la plateforme, ou le serveur (clé service_role).

Un besoin peut naître des deux côtés ; c'est le site qui fusionne (la dernière modification l'emporte).

## Discussion de la quête depuis le site (palier 2 : un seul fil de commentaires)

`quest-comments` (POST) : `{ action: "list" | "post", guild_id, quest_id, contenu?, parent_id? }`, avec le jeton de la
personne (facultatif pour lire, obligatoire pour écrire). Le fil est celui de la quête (`comments`, cible `QUEST`) :
le site le lit en direct et poste au nom de la personne ; il ne garde rien. Les règles d'accès de la base s'appliquent.

Migration `20261128170000_quest_comments_access.sql` : les commentaires d'une quête, de ses actualités et de ses
propositions demandent désormais l'accès complet à la quête, en lecture comme en écriture (ils étaient lisibles par
tout le monde, même pour une quête réservée).

## Quêtes nées sur ChangeTheGame : file « à classer » du site (palier 2, B5)

`guild-quest-sync` `{ "action": "guild_quests" }`, clé du site seule, lecture seule : toutes les quêtes de la guilde
(brouillons compris, champs d'administration) avec `projet_id`, le projet du site auquel chacune est reliée par la
publication automatique. Le site range les autres dans sa file « à classer » : la coordination les relie à un projet,
les accueille comme projet ou les écarte. Rien n'est adopté sans décision, et aucune quête n'est jamais recréée.

## Quêtes proposées par un membre depuis son assistant IA (décision de PA du 11/12)

Un membre de la guilde (niveau 2 ou plus) peut proposer une quête depuis son assistant IA (outil MCP
`propose_quest_to_guild`, fonction `propose_guild_quest`) sans passer par le Pilote. Rien n'est créé : la proposition
arrive dans « À traiter » de la coordination (admins de la guilde) et dans Réglages › Quêtes proposées. La coordination
l'active (`decide_guild_quest_proposal`, `accept`) : la quête naît dans la guilde au nom de la personne qui l'a
proposée, qui en devient lead. Ou elle la refuse, avec un message facultatif. C'est une activation explicite par la
coordination, comme sur le site ; la quête fait foi ensuite. Elle n'est reliée à aucun projet du site : elle apparaît
dans la file « à classer » (`guild_quests`), où la coordination la relie à un projet ou l'accueille comme projet. Le
Pilote et l'activation depuis troistiers.space restent possibles, sans changement.

Seule exception (décision de PA du 15/12) : une personne qui administre déjà la guilde visée ne valide pas une seconde
fois sa propre proposition. `propose_guild_quest` active alors la quête tout de suite (proposition marquée activée,
avec elle comme décideuse, sans prévenir les autres admins). Un membre de Trois-Tiers qui n'en est pas admin attend
toujours la décision de la coordination.

## Création automatique : retirée (process des chantiers du 8/12)

`create_auto` répond **410 `action_retiree`**. Une quête ne naît plus automatiquement : elle naît d'une activation
explicite sur troistiers.space, par le référent d'un chantier qualifié ou par la coordination, avec un cadre publié, au
nom de la personne qui active. Les quêtes déjà créées par `create_auto` restent reliées à leur projet.

## Salle d'attente des missions semi-sensibles (décisions de PA du 28/11)

Les missions semi-sensibles existantes sont considérées comme validées par la coordination (PA), avec retour en arrière
possible. Depuis le retrait de `create_auto` (8/12), plus aucune mission n'y arrive automatiquement ; celles qui y sont
encore se décident comme avant. Une mission semi-sensible du site, du temps de `create_auto` :
- arrivait par `create_auto` avec `visibilite: { mode: "membres", … }` et `en_attente: true` : la quête est créée en
  **brouillon**, réservée aux membres selon son niveau, marquée `pending_validation` (`quest_external_links`) ; les admins
  de la guilde reçoivent une notification « Mission à valider » ;
- apparaît dans l'onglet **Travail** de la guilde, section « Missions en attente de validation » (admins seulement,
  `guild_pending_site_quests`), avec Valider (la quête est publiée) ou Garder privée (`decide_site_quest`) ;
- peut aussi être décidée sur troistiers.space : `update` avec `validee: true` (publiée, sortie de l'attente) ou
  `withdraw` avec `prive: true` (reste brouillon, sortie de l'attente). Le site relit la décision prise ici
  (`guild_quests` renvoie `en_attente` et `decision`).
Une quête en attente n'est jamais republiée par une mise à jour du site tant qu'elle n'est pas validée.

## Registre et tâches (process des chantiers du 8/12, remplace le 4/12)

Une fois la quête activée, **c'est elle qui fait foi** : ce qui est fait sur ChangeTheGame n'est jamais écrasé par la
base Trois-Tiers. Toujours par `guild-quest-sync`, clé du site seule, sur une quête reliée au projet.

- `visibilite: { mode: "equipe" }` (création, `update`) : quête **réservée à l'équipe**, invisible hors du registre
  (équipe, lead) et des admins. Comme « membres », refusée tant que la base n'applique pas l'accès.
- `classe` : plus aucune classe n'est imposée depuis le 8/12 ; `register_push` l'ignore.
- `register_push` `{ personnes: [{ profil_id, niveau: "suivi" | "contributeur" | "equipe" | "lead" | null, fin? }] }` :
  **ajout seul**. Une partie prenante ajoutée sur le site entre dans la quête avec ce niveau. Une personne déjà inscrite
  garde le sien (`deja_inscrit`), `niveau: null` ne retire personne (`ignore` : la coordination décide sur CTG). Jamais
  réinscrit : qui a quitté la quête elle-même (`retire_par_la_personne`) ou n'a aucun lien avec la guilde
  (`hors_guilde`). Niveaux : suivi = la face ; contributeur = le contenu ; équipe = les tâches internes ; lead =
  responsable. Trois mois de lecture après la clôture, sans écriture.
  Intention et cadre accepté : voir « Intention et cadre accepté des membres » plus bas.
- `tasks_push` `{ taches: [{ id, titre, description?, sous_taches?: [string | { titre, faite }], statut?, visibilite:
  "interne" | "ouverte", ordre?, echeance?, estimation_minutes?, assignes?: [profil_id] }] }` : **déménagement**, à
  l'activation. Une tâche absente de la quête est créée et reliée à son `id` dans la base (`creee`) ; une tâche déjà
  dans la quête n'est jamais modifiée ni supprimée (`deja_dans_la_quete`), donc l'appel se rejoue sans doublon.
  `supprime` est ignoré. Les changements suivants sont proposés au référent, qui les valide et les écrit au nom de la
  personne (MCP, avec contrôle de version).
- `needs_push` marque les besoins envoyés **publics** : ils se voient sur la face d'une quête réservée.
- `changes` `{ depuis, projet_id?, quest_id? }` : ce qui a changé depuis une date (92 jours au plus), pour toutes les
  quêtes reliées de la guilde ou pour une seule. Par quête : tâches prises ou cochées sur CTG (pas celles que le site
  vient d'écrire), heures déclarées, décisions, nouvelles, messages et réponses (extraits de 500 caractères), avec nom
  et identifiant de profil, jamais d'e-mail. Chaque élément porte `niveau` (`suivi`, `contributeur`, `equipe`, `lead`) :
  le résumé hebdomadaire n'en montre à chacun que ce que son niveau permet.

Sur CTG, prendre une tâche ouverte (`take_quest_task`) et y déclarer des heures (`log_task_hours`) passent par la base ;
les heures entrent dans le suivi des contributions, en attente de validation. Prendre une tâche n'inscrit pas au registre.

## Cadre pour rejoindre (décisions de PA du 8/12, option B)

Le site tient le cadre avant la quête ; à l'activation, il le verse **une seule fois** ; ensuite le cadre vit sur
ChangeTheGame. Le cadre sert à entrer ; le contrat de quête (`quest_contracts`) vient ensuite, pour partager de l'argent
ou de la valeur, et part de l'intention et des modalités du cadre.

Base (migration `20261230090000_quest_cadre.sql`, test `supabase/tests/quest_cadre_rls.sql`) :

- `quest_cadres` : une ligne par version (`version`, `intention` ≤ 2000, `modalites`, `pressenties`, `published_at`,
  `source` = `ctg` ou `site`). Une version publiée ne change plus ; une nouvelle dépasse toujours la dernière.
  `modalites` n'accepte que les rubriques du site : `reunions` (aucune, ponctuelles, regulieres), `reunions_note`,
  `enveloppe` (absente, prevue), `attentes`, `confidentialite_niveau` (ouverte, interne, intime), `confidentialite`,
  `type_groupe` (transparent, semi_transparent, ferme), `qui_peut_entrer`, `duree`, `sortie` ; textes de 2000
  caractères au plus. Une clé inconnue est refusée.
- `quests.entry_mode` : `ouvert` (membre dès le cadre validé), `sous_validation` (le référent accepte ou refuse),
  `ferme` (invitations seulement). Vide : comme avant (publique : ouverte ; sinon sur demande).
- Registre (`quest_participants`) : `intention` (300 caractères au plus, vérifiés par la base, affichée sous le nom),
  `can_edit` (édition par défaut ; lecture si le référent le décide), `cadre_version` et `cadre_accepted_at`,
  `edit_waiver_version` (édition rendue par le référent pour une version pas encore acceptée).
- Lecture seule : un membre qui n'a pas accepté le cadre en vigueur, ou que le référent a mis en lecture, n'écrit plus
  rien (messages, réponses, décisions, votes, salons, tâches, heures) ; `quest_accepts_writes` le vérifie.
- Administration : référent ou lead de la quête, coordination (admins de la guilde), personne d'autre.

Fonctions (au nom de la personne connectée, donc par le MCP pour le site) :

| Fonction | Qui | Effet |
|---|---|---|
| `quest_cadre(quest)` | qui voit la face | mode d'entrée, cadre en vigueur (personnes pressenties pour le contenu seulement), situation de la personne |
| `join_quest(quest, version, intention)` | qui voit la face | ouvert : membre (contributeur) ; sous validation : demande ; fermé : refus. `version` = la version en vigueur, sinon « Cadre périmé » |
| `accept_quest_cadre(quest, version)` | membre | accepte la version en vigueur |
| `set_quest_intention(quest, intention)` | membre | change son intention |
| `publish_quest_cadre(quest, intention, modalites, pressenties, version_de_base)` | référent, coordination | nouvelle version ; « Cadre périmé » si une autre est sortie entre-temps ; membres prévenus |
| `set_quest_entry_mode(quest, mode)` | référent, coordination | règle le mode d'entrée |
| `decide_quest_join(demande, accepter)` | référent, coordination | accepte (contributeur, avec l'intention et la version de la demande) ou refuse |
| `set_quest_member_edit(quest, personne, edition)` | référent, coordination | édition ou lecture ; rendre l'édition vaut pour la version en vigueur |
| `quest_cadre_members(quest)` | référent, coordination | membres, version acceptée, lecture seule : la liste du tableau de coordination |

### Activation : cadre, contrat en brouillon, entités et territoires (`guild-quest-sync`)

Contrat retenu pour les points 1 et 4 du site (9/12). Tout passe par `create` (au nom de la personne qui active).
Pour une quête activée avant, `cadre_push` et `liens_push` font de même (clé du site seule, `projet_id` et
`quest_id` d'une quête reliée).

```json
{ "action": "create", "projet_id": "…", "referent": true,
  "face": { "titre": "…", "…": "…",
            "territoires": ["<id de territories>"],
            "entites": [{ "type": "GUILD" | "COMPANY", "id": "<id CTG>", "role": "lieu_concerne" | "partenaire" | "financeur" | "commanditaire" }] },
  "cadre": { "version": 1, "intention": "…", "personnes_pressenties": ["…"], "publie_le": "2026-12-08T18:00:00Z",
             "modalites": { "reunions": "regulieres", "reunions_note": "…", "enveloppe": "prevue", "attentes": "…",
                            "confidentialite_niveau": "interne", "confidentialite": "…", "type_groupe": "semi_transparent",
                            "qui_peut_entrer": "…", "duree": "…", "sortie": "…", "mode_entree": "sous_validation" } } }
```

**Cadre**
- `version` (1 par défaut), `publie_le` (maintenant par défaut), `pressenties` ou `personnes_pressenties`
  (100 noms au plus). `mode_entree` dans `modalites` ou à côté du cadre.
- Rubriques de `modalites` : exactement celles listées ci-dessus (celles de la migration du site
  `cadre_modalites`), textes de 2000 caractères au plus ; une rubrique inconnue est refusée.
- Une ligne `quest_cadres` avec `source = 'site'`, la version et la date du site, et la personne qui active.
- **Une seule fois** : si la quête a déjà un cadre, rien ne change (`cadre.etat = "deja_verse"`), mode compris.
  Ensuite tout se règle sur CTG ; les versions suivantes y sont publiées et continuent la numérotation.

**Contrat en brouillon** (décision de PA : le cadre est l'antichambre du contrat)
- Avec le cadre versé, un `quest_contracts` en `draft`, au nom de la personne qui active (avec `cadre_push`, de qui a
  créé la quête) : titre « Contrat — <quête> », intention et modalités du cadre, enveloppe et répartition à décider.
  Les personnes pressenties n'y sont pas recopiées : les signataires se choisissent dans le contrat.
- Seul son auteur le modifie puis l'envoie à la signature (règles du contrat, PR 97). Pas de second brouillon si la
  quête a déjà un contrat (`contrat.etat = "deja_un_contrat"`).

**Entités et territoires** (identifiants CTG seulement, rien n'est créé à partir d'un nom)
- `entites` : fiches de guilde (lieux…) et organisations, rôle `lieu_concerne`, `partenaire`, `financeur`,
  `commanditaire` (ou `place_concerned`, `partner`, `funder`, `sponsor`). Lien de quête dans `guild_entity_links`.
  Mêmes règles que sur CTG : **l'entité donne son accord**. Le lien est validé d'emblée si la personne qui active est
  responsable de l'entité ; sinon il attend (`en_attente`) et les responsables de l'entité sont prévenus. Un lien
  validé se lit avec le contenu de la quête.
- `territoires` : `quest_territories`, qui se lisent avec la face de la quête ; pas d'accord à demander.
- Un identifiant introuvable sur CTG ne bloque pas l'activation : il est signalé (`inconnu`). Une liste mal formée
  (type, rôle, identifiant) refuse l'appel avant d'écrire. Ajout seul : rien n'est retiré ni changé ensuite.

**Vérifié avant d'écrire, et avant de créer la quête** : un cadre ou une liste refusés (422 `invalid_cadre`,
`invalid_liens`) ne laissent ni quête ni cadre à moitié.

**Réponse de `create`** : `quest_id`, `created`, `active_par`, et selon ce qui est envoyé
`cadre: { etat: "verse" | "deja_verse", version, mode_entree, contrat: { etat: "brouillon" | "deja_un_contrat", id } }`,
`entites: [{ type, id, role, etat: "valide" | "en_attente" | "deja_lie" | "inconnu" }]`,
`territoires: [{ id, etat: "ajoute" | "deja_lie" | "inconnu" }]`.

**Ordre conseillé** : `create` (face, cadre, entités, territoires), puis `register_push` avec l'intention et la version
acceptée de chaque partie prenante, puis `needs_push` et `tasks_push`.

### Intention et cadre accepté des membres (`register_push`, point 2)

`personnes: [{ profil_id, niveau, fin?, intention?, cadre_version?, accepte_le? }]`
- `intention` : une phrase de 300 caractères au plus (la base le vérifie aussi), affichée sous le nom (tagline).
- `cadre_version` : une version versée dans la quête ; `accepte_le` : date ISO (maintenant par défaut).
- Nouvelle personne : elle entre avec les deux. Déjà inscrite : la version acceptée **monte seulement** (jamais
  sous ce que la personne a accepté sur CTG) ; l'intention **remplit seulement une intention vide**. Écart avec la
  proposition du site : une intention réécrite sur le site ne remplace pas celle de CTG, parce que seule la personne
  écrit son intention (décision du 8/12) et qu'une fois la quête activée, elle le fait sur CTG (ou par le MCP, à son
  nom). `mis_a_jour` dit ce qui a été complété.
- Sans version acceptée, un membre d'une quête à cadre lit sans écrire jusqu'à accepter le cadre sur CTG.
- Tout est vérifié avant d'écrire : une personne mal décrite refuse tout l'appel.

### Réunions et décisions depuis le site (point 3, feu vert de PA du 9/12)

Actions `meeting` et `decision` de `guild-quest-sync`, avec la clé du site **et**
`Authorization: Bearer <jeton CTG de la personne>`, sur une quête reliée au projet. L'écriture se fait avec ce jeton
(`site_quest_meeting`, `site_quest_decision`) : la base vérifie que la personne est responsable de la quête (référent,
lead) ou de sa coordination, et qu'elle peut y écrire (lecture seule, quête close). La réunion ou la décision a donc un
vrai auteur.

```json
{ "action": "meeting", "projet_id": "…", "quest_id": "…", "ref": "<id du site>",
  "reunion": { "titre": "…", "description": "…", "debut": "ISO", "duree_minutes": 60, "lien_visio": "https://…" } }
{ "action": "decision", "projet_id": "…", "quest_id": "…", "ref": "<id du site>",
  "decision": { "titre": "…", "description": "…", "options": ["…", "…"], "echeance": "ISO", "choix_multiple": false } }
```

- `ref` : lettres, chiffres, `_ . : -`, 120 caractères au plus ; rejouer avec le même `ref` ne crée rien
  (`deja_creee`, même identifiant).
- Réunion : titre 1–200, description ≤ 5000, `debut` à venir (dans les deux ans), durée 15–720 minutes (60 par
  défaut), visio en https. Elle devient une réunion de quête ponctuelle avec une seule date, visible avec le contenu
  de la quête. Réponse : `{ etat: "creee" | "deja_creee", reunion_id, occurrence_id }`.
- Décision : titre 1–300, description ≤ 5000 ; `options` de 2 à 10 (1–200 caractères), sinon vote Pour / Contre /
  Abstention ; `echeance` à venir ; `choix_multiple` avec des options seulement. Vote de quête ouvert, lu et voté selon
  les règles des décisions de quête. Réponse : `{ etat: "creee" | "deja_creee", decision_id }`.
- Créneaux à choisir : pas encore (`422 creneaux_non_pris_en_charge`) ; en attendant, une décision dont les options
  sont les dates.
- Refus : 401 sans jeton ou jeton refusé, 403 `pas_autorise` (pas responsable, ou lecture seule), 409 quête non reliée,
  410 quête supprimée, 422 champ invalide (le détail dit lequel).

## Rappels « À valider » (décision de PA du 8/12, 3A + B)

Le site affiche ce que le Pilote a repéré à valider ; il n'a pas de service d'e-mail, donc c'est ChangeTheGame qui le
rappelle aux référent·es, une fois par semaine. Action `notify` de `guild-quest-sync`, clé du site seule :

```
{ "action": "notify",
  "notifications": [{ "profil_id": "<uuid CTG>", "titre": "3 nouveautés à valider", "texte": "…",
                      "lien": "https://troistiers.space/membre/projets/<id>#a-valider", "cle": "a-valider:2026-W50:<profil>" }] }
```

- 200 notifications au plus par appel ; `titre` 140 caractères, `texte` (facultatif) 1000, `cle` 200.
- `lien` : une adresse `https` du site (`SITE_SYNC_ORIGINS`, avec ou sans « www. »), jamais ailleurs.
- Une notification mal formée refuse tout l'appel (400 `invalid_notification`), sans rien écrire.
- Réponse : `{ "notifications": [{ "cle", "etat": "envoyee" | "deja_envoyee" | "hors_guilde" }] }`. Une même clé ne
  notifie qu'une fois (table `site_sync_notifications`), même après effacement de la notification ; une personne sans
  lien avec la guilde n'est pas notifiée.
- Type `GUILD_SITE_TO_VALIDATE` ; le titre et le texte s'affichent tels quels ; un clic ouvre le lien du site.
