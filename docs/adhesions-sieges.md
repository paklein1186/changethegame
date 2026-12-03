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
- Refus possibles : `referent_exists` (seuls le référent et le responsable de la fiche commandent pour une entité qui a un
  référent), `own_seat_needed` (qui commande sans être adhérent occupe un siège « membres »), `already_member`,
  `invalid_quantity`.
- Au paiement : sièges créés, référent nommé s'il n'y en a pas, siège de la personne qui commande attribué. Tout est
  rejouable ; la commande ne passe « active » qu'en dernier.
- Renouvellement automatique : seulement si la personne l'a coché avant de payer (`auto_renew: true`, jamais par défaut).
  Sinon `applyRenewalChoice` arrête l'abonnement dès le paiement confirmé, une seule fois. Vaut pour toutes les formules en
  euros et pour tout site qui appelle `guild-euro-checkout` ; le choix reste dans les métadonnées Stripe.
- L'abonnement et le client Stripe sont ceux de la commande, pas de l'adhésion personnelle du référent. Changer de
  référent donne la commande au suivant. Le responsable de la fiche la voit aussi : c'est la base de la page « adhésions
  aux guildes » de l'admin de l'entité (étape 5).
- Un siège « membres » occupé donne le badge jusqu'à la fin de la période payée ; un renouvellement le prolonge, mais ne
  rend pas un badge retiré.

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

À faire à l'étape 5 : prolonger une commande avec les mêmes sièges, et ouvrir la gestion Stripe d'une commande à son référent.

## Appartenances

Par guilde : un badge confirmé dans une guilde ne vaut pas dans une autre.

| Action | Fonction | Qui |
| --- | --- | --- |
| Devenir référent | `referent_from_payment` | Le serveur, au paiement : qui inscrit l'entité et paie est référent, avec le badge. S'il y en a déjà un, il le reste |
| Demander le badge | `request_affiliation` | Soi-même, dès le niveau 1 ; confirmé tout de suite pour le responsable de la fiche |
| Confirmer un badge | `decide_affiliation` | Référent, responsable de la fiche ; un admin de la guilde s'il n'y a pas de référent |
| Nommer ou transmettre le rôle | `set_referent` | Référent en place ; sinon responsable de la fiche ou admin de la guilde, avec un motif |
| Quitter ou retirer | `end_affiliation` | La personne, ou ceux qui suivent l'entité ; le référent transmet d'abord |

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

Le territoire est aussi celui de la fiche (`guild_territories`, `company_territories`). À l'étape 4, l'onboarding demande la
nature et le territoire à qui crée une fiche, et les complète s'ils manquent sur une fiche existante.

## Vérifier et revenir en arrière

- Tests de sécurité : `supabase/tests/entity_affiliations_rls.sql` et `seat_orders_rls.sql` (transaction annulée à la fin).
- Retour en arrière : `supabase/rollbacks/`, à lancer à la main, du plus récent au plus ancien.
