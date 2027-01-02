# Démo FEVE et rapprochements

- [x] Sécuriser le registre, le flag et la visibilité des données démo.
- [x] Créer la fonction admin de seed/purge idempotente et les données fictives.
- [x] Ajouter la carte admin, le bandeau, le digest Maurice et les écrans carte/matchmaker.
- [x] Vérifier les parcours réel/démo, la purge/réinstallation, les tests et la compilation.
- [x] Rétablir l’accès aux seules données fictives pour les comptes démo autorisés.
- [x] Transformer le bloc d’opportunités de l’accueil en digest du jour fondé sur les vraies données.
- [x] Ajouter une carte générale des rapprochements réels, indépendante de la Démo FEVE.
- [x] Vérifier le digest, la carte et l’isolation de la démo avec un compte réel.
- [x] Varier les cartes du digest et ajouter le masquage personnel « Ne plus voir ».

# Matchmaker Explorer

- [x] Rapprochements réels par cible (moi / guilde / quête) avec filtre de sens.
- [x] Suggestions IA par cible.
- [x] Présenter deux personnes et suivi des mises en relation.

# Onboarding des profils nouveaux ou presque vides

- [x] Placer l’enrichissement du profil en premier sur l’accueil et fiabiliser son enregistrement.
- [x] Permettre de modifier et compléter manuellement les suggestions de Pulse.
- [x] Proposer 3 à 6 territoires pertinents en vignettes.
- [x] Faire suivre 3 guildes et conserver leurs raccourcis sur l’accueil.
- [x] Tester les règles de sélection, les traductions et la compilation.
- [ ] Vérifier le parcours connecté (bloqué par l’indisponibilité du service de compte temporaire).

# Sécurité et crédit des tokens de contribution

- [x] Sécuriser les émissions et réserver Commons Pulse aux admins de la plateforme.
- [x] Créditer réellement le token d’une contribution liée à une sous-tâche.
- [x] Tester les droits, les crédits et l’absence de double récompense (transaction annulée et parcours connecté temporaire).

# Mise en production PR 95–98

- [x] Confirmer main 7cda9438 et la clôture incluant les tâches du site déjà appliquée.
- [x] Appliquer les migrations cadre, contrats et rappels du site, puis vérifier leurs objets en production.
- [x] Redéployer guild-quest-sync sans lancer de synchronisation ni envoyer de rappel.
- [x] Demander la republication du frontend (publication acceptée, mise en ligne en cours).

# Republication des notifications PR 133–139

- [x] Appliquer les trois migrations notifications dans l’ordre et vérifier leurs effets.
- [x] Redéployer notify-fan-out.
- [x] Contrôler la sécurité avant la republication incluant mcp (aucune alerte critique).

- [x] Appliquer aussi la quatrième migration PR 139 avant la republication (accord reçu).

# Preproduction notification validation

- [x] Check available environments: current main shares the production database; no isolated draft exists.
- [ ] Run supplied preprod-1-migrations.sql verbatim in order (blocked: file not attached and isolated test project not identified).
- [ ] Run supplied preprod-2-tests.sql and report exact success or ÉCHEC lines (blocked: file not attached and isolated test project not identified).
- [ ] Verify matching application code accompanies the test migrations (blocked: test project and unmerged branch code not identified).

# Vérification et republication PR 138

- [x] Vérifier les cinq migrations déjà appliquées et leurs miroirs identiques aux fichiers demandés.
- [x] Vérifier les fonctions, les deux gardes actives et les droits des propositions de quête.
- [x] Régénérer le manifeste MCP et confirmer les six outils demandés.
- [x] Relancer le contrôle de sécurité avant republication (aucune alerte critique).
- [x] Demander la republication incluant MCP (demande acceptée ; fin du déploiement non confirmée).

# Mise en production PR 140

- [x] Confirmer la fusion 5d4b96ee et appliquer 20270112140000_entity_deletion_rpc.sql telle quelle, sans annulation.
- [x] Comparer le miroir appliqué au fichier demandé et vérifier la compilation après actualisation des déclarations.
- [x] Vérifier les fonctions et leurs droits (comptes connectés seulement), et la garde des adhésions payées.
- [x] Relancer le contrôle de sécurité : aucune alerte critique.
- [x] Transmettre la republication du dernier main incluant la PR 140 ; fin du déploiement à confirmer.

