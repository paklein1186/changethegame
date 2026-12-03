# Adhésions par sièges : modèle de données

Décembre 2026, remplace les packs. Seules les personnes adhèrent. Une entité (lieu, collectif, réseau, organisation) peut
acheter des sièges ; chaque siège fait adhérer une personne. Rien n'est propre à une guilde : montants et libellés sont
des réglages (`guild_membership_plans`).

| Question | Où | Règle |
| --- | --- | --- |
| Cette entité est-elle liée à la guilde ? | `guild_entity_links` | Type, statut, date de fin ; voir `reglages-guilde.md` |
| Qui adhère ? | `user_guild_plans` | Écrit par le serveur seulement |
| Qui paie ce siège, pour qui ? | `guild_membership_codes` | Un siège par ligne ; le code est le jeton d'accès |
| Qui appartient à quelle entité ? | `guild_affiliations` | Une ligne `membre` (le badge), une ligne `referent` en plus pour la personne qui gère |
| Qui a changé quoi ? | `guild_affiliation_events` | Écrit par les fonctions seulement, ne s'efface pas |

## Sièges

- `payer_entity_*` : l'entité à qui le siège appartient. `payer_user_id` : la personne qui a commandé, pour l'historique.
  Supprimer son compte ne supprime plus les sièges.
- `destination` : `membres` donne le badge de l'entité qui paie ; `tiers` ne le donne pas, l'occupant nomme la sienne dans
  `occupant_entity_*`. Vide pour les places achetées avant ce modèle et pour un siège offert entre personnes.
- Le lien de paiement n'est jamais un lien entre entités : un GAL qui paie ne devient pas le lieu de ceux qu'il soutient.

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

- Tests de sécurité : `supabase/tests/entity_affiliations_rls.sql` (transaction annulée à la fin).
- Retour en arrière : `supabase/rollbacks/20261206090000_entity_affiliations.sql`, à lancer à la main.
