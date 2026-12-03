# Réglages d'une guilde : inventaire et rubriques

Étape 1 du chantier « adhésions, packs et onboarding » (décembre 2026). Aucun réglage n'est supprimé : ils sont rangés
en six rubriques, et ceux qui ne servent pas à une guilde en euros sont masqués.
Le rangement est dans `src/lib/guildSettingsSections.ts` ; les adresses `?tab=…` ne changent pas.

| Rubrique | Pages (`?tab=`) | Contenu |
| --- | --- | --- |
| Identité | `identity`, `features`, `services`, `services-display`, `availability`, `documents` | Nom, visuels, description, type, lieu physique, thèmes, territoires, liens ; outils proposés |
| Adhésion | `membership`, `membership-contributions`, `adherents`, `applications` | Entrée libre ou candidature, cotisation en euros ou en Coins, formules, codes solidaires, virements, droits des membres ; adhérents par payeur, demandes à décider, échéances et journal (`adhesions-sieges.md`) |
| Membranes et accès | `members`, `roles`, `access`, `governance`, `defaults` | Membres ; badges (`roles` : description, niveau, durée, catégories d'appartenance, `adhesions-sieges.md`) ; accès aux quêtes, entités administratrices, décisions et votes |
| Entités liées | `partnerships`, `seats` | Liens (ci-dessous) et partenariats ; adhésions de cette entité aux autres guildes (`adhesions-sieges.md`) |
| Intégrations | `website`, `mcp`, `agent` | Site relié et visibilité web, clés d'accès, agent |
| Économie interne | `billing`, `accounting` | Coins et crédits, valeur des contributions, sorties |

Une guilde en euros (`euro_membership_enabled`) ne voit pas l'économie interne dans le menu. Un bouton l'affiche, et un
lien direct y mène toujours. Les prix en Coins sont masqués de la même façon et ne sont pas réécrits à l'enregistrement.

## Colonnes de `guilds` à revoir à l'étape 10

Relevé par recherche de texte dans l'application, les fonctions et les migrations : à revérifier avant toute suppression.

- **Plus lues par l'application** : `claimed_by`, `quest_access_levels`, `quest_access_plans`, `quest_access_role_ids`.
- **Réglables, mais lues seulement par leur propre écran** : `redistribution_percent`, `member_xp_bonus_percent`,
  `cash_multiplier`, `sales_commission_default_pct`, `evidence_required_override`.
- **Écran sans effet** : dans `defaults`, l'accès aux pods et les thèmes et territoires par défaut ne sont pas
  enregistrés (seul le réglage OCU l'est). Dans `governance`, l'interrupteur du seuil d'amendement non plus.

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