# Mise en production sécurité admin et home

- [x] Appliquer 20270112160000_admin_security.sql telle quelle après l’arrivée de la PR 143.
- [x] Appliquer 20270112150000_home_quests_guilds.sql de la PR 142 avec trois conversions de types exigées par le schéma réel.
- [x] Vérifier les droits, les gardes, les déclencheurs et les trois lectures de la home avec un compte connecté.
- [x] Redéployer send-dm-notification depuis la version fusionnée et vérifier qu’un appel anonyme est refusé.
- [x] Relancer le contrôle de sécurité : aucune alerte critique.
- [x] Demander la republication après les migrations et vérifications (fin du déploiement non confirmée).
- [ ] Reporter dans la source de la PR 142 les trois conversions de types (bloqué : historique supabase/migrations réservé à la plateforme).

# Mise en production PR 141 et 144

- [x] Appliquer 20270113130000_notify_comments.sql à l’identique et vérifier les droits (seul écart du miroir : saut de ligne final ; 14 tests passent).
- [x] Demander la republication incluant 4c842a65 et la migration PR 141 après contrôle de sécurité sans alerte critique.
- [x] Déploiement Space2 et tri des quêtes confirmés en ligne (PR 144 et 145, migration quest_visits).
- [ ] Exécuter hors migration la requête ponctuelle après publication (bloqué : fin de publication non confirmée et requête originale absente de l’historique accessible).
- [x] Correction ponctuelle Wallonia exécutée après publication : Wallonia | true | 0.

# Mise en production accueil admin et PR 146

- [x] Appliquer la migration platform_pending_actions avant publication.
- [x] Appliquer 20270113150000_notify_memberships.sql avec l’accord de PA ; seul écart du miroir : saut de ligne final.
- [x] Vérifier les huit fonctions et leurs droits en production ; 14 tests passent, compilation réussie.
- [x] Vérifier l’accueil admin connecté sans écriture : lecture 200, « À traiter » visible, aucune erreur navigateur.
- [x] Contrôler la sécurité : aucune alerte critique ; demander ensuite la republication du dernier main incluant la PR 146.

# Mise en production PR 151 et 152

- [x] Confirmer main 92406859 et appliquer 20270113170000_notify_economy.sql en production avant publication (seul écart du miroir : saut de ligne final).
- [x] Vérifier les sept fonctions et leurs droits : comptes connectés seulement.
- [x] Contrôler la sécurité : aucune alerte critique ; onze tests de textes et traductions passent.
- [x] Republication incluant les PR 151 et 152 demandée après la migration ; fin du déploiement non confirmée, le lot 5 n’a pas de migration.
- [ ] Exécuter les tests SQL du lot 4 en préproduction (bloqué : aucun environnement isolé identifié ; le fichier interdit une exécution en production).

## 2026-12-11 · lot 5 et tri (fichier unique)
- Fait : correctif commentaires, lot 5 des notifications et les 7 migrations du tri appliqués en une transaction (`drizzle/migrations/0115`, source `supabase/bundles/20261211_migrations.sql`) ; `opportunity-engine` redéployée.
- Fait : reprise approuvée avec XP, 20 services pour 12 personnes, 20 événements de 5 XP (100 au total), vérifiés en base ; aucun doublon et aucune compétence éligible sans référence de service.
- Non lancé : tests SQL (`notify_broadcasts_rls.sql`, `notify_comments_rls.sql`…), faute de base isolée.
- Fait : contrôle de pression, ressources mesurées non saturées ; Tiny confirmé, Mini proposé avec coûts puis refusé. Rapport livré ; aucune optimisation ni modification de taille effectuée.

# Sécurité des fonctions monétaires PR 160

- [x] Appliquer `20270114160000_money_functions_caller.sql` et vérifier les droits des treize fonctions.
- [x] Corriger le type de transaction de la fonte $CTG (`DEMURRAGE`) révélé par le premier contrôle annulé.
- [x] Faire passer `money_functions_rls.sql` jusqu’au message de succès, sans conserver de données temporaires.
- [x] Contrôler la sécurité (13 constats non critiques) et demander la republication du site.

