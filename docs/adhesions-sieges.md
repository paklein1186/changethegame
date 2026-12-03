# Adhésions par sièges : modèle de données

Décembre 2026, remplace les packs. Seules les personnes adhèrent. Une entité (lieu, collectif, réseau, organisation) peut
acheter des sièges ; chaque siège fait adhérer une personne. Rien n'est propre à une guilde : montants et libellés sont
des réglages (`guild_membership_plans`).

| Question | Où | Règle |
| --- | --- | --- |
| Cette entité est-elle liée à la guilde ? | `guild_entity_links` | Type, statut, date de fin ; voir `reglages-guilde.md` |
| Qui adhère ? | `user_guild_plans` | Écrit par le serveur seulement |
| Combien de sièges, payés jusqu'à quand ? | `guild_seat_orders` | Une commande par paiement ; elle appartient à l'entité |
| Qui paie ce siège, pour qui ? | `guild_membership_codes` | Un siège par ligne ; le code est le jeton d'accès |
| Qui appartient à quelle entité ? | `guild_affiliations` | Une ligne `membre` (le badge), une ligne `referent` en plus pour la personne qui gère |
| Qui a changé quoi ? | `guild_affiliation_events` | Écrit par les fonctions seulement, ne s'efface pas |

## Sièges

- `payer_entity_*` : l'entité à qui le siège appartient. `payer_user_id` : la personne qui a commandé, pour l'historique.
  Supprimer son compte ne supprime plus les sièges.
- `destination` : `membres` donne le badge de l'entité qui paie ; `tiers` ne le donne pas, l'occupant nomme la sienne dans
  `occupant_entity_*`. Vide pour les places achetées avant ce modèle et pour un siège offert entre personnes.
- Le lien de paiement n'est jamais un lien entre entités : un GAL qui paie ne devient pas le lieu de ceux qu'il soutient.

## Formule et commandes

- Formule par siège : `guild_membership_plans.per_seat`. `base_amount_cents` est le prix d'un siège, réglé par la guilde
  (Réglages, Adhésion, « Prix par siège »). Les anciennes formules se retirent de la vente avec « Proposée », sans être
  effacées : qui en a une continue de la voir.
- `guild-euro-checkout` reçoit `{ guild_id, plan_code, seats_members, seats_tiers, entity_type, entity_id }`. Sans entité,
  la personne paie son propre siège, plus ceux qu'elle offre (`seats_tiers`). Le montant vient toujours de `seatQuote`
  (`_shared/seat-orders.ts`), jamais du navigateur.
- Le référent est la personne qui souhaite payer la cotisation de l'entité. Si l'entité a déjà un référent (`referent_exists`)
  ou des sièges payés, ou un virement attendu (`has_seats`), seuls son référent et le responsable de sa fiche commandent. La page
  « Rejoindre » le dit aux autres et leur propose un code d'adhésion de l'entité, sinon une adhésion individuelle.
- Adhésion de l'entité expirée : un admin de sa fiche (créateur, ou nommé par un autre admin) peut la payer à nouveau et
  devient référent à la place de l'ancien, qui est prévenu. Sans ces droits, la commande est refusée (`referent_exists`).
- Autres refus possibles : `own_seat_needed` (qui commande sans être adhérent occupe un siège « membres »), `already_member`,
  `invalid_quantity`.
- Au paiement : sièges créés, référent nommé s'il n'y en a pas, siège de la personne qui commande attribué. Tout est
  rejouable ; la commande ne passe « active » qu'en dernier.
- Renouvellement automatique : seulement si la personne l'a coché avant de payer (`auto_renew: true`, jamais par défaut).
  Sinon `applyRenewalChoice` arrête l'abonnement dès le paiement confirmé, une seule fois. Vaut pour toutes les formules en
  euros et pour tout site qui appelle `guild-euro-checkout` ; le choix reste dans les métadonnées Stripe.
- L'abonnement et le client Stripe sont ceux de la commande, pas de l'adhésion personnelle du référent. Changer de
  référent donne la commande au suivant. Le responsable de la fiche la voit aussi : c'est la base de la page « adhésions
  aux guildes » de l'admin de l'entité.
