# Cotisations de guilde en euros (Stripe) — mise en place

Première guilde concernée : Trois-Tiers, avec son propre compte Stripe.
Les cotisations arrivent sur le compte de la guilde, pas sur celui de Poiethic, et ne passent pas par les Coins.

## Ce que contient cette branche

| Élément | Rôle |
| --- | --- |
| `supabase/migrations/20261119150000_guild_euro_membership.sql` | Correctif de sécurité des adhésions ; formules en euros par guilde ; badges datés et à portée ; journal des événements Stripe |
| `supabase/functions/guild-euro-checkout` | Crée la session de paiement Stripe (abonnement annuel ou mensuel) ; recalcule toujours le montant côté serveur |
| `supabase/functions/guild-euro-confirm` | Au retour de Stripe, relit la session chez Stripe et active l'adhésion sans attendre le webhook |
| `supabase/functions/guild-euro-webhook` | Active l'adhésion et les badges au paiement, prolonge au renouvellement, gère échec et résiliation |
| `supabase/functions/_shared/guild-euro-membership.ts` | Activation commune (idempotente) aux deux fonctions précédentes |
| `src/components/guild/GuildEuroMembershipCard.tsx` | Carte « Cotisation » de la page de guilde, à la place de la carte Coins quand les euros sont activés |
| `docs/trois-tiers/cotisations.sql` | Formules de Trois-Tiers à charger une fois |

## Correctif de sécurité (à déployer même sans les euros)

Avant : un membre connecté pouvait modifier toute sa ligne d'adhésion (statut, date d'échéance) et s'inscrire directement comme membre.
Après : il ne peut que rejoindre comme invité (`guest`) et arrêter son renouvellement. Tout le reste passe par les fonctions serveur.
L'appli actuelle (`useGuildMembership`) continue de fonctionner : elle n'utilise que ces deux gestes.

## Tester dans un brouillon Lovable

Le brouillon a sa propre base de test, mais son backend demande une connexion Lovable : Stripe ne peut pas y livrer de webhook.
Le paiement initial est quand même activé, par guild-euro-confirm, au retour de Stripe.

1. Dans le brouillon : secret `STRIPE_SECRET_KEY_GUILD` avec une clé **sk_test_…** (jamais une clé live).
2. « Mettre à jour » le brouillon depuis main une fois cette branche fusionnée, ou y appliquer la branche.
3. Exécuter `docs/trois-tiers/cotisations.sql` avec l'identifiant de la guilde Trois-Tiers du brouillon.
4. Se connecter avec le compte visiteur, candidater, faire accepter la candidature par le compte administrateur,
   puis payer avec la carte `4242 4242 4242 4242`. Au retour, la carte doit afficher « Adhésion active jusqu'au … ».
5. Le renouvellement, l'échec de paiement et la résiliation passent par le webhook : à tester sur un backend joignable.

## Mise en place, dans l'ordre (en mode test d'abord)

1. **Secrets Supabase** (console Lovable Cloud ou Supabase → Edge Functions → Secrets) :
   - `STRIPE_SECRET_KEY_GUILD` : clé secrète du compte Stripe de Trois-Tiers (déjà ajoutée) ;
   - `STRIPE_WEBHOOK_SECRET_GUILD` : secret du webhook, obtenu à l'étape 3 ;
   - `GUILD_CHECKOUT_RETURN_ORIGINS` : origines autorisées pour le retour après paiement, séparées par des virgules,
     ex. `https://troistiers.space,http://localhost:4321` ; les aperçus `*.lovableproject.com` et `*.lovable.app`
     sont acceptés par défaut (`GUILD_CHECKOUT_RETURN_SUFFIXES` pour changer cette liste).