# Signaux, lot A · PR 163

- [x] Appliquer `20270115100000_use_case_scores.sql` et vérifier les droits des trois fonctions.
- [x] Faire passer les huit contrôles fournis, avec une session fictive pendant la préparation et annulation complète.
- [x] Lire la mesure réelle (83 reconnus, 22 faibles, 24 inconnus sur 129) et confirmer l’absence de données temporaires.
- [x] Contrôler la sécurité après la migration (aucune alerte critique ; 13 constats non critiques existants).
- [ ] Après fusion de la PR 163, vérifier la carte admin dans main et demander la republication (bloqué : PR encore ouverte).

## Création de quête (12/12)
- [x] Migration `20270115120000_quest_creator_reads_back` appliquée (miroir `0119`), règle de lecture vérifiée en base.
- [x] Tests `supabase/tests/quest_creator_reads_back.sql` : 3 contrôles passés, transaction annulée, aucun résidu.
- [ ] Dossier Climate Farmers (`/integrer/cf468098-…`) : à revalider par Pierre-Alexandre avec son compte après publication ; guilde créée, 7 quêtes restantes.

## MCP : passage à la spec 2026-07-28 (SDK 3.7.1)

- [x] `@lovable.dev/mcp-js` ^3.7.1, fonction `mcp` régénérée, télémétrie coupée, 5 outils ajustés (typage seulement), contrôles locaux passés sur les deux générations du protocole.
- [ ] Publication (seule voie de déploiement de la fonction `mcp`) : attend la décision de PA sur les six migrations de main absentes de la base (`20270115110000` à `20270115170000`).
- [ ] Essai réel depuis Claude après publication (whoami, list_my_quests, list_my_guilds, get_guild_activity, propose_quest_to_guild) : à faire par PA, jeton OAuth requis.

## Mise en production PR 178–179 (13/12)
- [x] Appliquer dans l’ordre les migrations integration_forms et company_topics_admins, telles quelles (miroirs 0128 et 0129).
- [x] Régénérer le serveur MCP depuis main avec le SDK 3.7.1 : manifeste de 29 outils, télémétrie désactivée.
- [x] Vérifier les objets et les droits en base ; 46 tests ciblés passent, compilation OK.
- [x] Republication demandée pour déployer le serveur MCP sur changethegame.xyz ; fin du déploiement non confirmée.
- [ ] Essai des outils sur l’adresse publiée avec un compte Claude : attend le contrôle de PA.

## Migrations PR 181–186 (13/12)
- [x] Confirmer 20270116090000 et 20270116100000 déjà en base, sans les rejouer.
- [x] Confirmer les fusions #185 et #186, puis appliquer 20270116110000 et 20270116120000 telles quelles dans cet ordre.
- [x] Vérifier la première quête du parcours réseau, l'exclusion des dossiers non validés et les règles des territoires et candidatures d'organisation.

## Migrations PR 189–192 (13/12)
- [x] Confirmer les quatre premières migrations déjà appliquées et les fusions #189, #190 et #191.
- [x] Appliquer 20270116130000, 20270116140000 et 20270116150000 telles quelles, dans cet ordre.
- [x] Vérifier en base la structure porteuse, les descriptions bilingues, les colonnes des domaines et les droits des fonctions.
- [x] #192 fusionnée : appliquer 20270116160000 à l’identique ; les huit migrations sont confirmées par leurs empreintes et dans l’ordre.
- [x] Vérifier les fonctions de revendication, leurs droits et la fermeture des traces d’origine ; 41 tests ciblés passent, compilation OK.
- [ ] Tests SQL des domaines et essai connecté : attendent un environnement de test isolé et un compte de contrôle.
- La revue des fiches déjà identifiées reste à Pierre-Alexandre ; aucune modification de cette revue dans cette demande.