- Un siège « membres » occupé donne le badge jusqu'à la fin de la période payée ; un renouvellement le prolonge, mais ne
  rend pas un badge retiré.

## Page « Rejoindre »

`/rejoindre/<guilde>` (`src/pages/JoinGuild.tsx`), ouverte dès qu'une formule par siège est proposée. Textes et sites de retour :
`guilds.join_page` (Réglages, Adhésion).

- `?retour=<adresse>` : page du site de la guilde où revenir à la fin. Acceptée en https seulement, sur le site de la guilde,
  un site ajouté par ses admins, ou un de leurs sous-domaines (`safeSiteReturn`).
- `?siege=<jeton>` : lien transmis par le référent, jeton déjà rempli.
- Sans compte : `/portail` (lien par e-mail ou Google), puis retour à la même adresse (`isSafePortalNext`).
- « J'adhère » : pour soi ou au nom d'une entité, sièges, puis `MembershipPayment`, partagé avec la carte de cotisation de la
  guilde (code solidaire, renouvellement jamais coché d'avance, carte, virement). `seatTotal` annonce, `seatQuote` décide.
- « J'occupe un siège » : `guild-membership-redeem`, puis « qui je représente » pour un siège `tiers` (`name_seat_entity`), qui
  peut attendre et refuse l'entité qui paie.
- Une fois adhérente, la personne y trouve ses badges, ses sièges à transmettre (`my_seat_tokens`) et les demandes qu'elle peut
  décider (`entity_requests`). Les notifications y mènent.

Entités : `search_join_entities` cherche d'abord (nom, commune, site, numéro d'entreprise) parmi guildes et organisations ;
`create_join_entity` ne crée qu'ensuite, refuse toujours un numéro déjà connu, et demande de confirmer un même nom ou un même
site. Qui crée la fiche en est responsable. Il n'y a pas d'appel direct à Space2, trop lent pour un écran : `agent-sync` importe
ses lieux, et relie un lieu créé ici au lieu d'en faire un double (`find_manual_place`).

## Codes solidaires

- `guild_solidarity_codes` : réduction en euros sur le total d'un paiement, créée et suivie par les admins (Réglages, Adhésion).
  Le montant d'un code ne change plus ; on le suspend et on en crée un autre. Une utilisation par personne.
- Réduction sur la première période ; sur les suivantes aussi si le code le prévoit (`on_renewals`).
- Le code est réservé une heure pendant un paiement par carte, compté au paiement reçu. Pour un virement, il compte dès la
  demande et revient si elle est annulée.
- `guild-euro-checkout` accepte `solidarity_code` ; avec `preview: true`, il renvoie `{ amount_cents, renewal_cents, currency }`
  sans rien réserver. Les erreurs portent un `code` (`solidarity_invalid`, `solidarity_exhausted`…).

## Virements et factures

- Formules par siège marquées « Payable par virement » (`transfer_allowed`). Fonction `guild-membership-transfer` :
  `request` (mêmes champs que la carte, plus `billing`), `invoice` (numéro de facture), `confirm` et `cancel`.
- La facture est émise par la comptabilité de la guilde, pas ici ni par Stripe : une seule numérotation. La commande garde
  l'adresse de facturation, une communication de virement et le numéro de facture. C'est le point de branchement prévu pour Odoo.
- Rien n'est actif avant « Virement reçu ». L'adhésion dure alors une période entière à partir de ce jour et ne se renouvelle
  jamais seule. `virement_<commande>` tient la place du numéro d'abonnement Stripe : ne jamais l'envoyer à Stripe.
- Les informations de paiement (IBAN) sont dans `guild_transfer_settings`, lisibles par les admins et par qui attend un virement.

## Rappels

