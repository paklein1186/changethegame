# Besoins d'un lieu remontés par les entretiens Space2

Décision de PA, 2026-12-14. troistiers.space (Space2) mène des entretiens avec les personnes d'un lieu. Quand un
entretien révèle de nouveaux besoins d'accompagnement, Space2 les envoie à changethegame.

changethegame est la source des besoins : un besoin vit dans une quête (le chantier), jamais seul. Les besoins reçus
sont rangés comme **propositions** dans « Mon espace › Mon assistant » de la personne interviewée, avec une quête
suggérée ; une personne du lieu choisit la quête (ou en crée une) et publie. **Rien n'est publié par Space2.**

Migration : `supabase/migrations/20270117220000_propose_lieu_needs.sql` (retour en arrière dans
`supabase/rollbacks/`). Test : `supabase/tests/propose_lieu_needs_rls.sql`.

## Appel

```
POST https://<projet>.supabase.co/rest/v1/rpc/propose_lieu_needs
Authorization: Bearer <jeton changethegame de la personne>
apikey: <clé anon>
Content-Type: application/json

{
  "p_guild_id": "<id de la guilde du lieu>",
  "p_items": [
    {
      "kind": "besoin",
      "title": "Trouver un financement pour le four à pain",
      "category": "FUNDING",
      "source": "Entretien Space2 du 2026-12-14",
      "source_visibility": "interne",
      "description": "Facultatif"
    }
  ],
  "p_origin": "space2"
}
```

- **Identité** : le jeton est celui de la personne elle-même ; la fonction lit l'appelant dans `auth.uid()` et ne
  prend aucun identifiant de personne en paramètre. La clé de service n'est pas acceptée comme substitut (sans
  personne connectée, l'appel est refusé). Les visiteurs sans compte (`anon`) n'ont pas le droit d'exécuter la fonction.
- **Qui** : un membre du lieu (`guild_member_level(guilde, personne) >= 2` : admin, créateur, membre d'une guilde sans
  cotisation, adhérent à jour, badge de niveau 2 ou plus). La guilde ne doit pas être supprimée.
- **`p_origin`** : `space2` seulement (liste fermée ; défaut `space2`).

### Chaque besoin

| Champ | Règle |
| --- | --- |
| `kind` | `besoin` obligatoire ; tout autre type est ignoré (`skipped`). |
| `title` | 1 à 200 caractères après suppression des espaces autour ; sinon ignoré. |
| `category` | `FUNDING`, `SKILLS`, `VISIBILITY`, `PARTNERSHIPS`, `VOLUNTEER`, `TOOLS`, `MENTORSHIP` ou `GENERAL` (casse indifférente) ; toute autre valeur devient `GENERAL`. |
| `source` | Facultatif, tronqué à 500 caractères. Affiché à la personne (« Source : … »). |
| `source_visibility` | `public` seulement si la source est publique ; toute autre valeur (ou rien) vaut `interne`. |
| `description` | Facultatif, 2000 caractères au plus ; au-delà, le besoin est ignoré. |

`p_items` est un tableau de 1 à 20 besoins.

## Réponses

`200` avec :

```json
{ "received": 3, "created": 2, "skipped": 1,
  "skipped_items": [{ "title": "…", "reason": "déjà proposé" }] }
```

`skipped_items` (en plus du contrat initial) donne la raison de chaque besoin ignoré : `seul le type « besoin » est
accepté`, `titre de 1 à 200 caractères`, `description de 2000 caractères au plus`, `déjà proposé`, `déjà ouvert dans
une quête du lieu`, `60 besoins par jour au plus`.

Erreurs (réponse non 2xx de PostgREST, corps `{ code, message, details, hint }`) :

| Code | HTTP | Cas |
| --- | --- | --- |
| `42501` | 401/403 | Pas de personne connectée ; pas le droit d'exécuter (anon) ; guilde absente ou supprimée (« Lieu introuvable … ») ; l'appelant n'est pas membre du lieu (« Seuls les membres du lieu remontent ses besoins »). |
| `22023` | 400 | `p_origin` inconnu ; `p_items` n'est pas un tableau de 1 à 20 éléments. |
| `54000` | 500 (PostgREST rend 500 pour la classe 54) | 60 besoins de lieu déjà créés par cette personne dans les dernières 24 heures ; ou 200 propositions attendent déjà sa décision. |

## Limites

- 20 besoins par appel.
- 60 besoins de lieu **créés** par personne sur 24 heures glissantes, toutes provenances confondues (les besoins ignorés
  ne comptent pas). Un appel qui franchit la limite crée ce qui tient et ignore le reste ; l'appel suivant est refusé
  (`54000`).
- 200 propositions en attente par personne (règle commune à toutes les propositions de l'assistant).
- Une proposition non traitée expire après 30 jours.

## Doublons

Un besoin est ignoré (`skipped`) quand, après normalisation du titre (minuscules, accents retirés, ponctuation
ramenée à des espaces) :

- la même personne a déjà, pour ce lieu, une proposition de besoin **en attente** de même titre ; ou
- une quête du lieu (rattachée par `guild_id` ou co-portée par la guilde) a déjà un besoin **ouvert** de même titre,
  que la personne peut voir.

Une proposition écartée ou publiée ne bloque pas un nouvel envoi ; un besoin publié est ensuite bloqué par la seconde
règle tant qu'il est ouvert.

## Quête suggérée

Pour chaque besoin, changethegame suggère la quête du lieu (ouverte, non supprimée, non close) où la personne peut
ajouter un besoin — celles dont elle est responsable, comme à la création manuelle — qui partage le plus de mots
(4 lettres et plus, mots courants exclus) avec le titre et la description du besoin, puis la plus récemment active.
Aucune suggestion quand la personne ne gère aucune quête du lieu. La suggestion n'est qu'un préréglage : la personne
choisit.

## Côté changethegame

- Stockage : `assistant_proposals` (`user_id` = la personne, `guild_id` = le lieu, `quest_id` vide, `kind = 'besoin'`,
  `origin = 'space2'`, `assistant = 'troistiers.space'`, `payload = { title, description, category, suggested_quest_id }`).
- « À traiter » (`home_pending_actions`) les compte comme les autres propositions de l'assistant, sur le lieu.
- Écran : Mon espace › Mon assistant, carte « Besoins remontés par l'entretien Space2 », groupés par lieu. Pour chacun :
  choix de la quête (préréglé sur la suggestion), « Publier » (écrit le besoin dans `quest_needs` avec les droits de
  la personne, par `applyProposal`), « Créer une quête » (admin du lieu) ou « Proposer une quête » à sa coordination
  (`propose_guild_quest`), « Écarter ».