## Migrations PR 193 et 196 (13/12)
- [x] #193 fusionnée : appliquer 20270116170000 à l’identique et vérifier les deux fonctions, leurs signatures et leurs droits ; 36 tests ciblés passent.
- [x] #196 fusionnée à 13:48 UTC : appliquer 20270116180000 à l’identique ; lire emit_ctg_on_contribution avant et après, confirmer les comparaisons v_type, les droits fermés et les deux déclencheurs.
- Tests SQL avec comptes fictifs et essai connecté non exécutés ; aucune republication demandée.

## Migrations PR 199–202 (13/12)
- [x] Confirmer 20270116170000 et 20270116180000 déjà appliquées à l’identique, sans les rejouer.
- [x] Appliquer 20270116190000 puis 20270116200000 à l’identique ; vérifier la table privée des étapes passées et les droits des trois fonctions.
- [x] #201 et #202 fusionnées : appliquer 20270116210000 à l’identique puis redéployer opportunity-engine et ai-storyteller ; colonnes et index vérifiés en base, deux appels sans jeton valide refusés (401), 14 tests ciblés passent et compilation OK.
- [ ] Vérifier les propositions de secteurs et les textes dans les deux langues avec un compte connecté (aucun appel de génération authentifié effectué lors de ce déploiement).
- Tests SQL avec comptes fictifs et essai connecté non exécutés : aucun environnement isolé identifié.

## Mise en production PR 208–217 (14/12)
- [x] Les dix PR fusionnées : appliquer à l’identique 20270117090000 à 20270117150000 dans l’ordre (miroirs 0143 à 0149) ; fonctions, droits et RLS des cinq nouvelles tables vérifiés, 8 domaines écartés, 444 tests passent, compilation OK.
- [x] Redéployer opportunity-engine et send-notification-email.
- [ ] Connecteur mcp (3.7.1, à jour avec main) : ne part qu’avec une publication du site ; publication demandée, fin à confirmer.
- [ ] Essais connectés (pings, Pi, « Dans l’équipe », nouvelles du Fil, connecteur depuis Claude) : attendent un compte de contrôle.
- À reprendre dans une migration ultérieure (performance, sans changer les droits) : index sur capability_sector_notes.topic_id, et (select auth.uid()) dans les règles de capability_sector_notes et capability_findings.

