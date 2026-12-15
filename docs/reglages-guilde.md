# Réglages d'une guilde : inventaire et rubriques

Le menu sépare ce qu'on **règle** (comment la guilde fonctionne) de ce qu'on **gère** (ses membres et ses liens, au
quotidien). Le rangement est dans `src/lib/guildSettingsSections.ts`. Les adresses `?tab=…` ne changent jamais : des
notifications déjà envoyées y mènent. Une page réunie à une autre garde son adresse : `?tab=services-display` ouvre
`services` (`resolveGuildSettingsTab`).

Historique : étape 1 du chantier « adhésions, packs et onboarding » (six rubriques), passe 1 (PR 56, chaque réglage à
un seul endroit), passe 2 (« Régler / Gérer », « Qui peut… », un seul choix de cotisation).

| Groupe | Rubrique | Pages (`?tab=`) | Contenu |
| --- | --- | --- | --- |
| Régler | Profil | `identity`, `documents` | Nom, visuels, description, type, lieu physique, thèmes, territoires, liens ; documents |
| Régler | Adhésion | `membership`, `membership-contributions` | Entrée libre, sur candidature ou sur invitation, questions, candidature avant de cotiser ; choix de cotisation (aucune, euros ou Coins) puis seulement ses réglages : formules, page Rejoindre, codes solidaires, virements, ou prix en Coins ; textes de l'adhésion (`adhesions-sieges.md`) |
| Régler | Badges et accès | `roles`, `access`, `quest-classes` | Badges (description, niveau, durée), catégories d'appartenance, modèle de la guilde et niveau des formules, attribution ; « Qui peut… » (voir et publier dans la discussion, voir les décisions, voter et proposer par niveau) puis qui voit les quêtes ; classes de quêtes (accès par défaut de chaque classe, quête au long cours, retrait) |
| Régler | Outils | `features`, `services`, `availability` | Outils de la page (discussion, documents, événements, services des membres, rituels) ; services de la guilde et de ses membres ; disponibilités |
| Régler | Intégrations | `website`, `mcp`, `agent` | Site relié et visibilité web, clés d'accès, agent |
| Régler | Économie interne | `billing`, `accounting`, `governance`, `defaults` | Coins et crédits, valeur des contributions, sorties, poids des votes, OCU par défaut des quêtes |
| Gérer | Membres | `members`, `adherents`, `applications` | Membres et admins, entités qui co-administrent, transmission du rôle Source ; adhérents par payeur, échéances et journal ; demandes à décider |
| Gérer | Entités liées | `partnerships`, `seats` | Liens (ci-dessous) et partenariats ; adhésions de cette guilde à d'autres guildes |
| Gérer | Quêtes | `quest-proposals` | Quêtes proposées par les membres (souvent par leur assistant IA) : la coordination les active ou les refuse |

Une guilde en euros (`euro_membership_enabled`) ne voit pas l'économie interne dans le menu. Un bouton l'affiche, et un
lien direct y mène toujours. Passer aux euros ne touche pas `enable_membership`.

Les règles « adhérents à jour de cotisation » (voter, créer des quêtes, créer des événements) suivent une seule règle,
à l'écran (`guildDuesGate`) comme dans la base (`guild_members_only_allows`) : case non cochée ou guilde sans
cotisation, rien n'est restreint ; créateur, admins et super-admins passent ; sinon il faut `guild_dues_in_order`
(formules actives, sièges compris, Coins payés). La base l'impose aux quêtes (création, ou rattachement à la guilde) et
aux événements, et à la lecture des décisions (`members_only_voting`, sauf une décision ouverte à tout le monde).

Voter et proposer une décision se règlent par niveau (`voteMinLevel`, `decisionMinLevel` dans `features_config` : 2, 3
ou 5 ; par défaut 2 pour voter, 3 pour proposer). La base l'impose (`guild_action_allows`, 20270119380000) ; l'ancien
`decisionProposerRole` enregistré vaut 5 (ADMIN) ou 2 (MEMBER) tant que la guilde n'a pas choisi de niveau.

`features_config` est écrit par deux pages : Outils (`TOOL_FEATURE_KEYS`) et « Qui peut… ». Chacune relit la valeur
enregistrée et n'écrit que ses clés (`patchGuildFeatures`), pour ne pas effacer celles de l'autre.

## Colonnes de `guilds` à revoir à l'étape 10

Relevé par recherche de texte dans l'application, les fonctions et les migrations : à revérifier avant toute suppression.

- **Plus lues par l'application** : `claimed_by`, `quest_access_levels`, `quest_access_plans`, `quest_access_role_ids`.
- **Réglables, mais lues seulement par leur propre écran** : `redistribution_percent`, `member_xp_bonus_percent`,
  `cash_multiplier`, `sales_commission_default_pct`, `evidence_required_override`.
- **Écrans sans effet retirés** (passe 1 des réglages) : dans `features`, les interrupteurs tableau kanban, sous-tâches
  et processus de candidature, qu'aucun écran ne lisait ; dans `defaults`, l'accès aux pods et les thèmes et territoires
  par défaut, jamais enregistrés ; dans `governance`, l'interrupteur du seuil d'amendement. Les clés restées dans
  `features_config` ne sont pas effacées.
- `members_only_quests` et `members_only_events` (« seuls les adhérents créent des quêtes / des événements ») n'avaient
  aucun effet. Décision de PA (2026-12-03) : les appliquer. La base les impose depuis 20261214090000
  (`guild_members_only_allows`), et « Qui peut… » les règle avec `members_only_voting`.

## Entités liées (`guild_entity_links`)

Une ligne rattache une organisation, une guilde (un lieu en est une) ou un territoire à une guilde.

- **Type** : membre, lieu du réseau, soutien territorial. Un territoire ne peut être que soutenu.
- **Statut** : en attente, validé, suspendu. Passé `ends_at`, un lien validé ne se voit plus, sans tâche planifiée.
- **Pack d'origine** : `source_user_id` et `source_plan_code`, écrits par le serveur et jamais lisibles depuis
  l'application, qui ne voit que `from_pack`.
- **Écriture** : uniquement `request_guild_link` et `decide_guild_link`. Le côté qui n'a pas demandé accepte ; une entité
  sans responsable est reliée tout de suite par la guilde ; seule la guilde suspend et rétablit ; un lien créé par un pack
  se suspend, il ne s'efface pas.

Les **partenaires** restent dans `partnerships`, affichés sur la même page. Ce lien est réciproque, une paire n'en a
qu'un seul actif, et les co-hôtes, les sites, le classement et le graphe traitent chaque ligne acceptée comme un
partenaire : y mêler les adhésions les aurait toutes affichées comme partenaires.

Restent pour l'étape 4 : la recherche de doublons (adresse, numéro d'entreprise, site web, fiche Space2) et la
revendication d'une entité sans responsable.