`guild-membership-reminders`, chaque jour :
- adhésion ou commande qui se renouvelle : un e-mail une semaine avant le prélèvement ;
- adhésion qui ne se renouvelle pas (`_shared/membership-expiry.ts`) : un mois, une semaine et un jour avant la fin, à la
  personne, au référent pour une commande, et à chaque occupant d'un siège. Pas de rappel si une autre adhésion prend la suite.
  Vaut aussi pour les adhésions sans abonnement Stripe (reprises d'Odoo). Journal : `guild_expiry_reminders`.

Le rappel d'une commande mène à la page « Rejoindre », où elle se prolonge.

## Espace du référent

Sur la page « Rejoindre », et dans les réglages d'une entité (« Adhésions aux guildes », `?tab=seats`). Tout vient de
`seat_spaces` : sièges, occupants, échéances. Les jetons ne sont donnés qu'à la personne qui gère le siège.

| Action | Fonction | Qui |
| --- | --- | --- |
| Transmettre un lien | aucune : copie ou e-mail écrit par la personne | Qui gère le siège |
| Reprendre un siège, remplacer son lien | `take_back_seat` | Qui gère le siège ; un admin de la guilde avec un motif |
| Rendre son siège | `take_back_seat` | L'occupant ; le référent transmet d'abord son rôle |
| Transmettre le rôle | `set_referent` | Voir « Appartenances » |
| Prolonger, gérer le paiement | `guild-euro-checkout`, `guild-euro-portal` avec `order_id` | Référent, responsable de la fiche (`manages_entity_orders`) |

- Reprendre ou rendre un siège arrête l'adhésion et le badge venus de ce siège, et change le jeton. Le journal est
  `guild_seat_events`.
- Prolonger crée une nouvelle commande (`renews_order_id`, `renewed_seat_ids`) avec les mêmes sièges ou une partie. Au paiement,
  `renew_order_seats` déplace les sièges avec jetons et occupants ; l'ancienne commande devient `renewed`.
- Possible dans les 90 jours avant la fin, puis 180 jours après. Refus : `renews_automatically`, `too_early`, `nothing_to_renew`,
  `other_plan`.
- Avant la fin, c'est un paiement unique : pas d'abonnement, `paiement_<commande>` tient la place de son numéro (comme
  `virement_`), et la période suivante commence à la fin de celle en cours. Après la fin, c'est une commande ordinaire, avec
  le choix du renouvellement automatique. Le virement marche dans les deux cas.
- Commandes d'entités seulement. Une adhésion personnelle et des sièges offerts en son nom se paient à nouveau normalement.
- Limite : si quelqu'un réactive l'ancien abonnement dans Stripe après une prolongation, il paie de nouveaux sièges.

## Module d'admin de la guilde

Réglages, Adhésion, « Adhérents » (`?tab=adherents`). Une seule lecture, `guild_membership_overview`, réservée aux admins de
la guilde ; elle ne renvoie jamais de jeton. Calculs de l'écran : `src/lib/membershipAdmin.ts`.

- **À traiter** : badges et fiches que l'admin décide lui-même ; échéances (fin dans les 60 jours sans renouvellement, ou
  terminée depuis moins de 60 jours) ; badges qui attendent leur référent ; sièges libres depuis plus d'un mois.
- **Par payeur** : une entité, ou une personne qui paie pour elle-même ou offre des sièges. Un occupant n'est pas un payeur.
  Sièges, occupants, référent. L'admin reprend un siège ou nomme le référent, toujours avec un motif. Export CSV
  (séparateur « ; ») pour la comptabilité.
- **Journal** : les 200 derniers changements de badges, de référents et de sièges.

L'admin décide un badge pour une entité sans référent, ou quand le référent n'a pas répondu depuis 14 jours (décision de PA,
3 décembre 2026 ; `guild_admin_decides_affiliation`). Le délai part de la dernière demande, et le référent est prévenu.

## Lecture par le site de la guilde

`guild-member-profile` (GET, `?guild_id=…`, jeton de la personne) garde ses champs d'avant et ajoute, pour la personne
connectée seulement (`member_seat_profile`, réservée au serveur) :