- 2026-12-14 : migrations 20270117160000 à 190000 (#219-#224) et 20270116220000 (mode démo sans admins) appliquées ; scrape-entity et ai-storyteller redéployées ; connecteur (39 outils) part avec la publication du site. Reste : essais avec un compte connecté (PA).

## Mise en production #225–#231 (14/12)
- [x] Appliquer dans l’ordre 20270117200000, 210000, 214500, 220000, 230000, 235000 (miroirs 0155 à 0160). 230000 : la ligne de création de l’espace de stockage est sortie de la copie appliquée (refusée dans une migration) et les deux règles de dépôt/retrait de documents sont limitées aux comptes connectés (fichier de main corrigé de même).
- [x] supabase/tests/methodologies_rls.sql : passe après trois corrections du fichier de tests (retour vide lu « ok », deux relectures par ask, nom des profils fictifs) ; transaction annulée, rien en base.
- [x] Espace de stockage methodology-documents : privé + liens temporaires (choix de PA, 14/12) ; page adaptée. Reste : essai avec un vrai fichier déposé (aucune méthodologie en base).
- [ ] Connecteur mcp (3.7.1, 41 outils) : part avec la publication du site ; fin à confirmer.
- [ ] Conversion des 4 quêtes « Méthodologie » : attend la décision de PA ; rien lancé.
- À reprendre (performance, sans changer les droits) : index sur les clés étrangères de company_merges et des tables methodolog*, (select auth.uid()) dans la règle de company_merges.

## Liste du 2026-12-14 (PR #234 à #244)
- [x] Migrations 20270118100000 → 170000 (sauf 160000, hors liste) appliquées à l'identique, miroirs 0162 à 0168
- [x] enrich-actor-company déployée ; scrape-entity et scrape-organization redéployées
- [x] Manifeste MCP régénéré : 42 outils (propose_methodology)
- [x] quetes-nature.sql : 4 quêtes METHODOLOGY → PROJECT
- [x] Tests SQL passés : structure_needs, actor_enrichment, methodology_proposals, unconfirmed_quest_links (fichiers de tests corrigés)
- [ ] company_to_guild_rls : ÉCHEC réel. `admin_company_to_guild` vide les claims puis insère dans guild_members ; `xp_on_guild_join` → `grant_user_xp` lève « Not authenticated ». Toute organisation avec des membres est refusée (rien n'est écrit) ; une fiche sans membre passe. Attend la décision de PA (XP ou non) et un correctif.
- [x] 20270118190000_methodology_facets_more (ex-090000) et 20270118160000_one_vote_per_member en base (miroirs 0172, 0173)
- [ ] PR 247 (aperçu org_type, 20270118200000) : appliquer après fusion, relancer company_to_guild_rls ; le correctif des XP est déjà en base (20270118210000)
- [ ] Publication (déploie mcp) demandée après ce passage
- [x] Clôture d'une tâche et d'une quête réparée (20270118180000, miroirs 0169 et 0170) ; essai de close_quest passé puis annulé
- [x] Transformation organisation → guilde corrigée sans XP d'arrivée (20270118210000, miroir 0171), company_to_guild_rls passe
- [x] 20270118090000 (facettes, 0172) et 20270118160000 (une voix par membre, 0173) appliquées, one_vote_per_member passe
- [x] Import AGORA lancé (miroir 0174, script gardé dans supabase/imports) après ajout de România et Nederland aux territoires

## Publication PR 354 à 362 (28/12)
- [x] Appliquer need_handlers à l’identique (0226).
- [x] Appliquer guild_stewardship et need_response_task depuis a21f193b à l’identique (0227, 0228), le 28/12 à 19:12 UTC.
- [x] Tables, règles et sept indicateurs conformes ; mesures annulées : my_active_quests 85,385 ms / 12 596 blocs, my_guilds_activity 14,655 ms / 2 569 blocs. 20 tests ciblés passent.
- [ ] Publication de ca2c6031 (descendant de a21f193b), incluant le MCP de 43 outils, demandée ; confirmation du commit servi encore attendue.
- [x] Ne lancer ni release_guild_to_pi, ni attach_need_handler, ni decide_quest_proposal.

## Migrations 20270119650000 à 680000 (29/12)
- [x] 650000, 660000, 670000 appliquées (miroirs 0233 à 0235), contrôles faits.
- [x] 680000, 690000, 700000 appliquées (miroirs 0236 à 0238) avec l’accord de PA ; opportunity-engine et mcp redéployés, publication depuis 568c00a1 et ses enregistrements de migrations.

## Intendance des organisations (29/12)
- [x] Appliquer 20270119710000_company_stewardship.sql à l’identique, hors du créneau :15–:30 (08:30 UTC, miroir 0239, aucun 55P03).
- [x] Vérifier en lecture seule la table, la règle, les huit fonctions, leurs droits et les trois corps de fonctions demandés.
- [x] Publication confirmée sur changethegame.xyz le 29/12 à 08:33:21 UTC : commit 1746fea3678f0cb36a9f0b96f5fc5d778647c3df (descendant de fe312d5f), /assets/index-CqDC7Utk.js accessible ; aucune fonction redéployée séparément. Revue : aucun défaut critique ou majeur.
- [x] Republication demandée à 09:15 UTC depuis 37a69ab0 (roadmap seul, bundle inchangé) ; les quatre domaines servent ce commit à 09:16 UTC, /assets/index-CqDC7Utk.js.

## Besoins rapprochés sans la guilde de Pi ni la sienne (29/12)
- [x] Appliquer 20270119720000_needs_match_without_own_guild.sql à l'identique, hors du créneau :15–:30 (16:52 UTC, miroir 0240, aucun 55P03).
- [x] Contrôles en lecture seule : les deux fonctions contiennent guild_stewarded_by(gm.guild_id, me.uid) et c.owner_id = p.guild_id ; droits anon et authenticated inchangés.
- [x] Aucune fonction redéployée, aucune republication : seul le résultat des deux fonctions change.

# Systèmes naturels détectés (2027-01-02)

- [x] Appliquer 745000 (remplace 740000, refusée) puis 750000, déployer `detect-natural-systems`, créer la tâche des 10 minutes.
