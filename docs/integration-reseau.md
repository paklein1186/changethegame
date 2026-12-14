# Intégrer un réseau par son IA

Une personne demande à son assistant IA (Claude, ChatGPT, Le Chat… tout assistant compatible MCP) de faire entrer son réseau apprenant sur changethegame. L'assistant lit les documents de la personne avec ses propres accès, prépare un **dossier d'intégration** et le dépose comme brouillon par le connecteur changethegame. La personne le vérifie sur `/integrer/<id>` : rien n'est créé avant sa validation.

Lot 1 (ce document) : l'organisation, son territoire, ses projets comme quêtes et leurs besoins. Les savoir-faire, cercles de pratique, rencontres (lot 2), lieux et invitations (lot 3) restent dans le dossier mais ne sont pas encore créés ; la page les signale.

## Décisions (PA, 10 décembre 2026)

- **Qui peut intégrer un réseau.** Tout le monde peut préparer un dossier. Si le réseau existe déjà, seuls ses administrateurs le complètent ; une fiche importée se revendique d'abord (`claim_auto_guild`). Sinon la personne crée la guilde et en devient l'administratrice ; la guilde reste « intégrée par un membre » (`integration_records.confirmed_by` vide) jusqu'à ce qu'une deuxième personne du réseau confirme, dans un lot suivant.
- **Savoir-faire** : entreront « à confirmer », comme les capacités que le moteur déduit (lot 2).
- **Quêtes** : visibles tout de suite avec l'accès par défaut de la guilde ; la personne peut en garder une en brouillon ligne par ligne.
- **Brouillons** : lus par la seule personne qui les a déposés, 30 jours au plus (nettoyage quotidien), supprimés à la validation.
- **Format** : publié sous licence libre une fois le lot 1 essayé avec un vrai réseau.

## Le format `ctg-integration/0.1`

Schéma de référence : `src/lib/integration/format.ts` (zod), partagé par le connecteur et la page.

```json
{
  "format": "ctg-integration/0.1",
  "prepare_par": {
    "assistant": "Claude",
    "le": "2026-12-10"
  },
  "organisation": {
    "nom": "Réseau apprenant (exemple)",
    "type": "reseau_apprenant",
    "site": "https://exemple.org",
    "logo": {
      "url": "https://exemple.org/images/logo.png",
      "source": "exemple.org (en-tête du site)"
    },
    "reseaux": {
      "linkedin": "https://www.linkedin.com/company/exemple",
      "instagram": "https://www.instagram.com/exemple",
      "source": "exemple.org (pied de page)"
    },
    "thematiques": [
      "land-regeneration",
      "transformative-education"
    ],
    "presentation": {
      "texte": "Texte repris du site.",
      "source": "exemple.org/qui-sommes-nous"
    },
    "territoire": {
      "nom": "Province de Namur",
      "code": "BE-WNA"
    }
  },
  "quetes": [
    {
      "titre": "Jardins-écoles dans 5 communes",
      "description": "Résumé repris du rapport d'activité.",
      "statut": "en_cours",
      "nature": "projet",
      "thematiques": [
        "land-regeneration"
      ],
      "dimensions": [
        "territorial",
        "impact_environnemental",
        "communaute",
        "multi_acteurs"
      ],
      "vitrine": {
        "raison": "Cinq communes, leurs écoles et des maraîchers partagent un même jardin-école : la méthode est décrite pour être reprise.",
        "source": "rapport-2026.pdf, p. 6"
      },
      "image": {
        "url": "https://exemple.org/images/jardins-ecoles.jpg",
        "source": "exemple.org/projets/jardins-ecoles"
      },
      "source": "rapport-2026.pdf, p. 4",
      "besoins": [
        {
          "titre": "Animateur·rice nature, 2 jours par mois",
          "categorie": "SKILLS",
          "source": "note-jardins-ecoles.docx"
        }
      ]
    }
  ],
  "manquant": [
    "budget par projet"
  ]
}
```