```json
{
  "adhesion_par": {
    "via": "siege", "formule": "adhesion", "fin": "2027-12-03T10:00:00Z", "se_renouvelle": false,
    "siege": { "destination": "membres", "paye_par": { "type": "entite", "entity_type": "COMPANY", "entity_id": "…", "nom": "…" } }
  },
  "appartenances": [
    { "entity_type": "COMPANY", "entity_id": "…", "nom": "…", "nature": "association",
      "categorie": { "id": "…", "nom": "Organisations", "couleur": "#64748b" }, "territoire": { "id": "…", "nom": "…" },
      "statut": "validee", "referent": true, "depuis": "…", "fin": null }
  ],
  "referent_de": [
    { "entity_type": "COMPANY", "entity_id": "…", "nom": "…", "sieges": { "total": 3, "occupes": 2, "libres": 1 }, "fin": "…", "se_renouvelle": false }
  ],
  "liens": { "rejoindre": "https://changethegame.xyz/rejoindre/<guilde>" }
}
```

- `adhesion_par` : `null` sans adhésion en cours. `via` vaut `siege` ou `personnelle` ; `siege` est `null` pour une adhésion à
  son nom. `paye_par.type` vaut `entite` ou `personne` (siège offert, avec le nom de qui l'offre).
- `appartenances` : badges confirmés (`validee`) et demandés (`en_attente`), dans cette guilde seulement. `nature` suit
  `entity_kind` ; `categorie` est celle que la guilde donne à cette nature (« Badges de la guilde » ci-dessous), `null` sinon.
- `roles` (champ d'avant) : chaque rôle à code porte aussi `name`, `family` (`statut`, `carte`, `fonction`) et `opens`, tels
  que la guilde les a écrits ; `null` tant qu'elle ne les a pas remplis.
- `referent_de` : des nombres seulement, ni jetons ni noms d'occupants.
- Ces trois champs valent `null` si la base n'est pas encore à jour, comme `acces_quetes`.
- Le site ne gère rien lui-même : il envoie vers `liens.rejoindre`, avec `?retour=` pour revenir.


**Lieux adhérents** (`guild_member_places(p_guild_id)`, migration `20261214090000_guild_member_places.sql`, lecture anonyme par
PostgREST : `POST /rest/v1/rpc/guild_member_places` avec la clé publique) : les fiches de nature « lieu » dont au moins une
personne porte le badge d'appartenance confirmé et en cours, et est en règle dans la guilde (`guild_member_level` ≥ 2).
Renvoie `entity_type`, `entity_id`, `nom`, `territoire`, `categorie` ; jamais de personne, de nombre de membres ni de siège.
Sert à « Lieux à soutenir » du site Trois-Tiers (Handbook du 3/12, option A de PA).

## Appartenances

Par guilde : un badge confirmé dans une guilde ne vaut pas dans une autre.

| Action | Fonction | Qui |
| --- | --- | --- |
| Devenir référent | `referent_from_payment` | Le serveur, au paiement : qui inscrit l'entité et paie est référent, avec le badge. S'il y en a déjà un, il le reste, sauf si l'adhésion de l'entité a expiré et qu'un admin de sa fiche paie |
| Demander le badge | `request_affiliation` | Soi-même, dès le niveau 1 ; confirmé tout de suite pour le responsable de la fiche |
| Confirmer un badge | `decide_affiliation` | Référent, responsable de la fiche ; un admin de la guilde s'il n'y a pas de référent, ou après 14 jours sans réponse |
| Nommer ou transmettre le rôle | `set_referent` | Référent en place ; sinon responsable de la fiche ou admin de la guilde, avec un motif |
| Quitter ou retirer | `end_affiliation` | La personne, ou ceux qui suivent l'entité ; le référent transmet d'abord |

Un badge demandé prévient le référent ; sans référent, le responsable de la fiche et les admins de la guilde. Un référent nommé
par un paiement prévient le responsable de la fiche, les admins de la guilde et l'ancien référent (`notify_affiliation`).

Un seul référent par entité et par guilde. Le transfert ne touche ni les sièges ni les adhésions. Le référent lit les
jetons ; s'il n'y en a plus, c'est la personne qui a commandé. Être référent ne donne aucun droit sur la fiche de l'entité.

## Nature et territoire de l'entité

`entity_kind` lit la nature sur la fiche ; elle n'est recopiée ni dans l'appartenance ni dans le badge.

| Fiche | Nature du badge |
| --- | --- |
| Guilde avec l'option lieu physique | `lieu` |
| Guilde de type réseau | `reseau` |
| Autre guilde | `collectif` |
| Organisation (`org_type`) | `fondation`, `acteur_public`, `acteur_prive`, `cooperative`, `association`, `enseignement`, `partenaire_territorial`, `autre` |

Le territoire est aussi celui de la fiche (`guild_territories`, `company_territories`). Qui crée une
fiche dans « Rejoindre » donne sa nature, et son territoire s'il le veut. S'ils manquent sur une fiche existante
(`suggest_entity_details`), le responsable les complète tout de suite et toute autre personne propose. Décident : le responsable,
un admin de la plateforme, la coordination de l'agent pour une fiche importée sans responsable, ou les admins d'une guilde à
laquelle l'entité est déjà reliée (`can_decide_suggestion`). Rien de rempli n'est remplacé.

## Badges de la guilde

Réglages → Accès → Badges (`?tab=roles`, l'adresse ne change pas). Décisions de PA (2026-12-03) : chaque guilde définit ses
badges ; l'appartenance se range en catégories par nature ; elle ne donne aucun niveau d'accès.

- **Statut, cartes d'accès, fonctions** : les rôles de la guilde (`entity_roles`), décrits comme dans le Handbook : famille
  (`statut`, `carte`, `fonction`), comment on l'obtient, qui valide, ce qu'il ouvre, niveau (N1 à N3), cotisation requise,
  durée. Les textes sont lus par les membres et le site ; vides tant que la guilde ne les a pas écrits.
- **Durée** : sans limite ; un nombre de mois, posé à l'attribution (`apply_role_duration`) ; ou une date de fin choisie à
  chaque attribution, que la base exige d'un admin (« Actif » est réglé ainsi). Le serveur peut attribuer sans date.
- **Attribution** : sous les définitions, comme avant (`EntityRolesManager`). Le niveau des formules reste dans « Modèle ».
- **Catégories d'appartenance** (`guild_affiliation_categories`) : chaque nature d'entité (`entity_kind`) dans une seule
  catégorie, nom et couleur au choix. Lecture publique ; écriture par `save_affiliation_categories`, admins de la guilde.
- **Nature hors catégorie** : `request_affiliation` (donc aussi le siège « tiers ») répond `nature_not_accepted`, et
  `can_order_seats` aussi pour une entité sans siège dans la guilde. Un badge déjà demandé ou confirmé n'est pas touché ; une
  entité qui a des sièges peut en reprendre. Sans aucune catégorie, toutes les natures sont acceptées, comme avant.
- **Conversion des catégories des packs** (étape 9, `20261213090000_convert_pack_roles.sql`) : Citoyen soutenant, Membre
  sympathisant, Membre lieu, Allié et Partenaire territorial deviennent « Adhérent » (statut, N2, cotisation requise), le code
  que le site Trois-Tiers donne déjà à toutes ces formules. Les porteurs gardent le badge, avec la fin la plus lointaine ; les
  formules donnent `adherent`. Les anciens rôles et attributions sont archivés (`entity_roles_archive`, motif « conversion des
  catégories des packs »). L'appartenance d'un lieu ou d'un partenaire passe par les catégories d'appartenance, que chaque
  guilde règle elle-même. Catalogue d'une guilde : Source, Observateur, Adhérent, Accompagnant, Actif, Effectif.

## Vérifier et revenir en arrière

- Tests de sécurité : `supabase/tests/entity_affiliations_rls.sql`, `seat_orders_rls.sql`,
  `solidarity_and_transfers_rls.sql`, `join_onboarding_rls.sql`, `seat_management_rls.sql`, `guild_membership_admin_rls.sql`, `member_seat_profile_rls.sql` et `guild_badges_rls.sql` (transaction annulée à la fin).
- Retour en arrière : `supabase/rollbacks/`, à lancer à la main, du plus récent au plus ancien.