2. **Déployer** la migration et les deux fonctions.
3. **Webhook Stripe** (tableau de bord Stripe de Trois-Tiers → Développeurs → Webhooks) :
   - adresse : `https://anzeimppqytonfxrnqxp.supabase.co/functions/v1/guild-euro-webhook?account=GUILD`
   - événements : `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
     `customer.subscription.updated`, `customer.subscription.deleted`.
   - copier le secret de signature dans `STRIPE_WEBHOOK_SECRET_GUILD`.
4. **Formules** : exécuter `docs/trois-tiers/cotisations.sql` en remplaçant `<GUILD_ID>`.
5. **Tester** avec la carte de test Stripe `4242 4242 4242 4242` : l'adhésion doit passer à `active`,
   avec `current_period_end` dans un an, et le badge « Adhérent » doit apparaître avec la même date d'expiration.

## Appel depuis un client (ChangeTheGame ou troistiers.space)

```ts
const { data } = await supabase.functions.invoke("guild-euro-checkout", {
  body: {
    guild_id: "<GUILD_ID>",
    plan_code: "partenaire_beneficiaire",
    small_places: 3,           // lieux portés de moins de 20 usagers
    large_places: 2,           // lieux portés de 20 usagers ou plus
    return_url: "https://troistiers.space/membre",
  },
});
window.location.href = data.url; // page de paiement Stripe
```

Exemple : 350 € + 3 × 60 € + 2 × 100 € = 730 € par an.

## Formule unique « Adhésion » : packs et places (décision du 3/12/2026)

Migration `20261203210000_membership_packs.sql`. Un pack est une formule avec un `pack_type`
(adhérent, lieu, organisation, réseau, acteur public, acteur privé). Les formules sans type ne changent pas.

- **Montants** : tous réglés par la guilde (Réglages → cotisation en euros). « Ajouter les packs d'adhésion » les
  préremplit (100 € ; 300 € pour les acteurs), à modifier avant d'enregistrer. Le code n'en fixe aucun.
- **Prix** = montant de base + prix de la place en plus × (places − places comprises). Calcul commun à l'écran et au
  serveur : `src/lib/membershipPacks.ts`, copié dans `_shared/membership-packs.ts` (un test vérifie la copie).
  La cotisation comprend toujours la personne qui paie, même si elle représente une organisation (décision du 3/12).
- **Codes** : la première place revient à la personne qui paie, les autres deviennent des codes, pour un réseau
  aussi (huit lieux = neuf places). Chaque code donne la formule choisie dans « Adhésion reçue par chaque place transmise ».
- **Appel** : `guild-euro-checkout` avec `{ plan_code, places }` au lieu de `extra_persons`, `small_places`, `large_places`.
- **Anciennes formules** : « Retirer les anciennes formules » les enlève de la vente et propose le pack qui remplace chacune.
- **Adhésions en cours** : « Voir les adhésions à convertir » montre la liste, puis convertit après confirmation
  (`guild-plan-conversion`, admins de la guilde). Chacun garde sa période payée, au niveau N2. Stripe n'est débité de rien :
  l'abonnement s'arrête à l'échéance et la personne choisit un pack. Les badges de l'ancienne formule prennent fin, les codes
  non utilisés donnent le nouveau pack. Relançable ; les paiements en retard sont laissés de côté.
  Correspondance : citoyen, accompagnant freelance → Adhérent ; lieux → Lieu ; organisation d'accompagnement,
  partenaire allié → Organisation ; partenaire bénéficiaire → Réseau.
- **Limite** : une personne convertie qui réactive son renouvellement dans le portail Stripe garde l'ancien prix.
  Elle ne peut reprendre le même pack qu'après l'échéance : renouvellement anticipé et e-mail d'invitation à l'étape 8.

**Ordre à respecter en production pour Trois-Tiers.** troistiers.space ne connaît que les anciens identifiants
(`correspondances_ctg` dans `communaute.yaml`) : retirer les formules avant d'adapter le site vide sa page « Adhérer »,
et un pack inconnu y est lu comme « citoyen ». Adapter le site d'abord, puis ajouter les packs,
retirer les formules et convertir les adhésions.

Pas encore géré : badges des packs et leur validation (étape 4), espace du lead et places reprises (étape 5),
changement du nombre de places en cours d'année.

## Codes solidaires et paiement sur facture (étape 3)

Migration `20261204090000_solidarity_codes_and_invoices.sql`. Réglages → cotisation en euros, admins seulement.

**Codes solidaires** (`guild_solidarity_codes`, `guild_solidarity_code_uses`)
- Réduction en euros, valable pour tous les packs : nombre d'utilisations, date de fin, note. Une utilisation par personne.
- Première année par défaut ; `on_renewals` garde la réduction aux renouvellements. Montant fixé à la création :
  pour le changer, suspendre le code et en créer un autre.
- Le code est réservé pendant le paiement (une heure) et compté quand le paiement est reçu (`use_solidarity_code`).
- `guild-euro-checkout` accepte `solidarity_code` ; avec `preview: true`, il renvoie seulement
  `{ amount_cents, renewal_cents, currency }`. Les erreurs portent un `code` (`solidarity_invalid`, `solidarity_exhausted`…).

**Factures** (`guild_invoice_orders`, `guild_invoice_settings`)
- Formules marquées « Sur facture » (`invoice_allowed`). Bas de facture (IBAN, mention de TVA) et délai : réglés par la guilde.
- `guild-euro-invoice` : `create` (mêmes champs que le paiement par carte, plus `billing`), `mark_paid` (admin), `cancel` (payeur ou admin).
- Stripe émet la facture (abonnement `send_invoice`). L'adhésion et les codes des places ne sont créés qu'au paiement :
  « Virement reçu » par un admin, ou paiement en ligne de la facture. Les 12 mois courent depuis la date de facture.
- Pas encore géré : suivi des factures de renouvellement dans cette liste et délai de grâce (étape 8).

Fonctions à déployer : `guild-euro-checkout`, `guild-euro-invoice`, `guild-euro-webhook`, `guild-euro-confirm`,
`guild-membership-redeem`, `guild-membership-reminders`, `guild-plan-conversion`.

## Page « Je veux rejoindre » (étape 4)

Adresse : `/rejoindre/<id de la guilde>?retour=<page du site>`. Le retour n'est suivi que s'il mène, en https, au site web
de la guilde, à un autre site autorisé par ses admins, ou à un de leurs sous-domaines. Textes et sites : Réglages → Cotisation. Connexion par lien e-mail (parcours `/portail`).

- Parcours : pour qui → lieu ou organisation → paiement. La même page sert à compléter un pack payé ou reçu par code, à
  utiliser un code et à retrouver les codes à transmettre.
- Migration `20261204120000_membership_onboarding.sql` : badges des packs (`pack_default_badges`), `entity_roles.needs_validation`,
  `guild_badge_validations`, `guild_pack_entities`, `companies.registration_number`, `guilds.join_page`.
- Badges par pack : adhérent {adherent} ; lieu {adherent, lieu*} ; organisation {adherent, lead_organisation} ; réseau
  {adherent, reseau} ; acteur public {adherent, lead_organisation, acteur_public*} ; acteur privé {adherent,
  lead_organisation, acteur_prive}. `*` : attend la coordination, sans bloquer l'adhésion. Changer de lieu,
  d'organisation ou de territoire remet le badge en attente.
- Chercher avant de créer : nom, site web, numéro d'entreprise. Le même numéro est toujours refusé ; le même nom ou le même
  site demande une confirmation. Les lieux de Space2 sont déjà des guildes, donc trouvés ; `agent-sync` relie un lieu créé à
  la main (même nom, et même site ou commune) au lieu d'en faire un double.
- Fiche sans responsable : la coordination valide la réclamation. Fiche avec responsable : il répond ; la coordination
  aussi, si la fiche est déjà reliée à la guilde. Rien n'est envoyé ni accordé avant que le pack soit actif.
- Le lien avec la guilde (`guild_entity_links`) apparaît quand tout est validé et finit avec le pack.
- `guild-member-profile` renvoie en plus `packs` et `badges_en_attente`.

## Codes d'adhésion : payer pour d'autres (décision du 19/11/2026)

Un payeur (organisation d'accompagnement, GAL partenaire bénéficiaire) paie des places en plus de sa propre adhésion.
À l'activation du paiement, **un code par place** est créé (`guild_membership_codes`, format `XXXX-XXXX-XXXX`).
Le payeur distribue ses codes ; chaque bénéficiaire saisit le sien avec son propre compte et devient adhérent.

| Élément | Rôle |
| --- | --- |
| `supabase/migrations/20261120100000_guild_membership_codes.sql` | Table des codes ; formule donnée à chaque type de place (`small_place_plan_code`, `large_place_plan_code`, `extra_person_plan_code`) |
| `supabase/functions/guild-membership-redeem` | `POST { code }` : utilise un code pour la personne connectée |
| `supabase/functions/guild-membership-codes` | `GET ?guild_id=` : codes achetés par la personne connectée (utilisé ou non, sans dire par qui) |

- Formule du bénéficiaire : lieux portés → `lieu_moins_20` / `lieu_20_et_plus` ; personne supplémentaire → formule du payeur.
- Les bénéficiaires partagent l'abonnement Stripe du payeur : renouvellement → prolongés ; impayé ou résiliation → même statut.
- Un code ne sert qu'une fois ; refusé s'il est expiré, s'il est utilisé par le payeur lui-même, ou si la personne a déjà
  sa propre cotisation en cours. Le payeur reçoit une notification quand un code est utilisé.
- Pas encore géré : changer le nombre de places en cours d'année, retirer un code déjà utilisé.

## Packs de questions (bibliothèque, décision du 20/11/2026)

Au-delà des 50 questions par mois comprises dans l'adhésion, un membre de la guilde achète un pack,
payé une fois sur le même compte Stripe que les cotisations : **50 questions pour 5 €, 200 questions
pour 15 €, sans limite de durée** (`docs/trois-tiers/packs-questions.sql`).

- Migration `20261120150000_guild_credit_packs.sql` : `guild_credit_packs` (packs proposés),
  `guild_credit_purchases` (achats et solde restant), `guild_credit_uses` (journal), fonctions serveur
  `guild_credit_balance` et `consume_guild_credits` (décompte atomique, jamais au-delà du solde ;
  réservées à la clé service_role).
- `guild-credits-checkout` : `{ guild_id, pack_code, return_url }` → page Stripe (paiement unique ;
  réservé aux membres de la guilde ; fermé si le paiement en euros de la guilde est désactivé).
- Crédit : `guild-euro-webhook` (`checkout.session.completed`, `checkout.session.async_payment_succeeded`)
  et `guild-euro-confirm` au retour (`session_id`), idempotents (une session ne crédite qu'une fois).
- `guild-credits` : `{ action: "balance", guild_id }` → solde, achats, packs ;
  `{ action: "consume", guild_id, amount, reason }` → décompte (appelé par le site après une réponse).
- Mise en place : exécuter la migration puis `packs-questions.sql` ; déployer `guild-credits`,
  `guild-credits-checkout`, `guild-euro-webhook` et `guild-euro-confirm` ; dans Stripe, ajouter
  l'événement `checkout.session.async_payment_succeeded` au webhook existant.
- Test SQL hors Supabase : `supabase/tests/guild_credit_packs.sql` (mode d'emploi en tête du fichier).

## Limites connues

- Un seul badge par rôle et par personne (contrainte existante) : le badge « actif » à portée multiple viendra ensuite.
- Les fonctions n'ont pas pu être vérifiées par `deno check` depuis l'environnement de développement (esm.sh inaccessible) ;
  la migration a été validée par un analyseur SQL, pas sur une base réelle.