| Champ | Règle |
|---|---|
| `organisation.type` | `reseau_apprenant` (guilde NETWORK), `collectif` (COLLECTIVE), `association`, `cooperative`, `entreprise`, `autre` (GUILD) |
| `organisation.territoire.code` | code officiel du référentiel des territoires (ISO 3166-2, `FR:89206`) ; sinon le nom exact. Un territoire introuvable n'est pas créé. |
| `quetes[].statut` | `en_cours` → IN_PROGRESS, `ouverte` → OPEN, `idee` → IDEA |
| `besoins[].categorie` | les catégories des besoins saisis à la main (GENERAL, SKILLS, FUNDING, TOOLS, MENTORSHIP, VISIBILITY, PARTNERSHIPS, VOLUNTEER) |
| `source` | chaque présentation, quête et besoin cite le document ou la page d'où il vient |
| `organisation.logo`, `quetes[].image` | adresse https directe d'une image que le réseau publie lui-même (logo de l'en-tête, photo ou og:image de la page du projet), avec la page en `source` ; jamais d'image générée ou de banque d'images. La personne coche chaque image, et une adresse qui ne mène à aucune image n'est pas reprise. Écrites dans `guilds.logo_url` et `quests.cover_image_url`. |
| `organisation.reseaux` | pages LinkedIn, Instagram et X de l'organisation (jamais d'une personne), sur le domaine du réseau ; écrites dans `guilds.linkedin_url`, `instagram_url`, `twitter_url` |
| `thematiques` | 5 slugs au plus du catalogue `topics`, que `describe_integration_format` renvoie ; écrits dans `guild_topics` et `quest_topics`, un slug inconnu est ignoré |
| `quetes[].nature` | `projet` → PROJECT (par défaut), `mission` → MISSION, `methode` → METHODOLOGY (aussi listée dans Formations si elle est publique ou réservée aux membres). Une méthodologie est une manière de faire réutilisable que d'autres peuvent appliquer : un format d'atelier, une fresque, un jeu, un guide, un protocole. Ce n'est ni un projet, ni une offre de service, ni la création d'une structure, ni une formation ou une découverte ponctuelle, ni un programme de recherche ; dans le doute, l'assistant ne choisit pas `methode` (décision de PA, 14 décembre 2026). Une méthodologie qui a déjà sa fiche (`search_methodologies`) n'entre pas dans le dossier. Le format ne crée pas encore de fiche Méthodologie : une méthodologie absente reste une quête `methode`, que `convert_methodology_quests` peut reprendre en fiche. Texte partagé par les outils : `src/lib/methodologyDefinition.ts`. |
| `quetes[].dimensions`, `quetes[].vitrine` | la consigne de PA (12 décembre 2026) : retenir d'abord les projets territoriaux ou à impact social et environnemental, avec une communauté, des coopérations ou plusieurs acteurs, contributifs, qui mériteraient une vitrine ou pourraient en inspirer d'autres. Affichés à la revue pour aider la personne à choisir ; pas encore enregistrés sur la quête. |
| `manquant` | ce que l'assistant a cherché sans le trouver : ces champs restent vides, jamais de texte de remplissage |

Limites : 30 quêtes, 20 besoins par quête, 200 Ko par dossier, 12 dossiers en attente par personne (un dossier validé ou supprimé libère sa place, un dossier mis en attente la garde). Aucune donnée personnelle dans le lot 1.

## La page publique

`/integrer` (`src/pages/IntegrateNetwork.tsx`, décision de PA du 11 décembre 2026) explique à un réseau comment brancher son assistant : adresse du connecteur à copier, demande à copier, ce qui est créé, ce que deviennent ses documents, et un message d'invitation qui porte le lien de la page. Une personne connectée y retrouve ses dossiers en attente. Elle est liée depuis la home, le pied de page public et les réglages du connecteur d'une guilde.

## Le connecteur

Trois outils s'ajoutent au serveur MCP personnel (`src/lib/mcp/`, OAuth : ils agissent comme la personne connectée, sous ses règles d'accès) :

- `describe_integration_format` : le format, ses règles et l'exemple.
- `find_existing` : guildes de même nom ou même site (`find_integration_matches`), noms proches, et territoire par code ou nom.
- `propose_integration` : valide le dossier, l'enregistre par `save_integration_draft` (un nouvel envoi pour la même organisation remplace le brouillon) et renvoie le lien de vérification.

## La validation

La page `/integrer/<id>` (`src/pages/IntegrationReview.tsx`) calcule l'état de chaque ligne (`src/lib/integration/plan.ts`), laisse corriger titres et descriptions, puis crée tout avec les écritures d'une création à la main (`src/lib/integration/apply.ts`) : guilde et administratrice, territoire, quêtes (hôte et affiliation de la guilde), besoins. L'avancement est noté dans le brouillon après chaque écriture : une reprise après une erreur ne recrée rien. `finish_integration` garde la trace dans `integration_records` (ids créés et leurs sources, assistant, personne qui a validé, jamais le contenu du dossier) et supprime le brouillon.

Tests : `src/lib/__tests__/integration.test.ts`, `src/pages/__tests__/IntegrationReview.test.tsx`, et `supabase/tests/integration_drafts_rls.sql` sur une base de test.

## Formes du dossier (format 0.1 étendu, décisions de PA des 12 et 13/12/2026)

- **Porteur** (`organisation.porteur`) : `guilde` (réseau ou collectif qui rassemble des membres : rencontres,
  décisions, quêtes partagées), `organisation` (structure qui cherche visibilité, partenariats ou financements :
  entreprise, banque éthique, fondation, collectivité ; jamais une guilde), ou `les_deux` (l'organisation et la guilde
  de sa communauté : l'organisation en devient la structure porteuse, lien `holder` par `request_guild_link`, une seule
  par guilde, jamais une guilde ; ses quêtes co-portées). La personne confirme à la revue ; une
  organisation de même nom n'est jamais recréée (`find_integration_actor_matches`). Une validation sans guilde se
  termine par `finish_integration_org` (trace sur `integration_records.company_id`).
- **Projets** (`quetes[].forme`) : une quête est une mission précise avec un `objectif` (et une `echeance` si les
  documents la donnent) ; sans objectif elle arrive décochée et ne se valide pas tant que la personne ne l'a pas
  écrit. Un lieu (`lieu`, jardin, tiers-lieu) ou un groupe (`collectif`) devient une guilde reliée au réseau du
  porteur, sans besoins ; un lieu arrive décoché.
- **Acteurs** (`acteurs[]`, rôle financeur, partenaire, sponsor ou lieu, avec les titres des quêtes soutenues) :
  ceux qui ont une fiche sont reliés à ces quêtes par `request_quest_link`, en attente de leur accord. Les autres,
  si la personne les garde cochés, reçoivent une fiche d'organisation à la validation (décision de PA du
  2026-12-13) : `create_actor_company` la crée sans gestionnaire (`awaiting_claim`), à l'id que la page a choisi
  (le texte d'invitation, copié avant, y mène), reprend une fiche du même nom ou du même site, et ses liens attendent.
  La structure demande à la gérer (`request_company_claim`), un admin de la plateforme décide (`decide_company_claim`,
  « À traiter »). Décochés, rien n'est créé.
- **Fiches déjà connues** (décisions de PA du 2026-12-13) : une guilde, une organisation, un projet ou un acteur de
  même nom est repris par défaut, mais la personne peut dire « ce n'est pas la même » (une nouvelle fiche est créée ;
  pour un acteur, `create_actor_company(…, p_distinct => true)` ne reprend pas la fiche homonyme) ou « choisir une
  autre fiche » par son nom (`search_integration_entities`, SECURITY INVOKER : une quête cachée reste cachée). Les
  titres corrigés sont revérifiés 600 ms après la dernière frappe. Quand la guilde ou l'organisation porteuse existe
  et que la personne l'administre, la page propose de **mettre à jour la fiche** (`src/lib/integration/pageUpdate.ts`) :
  présentation, logo, site et réseaux qui diffèrent ; un champ vide est coché d'office, un champ rempli n'est remplacé
  que si la personne le coche. L'écriture passe par RLS et la ligne relue le prouve. Test :
  `supabase/tests/integration_review_choices.sql`.
- **Mise en attente** : `integration_drafts.held_at` retire un dossier de « À traiter » ; il reste sur
  `/integrer#mes-dossiers` et expire toujours au bout de 30 jours.
