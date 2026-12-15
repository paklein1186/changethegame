-- Import des fiches AGORA dans changethegame : 125 méthodologies (129 fiches, 4 doublons écartés), leurs liens, les
-- pages à revendiquer des sources qui n'en ont pas, et l'agent « AGORA » qui porte les lieux importés.
-- SQL ponctuel, pas une migration : à exécuter une fois en production avec les droits du service (éditeur SQL de
-- Lovable ou de Supabase). Généré par build.py (même dossier) : ne pas modifier à la main, relancer build.py.
--
-- Avant de lancer : remplir v_steward (ci-dessous), l'identifiant de profil (user_id) de la personne gardienne des
-- fiches ; elle gère aussi l'agent AGORA, donc décide des revendications des lieux importés.
--
-- Prérequis : migrations 20270117230000_methodologies, 20270118190000_methodology_facets_more,
-- 20270118100000_methodology_translations, 20270116160000_actor_companies, 20270117235000_guild_network et
-- 20270118120000_company_to_guild (guilds.created_by_user_id facultatif : les lieux importés n'ont pas de créateur).
--
-- Rejouable : une fiche déjà importée est retrouvée par la note de sa version (« import AGORA agora-N ») et mise à jour
-- seulement si son texte a changé et que personne ne l'a modifiée depuis ; les pages créées ont un identifiant fixe
-- (tiré de la clé de la source) ; usages et documents ne sont ajoutés qu'une fois.
--
-- Territoires : chaque page créée est placée dans son pays seulement (territories.official_code, ISO 3166-1), jamais
-- sa ville ; aucun territoire n'est créé, un pays absent est signalé ; les pages existantes reprises ne sont pas
-- touchées.


DO $agora_import$
DECLARE
  v_steward uuid := 'd09f73a7-86c1-4862-ba19-98f4a4d0b4dc'; -- À REMPLIR : user_id du profil gardien·ne des fiches importées

  v_data jsonb := $agora_data$
{
 "license": "à confirmer avec la source (fiche AGORA)",
 "agent": {
  "id": "e07ed98d-eefd-5bb9-a478-bb2982bcc5a6",
  "name": "AGORA",
  "description": "Agent d'import des fiches AGORA (méthodologies) : il crée les pages des lieux cités par les fiches, à revendiquer par ces lieux.",
  "system_prompt": "Agent d'import, sans conversation : il ne fait que porter les pages de lieux importées depuis les fiches AGORA, en attendant que chaque lieu revendique la sienne."
 },
 "sources": [
  {
   "key": "empreintes",
   "id": "18894c84-d4ee-5bd8-ad41-6d461bb82ce7",
   "type": "COMPANY",
   "names": [
    "Empreintes asbl",
    "Empreintes"
   ],
   "exact_names": [],
   "website": "https://www.empreintes.be/",
   "match_site": true,
   "description": null,
   "country": "BE"
  },
  {
   "key": "bep",
   "id": "8cc040b6-e152-5bd1-a21d-f1402b580f04",
   "type": "COMPANY",
   "names": [
    "BEP – Bureau économique de la province de Namur",
    "BEP"
   ],
   "exact_names": [],
   "website": "https://www.bep.be/",
   "match_site": true,
   "description": null,
   "country": "BE"
  },
  {
   "key": "ecoconso",
   "id": "af06a359-9253-5297-ac85-28ab580e9b28",
   "type": "COMPANY",
   "names": [
    "écoconso asbl",
    "écoconso"
   ],
   "exact_names": [],
   "website": "https://ecoconso.be/",
   "match_site": true,
   "description": null,
   "country": "BE"
  },
  {
   "key": "ecotopie",
   "id": "6cd672d3-35ff-5677-9783-9e7121d34628",
   "type": "COMPANY",
   "names": [
    "Écotopie asbl",
    "Écotopie"
   ],
   "exact_names": [],
   "website": "https://ecotopie.be/",
   "match_site": true,
   "description": null,
   "country": "BE"
  },
  {
   "key": "helvetiq",
   "id": "a7ce292f-5d71-539e-929a-6de0f7eeec18",
   "type": "COMPANY",
   "names": [
    "Helvetiq"
   ],
   "exact_names": [],
   "website": "https://helvetiq.com/",
   "match_site": true,
   "description": "Éditeur de jeux et livres.",
   "country": "CH"
  },
  {
   "key": "subverti",
   "id": "5f5dc301-d68b-5b2e-a145-de551010be67",
   "type": "COMPANY",
   "names": [
    "Subverti"
   ],
   "exact_names": [],
   "website": "https://subverti.com/",
   "match_site": true,
   "description": "Plateforme et éditeur de jeux écologiques (Biomos).",
   "country": "FR"
  },
  {
   "key": "dontpanic",
   "id": "e84e24f6-d9da-5d81-8e26-c8b3288926e9",
   "type": "COMPANY",
   "names": [
    "Don't Panic Games"
   ],
   "exact_names": [],
   "website": "https://www.dontpanicgames.com/",
   "match_site": true,
   "description": "Éditeur du jeu Kodama.",
   "country": "FR"
  },
  {
   "key": "blueorange",
   "id": "71576559-23af-52e2-bf75-3241e99defc7",
   "type": "COMPANY",
   "names": [
    "Blue Orange Games",
    "Blue Orange"
   ],
   "exact_names": [],
   "website": "https://blueorangegames.eu/",
   "match_site": true,
   "description": "Éditeur de jeux (Photosynthesis, Planet, Néoville).",
   "country": "FR"
  },
  {
   "key": "opla",
   "id": "c105d9ec-6a48-5b74-9426-4d01e231fa40",
   "type": "COMPANY",
   "names": [
    "Opla",
    "Jeux Opla"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": "Éditeur du jeu La Glace et le Ciel.",
   "country": "FR"
  },
  {
   "key": "supermeeple",
   "id": "2fd13c26-314e-5855-b016-5cbdf5e9c446",
   "type": "COMPANY",
   "names": [
    "Super Meeple"
   ],
   "exact_names": [],
   "website": "https://www.supermeeple.com/",
   "match_site": true,
   "description": "Éditeur du jeu Sanctuary.",
   "country": "FR"
  },
  {
   "key": "libellud",
   "id": "3c8656a7-c510-5303-b5dd-29892f5e1e41",
   "type": "COMPANY",
   "names": [
    "Libellud"
   ],
   "exact_names": [],
   "website": "https://www.libellud.com/",
   "match_site": true,
   "description": "Éditeur du jeu Harmonies.",
   "country": "FR"
  },
  {
   "key": "matagot",
   "id": "4de94b9e-052a-57e7-845e-af4be71688b3",
   "type": "COMPANY",
   "names": [
    "Matagot"
   ],
   "exact_names": [],
   "website": "https://www.matagot.com/",
   "match_site": true,
   "description": "Éditeur du jeu Parks.",
   "country": "FR"
  },
  {
   "key": "origames",
   "id": "e38e8ee5-eb9c-5dbd-ba32-f5943db52b73",
   "type": "COMPANY",
   "names": [
    "Origames"
   ],
   "exact_names": [],
   "website": "https://www.origames.fr/",
   "match_site": true,
   "description": "Éditeur du jeu Écosystème Forêt.",
   "country": "FR"
  },
  {
   "key": "lookout",
   "id": "c27b666a-8e64-5e92-8b22-cb2dc941ed1c",
   "type": "COMPANY",
   "names": [
    "Lookout Games",
    "Lookout Spiele"
   ],
   "exact_names": [],
   "website": "https://www.lookout-spiele.de/",
   "match_site": true,
   "description": "Éditeur du jeu Forêt mixte.",
   "country": "DE"
  },
  {
   "key": "udn",
   "id": "eeed4782-f53c-5cfc-a426-24e65353608c",
   "type": "COMPANY",
   "names": [
    "Université du Nous"
   ],
   "exact_names": [],
   "website": "https://universite-du-nous.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "nod",
   "id": "300d1a29-be39-5be4-81e7-fa7f95de9037",
   "type": "GUILD",
   "names": [
    "Nod Makerspace"
   ],
   "exact_names": [],
   "website": "https://nodmakerspace.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "dad",
   "id": "042f5ecc-65b2-5781-8e09-0523057d2241",
   "type": "COMPANY",
   "names": [
    "Dâmbovița Apă Dulce"
   ],
   "exact_names": [],
   "website": "https://dambovitaapadulce.ro/",
   "match_site": true,
   "description": "Festival et initiative autour de la rivière.",
   "country": "RO"
  },
  {
   "key": "patzaichin",
   "id": "995edf56-afd0-5930-b07e-f37848dfeee0",
   "type": "COMPANY",
   "names": [
    "Asociația Ivan Patzaichin – Mila 23",
    "Asociația Ivan Patzaichin"
   ],
   "exact_names": [],
   "website": "https://ivanpatzaichin.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "anuala",
   "id": "34da5b8b-82cb-5e74-8eee-1a11f1489070",
   "type": "COMPANY",
   "names": [
    "Anuala de Arhitectură"
   ],
   "exact_names": [],
   "website": "https://www.anuala.ro/",
   "match_site": true,
   "description": "Festival et biennale d'architecture.",
   "country": "RO"
  },
  {
   "key": "unibuc",
   "id": "91f167ce-1e6c-592d-8691-ce79ba2cfc98",
   "type": "COMPANY",
   "names": [
    "Universitatea din București",
    "Université de Bucarest"
   ],
   "exact_names": [],
   "website": "https://unibuc.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "orange",
   "id": "4ed55d13-4f03-5b7e-9c78-d9c127a02a8e",
   "type": "COMPANY",
   "names": [
    "Orange Romania",
    "Orange 5G Lab"
   ],
   "exact_names": [],
   "website": "https://www.orange.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "reper21",
   "id": "8841e6fd-96d8-58f5-b8cf-30213130108f",
   "type": "COMPANY",
   "names": [
    "REPER21"
   ],
   "exact_names": [],
   "website": "https://reper21.org/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "asa",
   "id": "eb010c9b-a5fb-5133-827a-ac343810ef56",
   "type": "COMPANY",
   "names": [
    "Augmented Space Agency"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": "Studio créatif de Bucarest (réalité augmentée).",
   "country": "RO"
  },
  {
   "key": "haicubicla",
   "id": "19926e15-d414-5984-83ac-767ae88ffae9",
   "type": "COMPANY",
   "names": [
    "Asociația HaicuBicla",
    "HaicuBicla"
   ],
   "exact_names": [],
   "website": "https://haicubicla.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "deaarhitectura",
   "id": "1c07dc6e-8467-5cab-9062-10fc41921bf6",
   "type": "COMPANY",
   "names": [
    "Asociația De-a Arhitectura",
    "De-a Arhitectura"
   ],
   "exact_names": [],
   "website": "https://www.de-a-arhitectura.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "improchilli",
   "id": "c9589682-3bef-528b-817e-12dd514b78c4",
   "type": "COMPANY",
   "names": [
    "Improchilli"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": "Troupe d'improvisation.",
   "country": "RO"
  },
  {
   "key": "hubul",
   "id": "0c51219f-338d-5a80-b130-7c4ca8d3f762",
   "type": "COMPANY",
   "names": [
    "Asociația Hub-ul de Cărămidă",
    "Hub-ul de Cărămidă"
   ],
   "exact_names": [],
   "website": "https://hubuldecaramida.ro/",
   "match_site": true,
   "description": "Entreprise sociale et hub de jeunes lycéens et étudiants.",
   "country": "RO"
  },
  {
   "key": "oar",
   "id": "5d4aeecc-a42b-5b4e-890f-f27a1937f31a",
   "type": "COMPANY",
   "names": [
    "Ordinul Arhitecților din România – Filiala București"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "bcf",
   "id": "972a3ad9-49f5-5e9a-9834-7d4a5e812aa5",
   "type": "COMPANY",
   "names": [
    "Fundația Comunitară București",
    "Bucharest Community Foundation"
   ],
   "exact_names": [],
   "website": "https://www.fundatiacomunitarabucuresti.ro/",
   "match_site": true,
   "description": null,
   "country": "RO"
  },
  {
   "key": "friche",
   "id": "3b71dc1a-c938-5346-84e8-faa4a2e286ba",
   "type": "GUILD",
   "names": [
    "La Friche la Belle de Mai"
   ],
   "exact_names": [],
   "website": "https://www.lafriche.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "talus",
   "id": "ae094eef-bed6-54ac-98b7-3fbff8434785",
   "type": "COMPANY",
   "names": [
    "Talus Education"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "eclap",
   "id": "d3be01d9-4e4b-5095-9861-cfba5855071f",
   "type": "COMPANY",
   "names": [
    "L'éclap éditions",
    "ECLAP"
   ],
   "exact_names": [],
   "website": "https://www.eclap.fr/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "2tonnes",
   "id": "87bb557c-b356-5a1c-9f28-6bc0ece20efd",
   "type": "COMPANY",
   "names": [
    "2tonnes"
   ],
   "exact_names": [],
   "website": "https://www.2tonnes.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "fresquealim",
   "id": "f391130c-db52-5114-bdf1-8214edb97b40",
   "type": "COMPANY",
   "names": [
    "La Fresque de l'Alimentation",
    "Fresque de l'Alimentation"
   ],
   "exact_names": [],
   "website": "https://fresquealimentation.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "mpp",
   "id": "43f9b6dd-414b-5983-9b78-fc6915699339",
   "type": "COMPANY",
   "names": [
    "Ma Petite Planète"
   ],
   "exact_names": [],
   "website": "https://mapetiteplanete.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "discosoupe",
   "id": "1e0566d0-fa0f-5441-a2c3-ef02c17329c0",
   "type": "COMPANY",
   "names": [
    "Disco Soupe"
   ],
   "exact_names": [],
   "website": "https://www.discosoupe.org/",
   "match_site": true,
   "description": "Mouvement citoyen anti-gaspillage.",
   "country": "FR"
  },
  {
   "key": "wcd",
   "id": "c00d08db-c015-51a7-b31a-3f6edc467b61",
   "type": "COMPANY",
   "names": [
    "World Cleanup Day France",
    "World Cleanup Day"
   ],
   "exact_names": [],
   "website": "https://www.worldcleanupday.fr/",
   "match_site": true,
   "description": "Mouvement international (Let's Do It World).",
   "country": "FR"
  },
  {
   "key": "fnab",
   "id": "03c98411-39d9-5cfc-8410-2cee33e4c1cc",
   "type": "COMPANY",
   "names": [
    "Fédération nationale d'agriculture biologique (FNAB)",
    "FNAB"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "ifpeb",
   "id": "54b9f124-74e8-5ca4-8500-ed59bfa9aae6",
   "type": "COMPANY",
   "names": [
    "IFPEB – Institut français pour la performance du bâtiment",
    "IFPEB"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "theweek",
   "id": "8fd64f26-9273-551e-97cd-0a1fe44e8673",
   "type": "COMPANY",
   "names": [
    "The Week"
   ],
   "exact_names": [],
   "website": "https://www.theweek.ooo/",
   "match_site": true,
   "description": "Expérience d'action pour le climat.",
   "country": "FR"
  },
  {
   "key": "cite",
   "id": "8c00fe4f-f14f-55a7-94f6-30fb8548a5c3",
   "type": "COMPANY",
   "names": [
    "Cité des Transitions"
   ],
   "exact_names": [],
   "website": "https://citedestransitions.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "wtr",
   "id": "d766431c-bd3c-5106-a225-c55e9bd73e96",
   "type": "COMPANY",
   "names": [
    "Work That Reconnects Network",
    "Work That Reconnects"
   ],
   "exact_names": [],
   "website": "https://workthatreconnects.org/",
   "match_site": true,
   "description": null,
   "country": "US"
  },
  {
   "key": "nvbc",
   "id": "15975b77-ac2f-592d-96ad-237226888031",
   "type": "COMPANY",
   "names": [
    "Nos Vies Bas Carbone"
   ],
   "exact_names": [],
   "website": "https://www.nosviesbascarbone.org/",
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "moulins",
   "id": "4a63a805-447d-5987-9766-cd4bccaa719c",
   "type": "COMPANY",
   "names": [
    "Les Moulins de la Vie"
   ],
   "exact_names": [],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "FR"
  },
  {
   "key": "repaircafe",
   "id": "78dc2983-9566-5a5c-949b-427f856bd76a",
   "type": "COMPANY",
   "names": [
    "Stichting Repair Café",
    "Repair Café Foundation"
   ],
   "exact_names": [],
   "website": "https://www.repaircafe.org/",
   "match_site": true,
   "description": null,
   "country": "NL"
  },
  {
   "key": "diadyma",
   "id": "f1d376e4-b025-5c88-90b8-26294c6890b0",
   "type": "COMPANY",
   "names": [
    "ΔΙΑΔΥΜΑ ΑΕ (DIADYMA SA)",
    "DIADYMA SA",
    "DIADYMA"
   ],
   "exact_names": [
    "ΔΙΑΔΥΜΑ ΑΕ"
   ],
   "website": "https://diadyma.gr/",
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "lefkopigi",
   "id": "f13fd110-536a-565c-9733-e114e854ddf8",
   "type": "GUILD",
   "names": [
    "Δημοτικό Σχολείο Λευκοπηγής (Dimotiko Scholeio Lefkopigis)",
    "Δημοτικό Σχολείο Λευκοπηγής",
    "École primaire de Lefkopigi"
   ],
   "exact_names": [
    "Δημοτικό Σχολείο Λευκοπηγής"
   ],
   "website": "https://blogs.sch.gr/dimlefko/",
   "match_site": false,
   "description": null,
   "country": "GR"
  },
  {
   "key": "clube",
   "id": "db815b51-92cf-50d7-8c4d-30698ed8edc4",
   "type": "COMPANY",
   "names": [
    "CluBE – Cluster Βιοοικονομίας και Περιβάλλοντος Δυτικής Μακεδονίας (Cluster Viooikonomias kai Perivallontos Dytikis Makedonias)",
    "CluBE – Cluster Βιοοικονομίας και Περιβάλλοντος Δυτικής Μακεδονίας",
    "CluBE"
   ],
   "exact_names": [
    "CluBE – Cluster Βιοοικονομίας και Περιβάλλοντος Δυτικής Μακεδονίας"
   ],
   "website": "https://clube.gr/",
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "goalive",
   "id": "6ea6b9a2-5e13-55e3-b1eb-ff62c382a4ae",
   "type": "COMPANY",
   "names": [
    "GO Alive"
   ],
   "exact_names": [],
   "website": "https://goalive.eu/",
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "velvento",
   "id": "36d76202-ca3e-5bea-ae58-7b73d6a8c084",
   "type": "GUILD",
   "names": [
    "ΚΠΕ Βελβεντού (KPE Velvento)",
    "ΚΠΕ Βελβεντού",
    "KPE Velventou",
    "CEES de Velvento"
   ],
   "exact_names": [
    "ΚΠΕ Βελβεντού"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "meliti",
   "id": "7999dff2-bf7c-5a7b-9bd0-31dd9059ec8e",
   "type": "GUILD",
   "names": [
    "ΚΠΕ Μελίτης (KPE Meliti)",
    "ΚΠΕ Μελίτης",
    "CEES de Meliti"
   ],
   "exact_names": [
    "ΚΠΕ Μελίτης"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "ornithologiki",
   "id": "4d1bb372-1fb2-5e35-84c9-ee77c5c1fca1",
   "type": "COMPANY",
   "names": [
    "Ελληνική Ορνιθολογική Εταιρεία (Hellenic Ornithological Society)",
    "Hellenic Ornithological Society",
    "Ornithologiki"
   ],
   "exact_names": [
    "Ελληνική Ορνιθολογική Εταιρεία"
   ],
   "website": "https://ornithologiki.gr/",
   "match_site": true,
   "description": "Partenaire BirdLife.",
   "country": "GR"
  },
  {
   "key": "uowm",
   "id": "38075b13-c721-54b0-9c7b-e6e2b08f8281",
   "type": "COMPANY",
   "names": [
    "Πανεπιστήμιο Δυτικής Μακεδονίας (Panepistimio Dytikis Makedonias)",
    "Πανεπιστήμιο Δυτικής Μακεδονίας",
    "UOWM",
    "University of Western Macedonia"
   ],
   "exact_names": [
    "Πανεπιστήμιο Δυτικής Μακεδονίας"
   ],
   "website": "https://www.uowm.gr/",
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "siatista",
   "id": "c2e488b7-b651-56da-bdca-2c24dc57075b",
   "type": "GUILD",
   "names": [
    "ΚΠΕ Σιάτιστας (KPE Siatista)",
    "ΚΠΕ Σιάτιστας",
    "CEES de Siatista"
   ],
   "exact_names": [
    "ΚΠΕ Σιάτιστας"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "kordelio",
   "id": "453eb170-8070-5bf6-9b54-6f2050eddf4d",
   "type": "GUILD",
   "names": [
    "ΚΠΕ Ελευθερίου-Κορδελιού (KPE Eleftherio-Kordelio)",
    "ΚΠΕ Ελευθερίου-Κορδελιού",
    "CEES d'Eleftherio-Kordelio"
   ],
   "exact_names": [
    "ΚΠΕ Ελευθερίου-Κορδελιού"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "naoussa",
   "id": "4482ffc7-28c7-5136-82c6-e191b2fe69a8",
   "type": "GUILD",
   "names": [
    "ΚΠΕ Νάουσας (KPE Naoussa)",
    "ΚΠΕ Νάουσας",
    "CEES de Naoussa"
   ],
   "exact_names": [
    "ΚΠΕ Νάουσας"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  },
  {
   "key": "kfaa",
   "id": "32ffc46b-8a73-5844-9160-3e1e0a8d3de4",
   "type": "COMPANY",
   "names": [
    "ΚΦΑΑ «Νεφέλη 3» Κοινωνικό ΕΚΑΒ (KFAA «Nefeli 3» Koinoniko EKAV)",
    "ΚΦΑΑ «Νεφέλη 3» Κοινωνικό ΕΚΑΒ",
    "KFAA Nefeli 3 Kinoniko EKAV"
   ],
   "exact_names": [
    "ΚΦΑΑ «Νεφέλη 3» Κοινωνικό ΕΚΑΒ"
   ],
   "website": null,
   "match_site": true,
   "description": null,
   "country": "GR"
  }
 ],
 "ctg": [
  {
   "key": "maison",
   "type": "GUILD",
   "id": "ebf64f27-ac4c-4229-83c6-d99a1e4b9d76",
   "name": "La Maison de l'Écologie"
  },
  {
   "key": "colibrys",
   "type": "GUILD",
   "id": "19c81e30-fdb0-4879-8062-45c5dea1cbee",
   "name": "Domaine des ColibrYs"
  },
  {
   "key": "tierslab",
   "type": "GUILD",
   "id": "660dd321-2772-45d5-b599-72b8f77deb77",
   "name": "Tiers-Lab des Transitions"
  },
  {
   "key": "fresque-numerique",
   "type": "GUILD",
   "id": "649c41a3-2cc3-4446-ad3d-a8a10a7ed919",
   "name": "La Fresque du Numérique"
  },
  {
   "key": "fresque-oceane",
   "type": "GUILD",
   "id": "9c6858ba-ff58-4151-838f-343348b55137",
   "name": "La Fresque Océane"
  },
  {
   "key": "lica",
   "type": "GUILD",
   "id": "907389fd-3dca-433b-9354-c6e3763edd20",
   "name": "Lica"
  },
  {
   "key": "fresque-recits",
   "type": "GUILD",
   "id": "a439dbdf-ee19-45e0-8213-bd72d70ad44b",
   "name": "La Fresque des Nouveaux Récits"
  },
  {
   "key": "fresque-climat",
   "type": "GUILD",
   "id": "f9b9568b-6eb4-4c02-b139-729cd147e527",
   "name": "La Fresque du Climat"
  }
 ],
 "cards": [
  {
   "id": "agora-3",
   "page": 3,
   "source_language": "en",
   "title": {
    "fr": "Hackathon de développement local",
    "en": "Local Development Hackathon"
   },
   "summary": {
    "fr": "Un hackathon qui transforme un problème local en prototype numérique ou de service concret, pour apprendre la conception collaborative, le prototypage rapide, la présentation et la décision collective.",
    "en": "A hackathon that turns a local problem into a concrete digital or service prototype, teaching collaborative design, rapid prototyping, pitching and collective decision-making."
   },
   "description": {
    "fr": "## Présentation\n\nTransformer un problème local en un prototype numérique ou de service concret. Les participants apprennent la conception collaborative, le prototypage rapide, la présentation de projet (pitch) et la prise de décision collective.\n\n## Public\n\nCoordinateurs de tiers-lieux, collectivités locales, groupes d'action locale (GAL/LEADER), fablabs, associations locales, apprenants des métiers du numérique et acteurs de terrain.\n\n## Déroulement\n\nPréparation : au moins 3 mois. Événement : d'une journée à un week-end avec 1 à 2 nuits. Déroulé : accueil, défis, constitution des équipes, temps de travail, présentation à mi-parcours, démonstration finale, vote et célébration.\n\n- Durée : 1 jour–1 week-end (préparation ≥ 3 mois)\n\n## Compétences\n\nConception d'événement, cadrage des défis, animation, gestion du temps, médiation, prototypage numérique, communication, encadrement de la propriété intellectuelle et planification du suivi.\n\n## Matériel\n\n- lieu + wifi\n- outils de fablab\n- fiches de défis\n- outils de présentation et de vote\n\n## Consignes\n\n- Cadrer un défi local\n- Constituer des équipes mixtes\n- Garder le droit à l'échec\n- Prévoir le suivi dès le départ\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Collectif Zelie.",
    "en": "## Presentation\n\nTurn a local problem into a concrete digital or service prototype. Participants learn collaborative design, rapid prototyping, pitching and collective decision-making.\n\n## Audience\n\nThird-place coordinators, local authorities, GAL/LEADER groups, fablabs, local associations, learners in digital professions and field actors.\n\n## How it runs\n\nPreparation: at least 3 months. Event: 1 day to a weekend with 1-2 nights. Flow: welcome, challenges, teams, work time, mid-point pitch, final demo, vote and celebration.\n\n## Skills\n\nEvent design, challenge framing, facilitation, timekeeping, mediation, digital prototyping, communication, intellectual-property framing and follow-up planning.\n\n## Materials\n\n- venue + wifi\n- fablab tools\n- challenge briefs\n- pitch/voting tools\n\n## Guidelines\n\n- Frame one local challenge\n- Build mixed teams\n- Keep the right to fail\n- Plan follow-up early\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Collectif Zelie."
   },
   "audiences": [
    "tiers-lieux",
    "collectivités",
    "associations"
   ],
   "topics": [
    "territorial-innovation",
    "open-data-technology",
    "third-spaces"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://coop.tierslieux.net/mediatheque",
     "title": "coop.tierslieux.net/mediatheque"
    }
   ],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-4",
   "page": 4,
   "source_language": "en",
   "title": {
    "fr": "Atelier de prospective",
    "en": "Futures Workshop"
   },
   "summary": {
    "fr": "Un atelier qui aide un tiers-lieu à clarifier son rôle futur grâce à l'observation sensible du terrain, à la construction de scénarios et à la hiérarchisation stratégique.",
    "en": "A workshop that helps a third place clarify its future role through sensitive field observation, scenario-building and strategic prioritisation."
   },
   "description": {
    "fr": "## Présentation\n\nAider un tiers-lieu à clarifier son rôle futur en combinant observation sensible du terrain, construction de scénarios et hiérarchisation stratégique.\n\n## Public\n\nÉquipes de tiers-lieux, partenaires locaux, pouvoirs publics, membres de la communauté, financeurs et animateurs travaillant sur la transition à long terme des territoires.\n\n## Déroulement\n\nFormat indicatif : 3 à 4 heures pour une séquence ; une journée complète pour l'atelier entier. Déroulé : marche sensible, intention, cartographie des incertitudes, boussole du futur, scénarios, implications et feuille de route.\n\n- Durée : 3–4 h (séquence) à 1 jour\n\n## Compétences\n\nAnimation de prospective, analyse collective, rédaction de synthèse, diagnostic territorial, gestion des incertitudes et traduction des scénarios en décisions opérationnelles.\n\n## Matériel\n\n- mur d'animation\n- cartes et photos\n- post-its et cartes\n- modèle de synthèse\n\n## Consignes\n\n- Partir du territoire\n- Explorer des futurs contrastés\n- Cartographier les incertitudes\n- Transformer les scénarios en actions\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : ALIPTIC.",
    "en": "## Presentation\n\nHelp a third place clarify its future role by combining sensitive field observation, scenario-building and strategic prioritisation.\n\n## Audience\n\nThird-place teams, local partners, public authorities, community members, funders and facilitators working on long-term territorial transition.\n\n## How it runs\n\nIndicative format: 3-4 hours for one sequence; 1 full day for the complete workshop. Flow: sensitive walk, intention, uncertainty mapping, future compass, scenarios, implications and roadmap.\n\n## Skills\n\nProspective facilitation, collective analysis, synthesis writing, territorial diagnosis, moderation of uncertainty and translation of scenarios into operational decisions.\n\n## Materials\n\n- facilitation wall\n- maps/photos\n- post-its/cards\n- synthesis template\n\n## Guidelines\n\n- Start from the territory\n- Explore contrasted futures\n- Map uncertainties\n- Turn scenarios into action\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: ALIPTIC."
   },
   "audiences": [
    "tiers-lieux",
    "collectivités",
    "associations"
   ],
   "topics": [
    "territorial-innovation",
    "third-spaces",
    "adaptability"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-5",
   "page": 5,
   "source_language": "en",
   "title": {
    "fr": "Festival Rencontr'Actées",
    "en": "Rencontr'Actées Festival"
   },
   "summary": {
    "fr": "Un événement public fédérateur qui met en valeur les initiatives locales, renforce le réseau des tiers-lieux et traduit des concepts abstraits en expériences concrètes.",
    "en": "A federating public event that showcases local initiatives, strengthens the third-place network and turns abstract concepts into concrete experiences."
   },
   "description": {
    "fr": "## Présentation\n\nCréer un événement public fédérateur qui met en valeur les initiatives locales, renforce le réseau des tiers-lieux et traduit des concepts abstraits en expériences concrètes.\n\n## Public\n\nGrand public, usagers, futurs collaborateurs, associations locales, institutions publiques, financeurs, makers, artistes, acteurs de l'inclusion numérique et partenaires du territoire.\n\n## Déroulement\n\nFormat indicatif : d'une journée à plusieurs jours. Blocs de programme : conférences, tables rondes, ateliers de bricolage (DIY), activités en plein air, concerts, restauration, projections de documentaires et échanges informels.\n\n- Durée : 1 jour à plusieurs jours\n\n## Compétences\n\nConception de programmation, mobilisation des partenaires, communication inclusive, logistique, animation de public, documentation, évaluation et cartographie des partenariats.\n\n## Matériel\n\n- programme\n- installation en plein air\n- intervenants et partenaires\n- kit de communication\n\n## Consignes\n\n- Rendre l'action visible\n- Ouvrir le lieu au territoire\n- Mêler expertise et convivialité\n- Documenter et partager\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Collectif Zelie.",
    "en": "## Presentation\n\nCreate a federating public event that showcases local initiatives, strengthens the third-place network and translates abstract concepts into concrete experiences.\n\n## Audience\n\nGeneral public, users, future collaborators, local associations, public institutions, funders, makers, artists, digital inclusion actors and territorial partners.\n\n## How it runs\n\nIndicative format: 1 day to multi-day event. Programme blocks: conferences, roundtables, DIY workshops, outdoor activities, concerts, food, documentary projections and informal networking.\n\n## Skills\n\nProgramme curation, partner mobilisation, inclusive communication, logistics, public facilitation, documentation, evaluation and partnership mapping.\n\n## Materials\n\n- programme\n- outdoor set-up\n- speakers/partners\n- comms kit\n\n## Guidelines\n\n- Make the action visible\n- Open the venue to the territory\n- Mix expert input and conviviality\n- Document and share\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Collectif Zelie."
   },
   "audiences": [
    "grand public",
    "tiers-lieux",
    "associations",
    "collectivités"
   ],
   "topics": [
    "new-gatherings",
    "third-spaces",
    "arts-culture"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-6",
   "page": 6,
   "source_language": "en",
   "title": {
    "fr": "Alimen'terre",
    "en": "Alimen'terre"
   },
   "summary": {
    "fr": "Un jeu où les joueurs composent un menu adapté à un contexte de repas sans dépasser l'empreinte écologique que la planète peut supporter, pour relier choix alimentaires et impact environnemental.",
    "en": "A game in which players compose a menu that fits a meal context without exceeding the planet's ecological footprint limit, linking food choices to environmental impact."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs composent un menu original (entrée, plat, dessert, boisson) à partir de divers aliments, adapté à un contexte de repas donné, sans dépasser l'empreinte écologique que la planète peut supporter. Les apprenants relient leurs choix alimentaires quotidiens à leur impact sur l'environnement.\n\n## Public\n\nEnseignants du primaire et du secondaire, animateurs de jeunesse et éducateurs, animateurs de tiers-lieux menant des ateliers sur l'alimentation et le climat.\n\n## Déroulement\n\n45 à 90 minutes. Déroulé : présentation du contexte du repas, composition des menus en équipes, vérification de l'empreinte écologique, comparaison des menus, bilan collectif.\n\n- Durée : 45–90 min\n- Taille du groupe : petites équipes\n\n## Compétences\n\nAnimation de groupe, connaissances de base sur les systèmes alimentaires et l'empreinte écologique, conduite de bilan et de discussion.\n\n## Matériel\n\n- Boîte du jeu Alimen'terre\n- Tables pour petites équipes\n- Tableau à feuilles pour le bilan\n- Minuteur\n\n## Consignes\n\n- Fixer le contexte du repas\n- Composer un menu complet\n- Respecter le budget d'empreinte\n- Faire le bilan des choix alimentaires",
    "en": "## Presentation\n\nPlayers compose an original menu (starter, main, dessert, drink) from various foods, fitting a given meal context without exceeding the ecological footprint the planet can bear. Learners link daily food choices to environmental impact.\n\n## Audience\n\nPrimary and secondary teachers, youth workers and educators, third-place facilitators running food and climate workshops.\n\n## How it runs\n\n45 to 90 minutes. Flow: present the meal context, build menus in teams, check the ecological footprint, compare menus, collective debrief.\n\n- Duration: 45–90 min\n\n## Skills\n\nGroup facilitation, basic knowledge of food systems and ecological footprint, debriefing and discussion leading.\n\n## Materials\n\n- Alimen'terre game box\n- Tables for small teams\n- Flipchart for debrief\n- Timer\n\n## Guidelines\n\n- Set the meal context\n- Compose a full menu\n- Respect the footprint budget\n- Debrief food choices"
   },
   "audiences": [
    "enseignants",
    "jeunes",
    "tiers-lieux"
   ],
   "topics": [
    "new-agriculture",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.empreintes.be/outil/alimenterre",
     "title": "empreintes.be/outil/alimenterre"
    }
   ],
   "publisher": "empreintes",
   "uses": [
    "bep",
    "maison"
   ]
  },
  {
   "id": "agora-7",
   "page": 7,
   "source_language": "en",
   "title": {
    "fr": "Brochures écoconso",
    "en": "écoconso Brochures"
   },
   "summary": {
    "fr": "Une bibliothèque de brochures pratiques d'écoconso (carnet d'enquête, jeu de cartes, liste d'actions pour le climat, guides sur les labels et les plastiques) pour sensibiliser aux choix de consommation.",
    "en": "A library of practical brochures by écoconso, including an investigation notebook, a card game, a climate checklist and guides on labels and plastics, to raise awareness of consumption choices."
   },
   "description": {
    "fr": "## Présentation\n\nUne bibliothèque de brochures pratiques d'écoconso : le carnet d'enquête ÉCO pour questionner ses choix de consommation, le jeu de cartes des 6 familles « Moins c'est Plus », une liste de contrôle de 16 actions pour le climat, des guides sur les labels et les plastiques.\n\n## Public\n\nCitoyens et familles, associations, formateurs d'adultes, tiers-lieux et collectivités locales menant des campagnes de sensibilisation.\n\n## Déroulement\n\nFlexible : d'un stand d'information de 15 minutes à un atelier de 2 heures. Déroulé : choisir une brochure, l'explorer en petits groupes, choisir un changement, partager les engagements.\n\n- Durée : 15 min–2 h\n\n## Compétences\n\nAnimation en éducation populaire, connaissances de base en écoconsommation (labels, déchets, énergie, santé), adaptation du contenu au public.\n\n## Matériel\n\n- Brochures imprimées ou en PDF\n- Jeu de cartes « Moins c'est Plus »\n- Fiches de la liste d'actions pour le climat\n- Projecteur (facultatif)\n\n## Consignes\n\n- Choisir un thème\n- Partir des habitudes quotidiennes\n- Utiliser la méthode ÉCO\n- S'engager sur un changement",
    "en": "## Presentation\n\nA library of practical brochures by écoconso: the ÉCO investigation notebook to question consumption choices, the “Less is More” 6-families card game, a 16-action climate checklist, guides on labels and plastics.\n\n## Audience\n\nCitizens and families, associations, adult educators, third places and local authorities running awareness campaigns.\n\n## How it runs\n\nFlexible: from a 15-minute info stand to a 2-hour workshop. Flow: pick a brochure, explore it in small groups, choose one change, share commitments.\n\n- Duration: 15 min–2 h\n\n## Skills\n\nPopular-education facilitation, basic eco-consumption knowledge (labels, waste, energy, health), adapting content to the audience.\n\n## Materials\n\n- Printed or PDF brochures\n- “Less is More” card deck\n- Climate checklist handouts\n- Projector (optional)\n\n## Guidelines\n\n- Choose one theme\n- Start from daily habits\n- Use the ÉCO method\n- Commit to one change"
   },
   "audiences": [
    "grand public",
    "associations",
    "collectivités",
    "tiers-lieux"
   ],
   "topics": [
    "transformative-education",
    "low-tech"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://ecoconso.be/fr/brochures",
     "title": "ecoconso.be/fr/brochures"
    },
    {
     "url": "https://ecoconso.be",
     "title": "ecoconso.be"
    }
   ],
   "publisher": "ecoconso",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-8",
   "page": 8,
   "source_language": "en",
   "title": {
    "fr": "Militens' (débat mouvant sur l'engagement)",
    "en": "Militens' (moving debate on commitment)"
   },
   "summary": {
    "fr": "Un débat mouvant sur les difficultés des personnes engagées dans leur métier ou leur quotidien, qui interroge l'image du militantisme et montre les nombreuses façons de s'engager.",
    "en": "A moving debate on the difficulties of people who engage in their job or daily life, questioning the image of activism and showing the many ways to engage."
   },
   "description": {
    "fr": "## Présentation\n\nUn débat mouvant autrement : un espace pour discuter des difficultés des personnes qui s'engagent dans leur métier ou leur vie quotidienne. Les participants interrogent l'image du militantisme et constatent qu'il existe de nombreuses façons de s'engager.\n\n## Public\n\nÉducateurs à l'environnement, militants, bénévoles et membres d'associations, apprenants adultes et équipes de tiers-lieux.\n\n## Déroulement\n\nAtelier de découverte : une demi-journée ; sessions adaptables. Déroulé : lecture d'une affirmation, prise de position dans la salle, partage d'expériences, réflexion collective.\n\n- Durée : ½ journée\n- Taille du groupe : groupe\n\n## Compétences\n\nAnimation de débat, écoute active, sécurité émotionnelle, gestion des tensions et des dynamiques de groupe.\n\n## Matériel\n\n- Jeu de cartes MILITENS'\n- Livret de l'animateur\n- Salle dégagée pour se déplacer\n- Marqueurs au sol ou au mur\n\n## Consignes\n\n- Créer un espace sûr\n- Accueillir chaque expérience\n- Rendre les tensions visibles\n- Écouter avant de débattre",
    "en": "## Presentation\n\nA moving debate, done differently: a space to discuss the difficulties of people who engage in their job or daily life. Participants question the image of activism and see that there are many ways to engage.\n\n## Audience\n\nEnvironmental educators, activists, volunteers and association members, adult learners and third-place teams.\n\n## How it runs\n\nDiscovery workshop: half a day; sessions adaptable. Flow: read a statement, take a position in the room, share experiences, collective reflection.\n\n## Skills\n\nDebate facilitation, active listening, emotional safety, handling tensions and group dynamics.\n\n## Materials\n\n- MILITENS' card set\n- Facilitator booklet\n- Open room to move around\n- Floor or wall markers\n\n## Guidelines\n\n- Create a safe space\n- Welcome every experience\n- Make tensions visible\n- Listen before debating"
   },
   "audiences": [
    "associations",
    "tiers-lieux"
   ],
   "topics": [
    "hosting-facilitation",
    "leadership"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://ecotopie.be/publication/militens-loutil-qui-affiche-les-tensions",
     "title": "ecotopie.be/publication/militens-loutil-qui-affiche-les-tensions"
    },
    {
     "url": "https://ecotopie.be",
     "title": "ecotopie.be"
    }
   ],
   "publisher": "ecotopie",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-9",
   "page": 9,
   "source_language": "en",
   "title": {
    "fr": "Just Wild",
    "en": "Just Wild"
   },
   "summary": {
    "fr": "Un jeu de plateau où chaque joueur choisit une espèce menacée et étend et protège son territoire, pour sensibiliser au partage de l'espace avec la faune tout en pratiquant l'addition.",
    "en": "A board game in which each player picks an endangered species and expands and protects its territory, raising awareness of shared space for wildlife while practising addition."
   },
   "description": {
    "fr": "## Présentation\n\nLynx, ours, loup ou bouquetin : chaque joueur choisit une espèce menacée et se bat pour étendre et protéger son territoire, en posant des cartes pour bloquer ses adversaires. Sensibilise au partage de l'espace avec la faune sauvage et permet de pratiquer l'addition.\n\n## Public\n\nEnfants à partir de 8 ans, familles, écoles, groupes de jeunes, éducateurs à la nature et ludothèques.\n\n## Déroulement\n\n2 à 4 joueurs, à partir de 8 ans, partie courte. Déroulé : explication des règles, partie, bilan sur les habitats, le territoire et les espèces menacées.\n\n- Durée : partie courte\n- Taille du groupe : 2–4 joueurs\n\n## Compétences\n\nExplication des règles d'un jeu, connaissances de base sur la biodiversité, conduite d'un court bilan.\n\n## Matériel\n\n- Boîte du jeu Just Wild\n- Une table pour 2 à 4 joueurs\n- Pions d'animaux (dans la boîte)\n- Papier pour les scores\n\n## Consignes\n\n- Présenter les 4 espèces\n- Jouer une première manche courte\n- Faire le lien avec la perte d'habitat\n- Discuter de la coexistence",
    "en": "## Presentation\n\nLynx, bear, wolf or ibex: each player chooses an endangered species and fights to expand and protect its territory, placing cards to block opponents. Raises awareness of shared space for wildlife and practises addition.\n\n## Audience\n\nChildren from 8, families, schools, youth groups, nature educators and game libraries.\n\n## How it runs\n\n2 to 4 players, from 8 years, short game. Flow: explain rules, play, debrief on habitats, territory and threatened species.\n\n## Skills\n\nExplaining game rules, basic biodiversity knowledge, leading a short debrief.\n\n## Materials\n\n- Just Wild game box\n- One table per 2–4 players\n- Animal tokens (in box)\n- Paper for scores\n\n## Guidelines\n\n- Present the 4 species\n- Play a first short round\n- Link to habitat loss\n- Discuss coexistence"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "symbiotic-living",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://protectiondesoiseaux.be/boutique-nature/just-wild",
     "title": "protectiondesoiseaux.be/boutique-nature/just-wild"
    }
   ],
   "publisher": "helvetiq",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-10",
   "page": 10,
   "source_language": "en",
   "title": {
    "fr": "Biomos",
    "en": "Biomos"
   },
   "summary": {
    "fr": "Un jeu où les joueurs incarnent de jeunes planètes et font naître la vie, invitant à la « contemplation active » et montrant pourquoi l'équilibre des biomes est essentiel à la vie.",
    "en": "A game in which players embody young planets and develop life, inviting \"active contemplation\" and showing why the balance of the planet's biomes is essential to life."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs incarnent de jeunes planètes et relèvent un défi titanesque : développer la vie. Le jeu invite à la « contemplation active » et montre pourquoi l'équilibre des biomes de la planète est essentiel à la vie.\n\n## Public\n\nGrand public à partir de 8 ans, familles, écoles, ludothèques et tiers-lieux ; un mode solo est disponible.\n\n## Déroulement\n\n1 à 4 joueurs, parties de 20 minutes, à partir de 8 ans. Déroulé : règles, partie, bilan sur les biomes et la perte de biodiversité.\n\n- Durée : 20 min\n- Taille du groupe : 1–4 joueurs\n\n## Compétences\n\nAnimation de jeu, connaissances de base sur les biomes et les écosystèmes, conduite de bilan.\n\n## Matériel\n\n- Boîte du jeu Biomos\n- Une table pour 4 joueurs\n- Bande-son du jeu (facultatif)\n- Règles à l'écran\n\n## Consignes\n\n- Présenter les biomes\n- Jouer seul ou en groupe\n- Comparer les planètes\n- Faire le lien avec les écosystèmes réels",
    "en": "## Presentation\n\nPlayers embody young planets and take up a titanic challenge: developing life. The game invites “active contemplation” and shows why the balance of the planet's biomes is essential to life.\n\n## Audience\n\nGeneral public from 8, families, schools, game libraries and third places; a solo mode is available.\n\n## How it runs\n\n1 to 4 players, 20-minute games, from 8 years. Flow: rules, play, debrief on biomes and biodiversity loss.\n\n- Duration: 20 min\n\n## Skills\n\nGame facilitation, basic knowledge of biomes and ecosystems, debriefing.\n\n## Materials\n\n- Biomos game box\n- One table per 4 players\n- Game soundtrack (optional)\n- Rules on screen\n\n## Guidelines\n\n- Introduce the biomes\n- Play solo or in groups\n- Compare the planets\n- Link to real ecosystems"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "symbiotic-living",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://subverti.com/fr/biomos",
     "title": "subverti.com/fr/biomos"
    },
    {
     "url": "https://subverti.com/fr/contact",
     "title": "subverti.com/fr/contact"
    },
    {
     "url": "https://subverti.com",
     "title": "subverti.com"
    }
   ],
   "publisher": "subverti",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-11",
   "page": 11,
   "source_language": "en",
   "title": {
    "fr": "Kodama",
    "en": "Kodama"
   },
   "summary": {
    "fr": "Un jeu où les joueurs font pousser un arbre branche par branche en marquant des points pour les éléments naturels reliés le long de chaque branche, pour apprendre à observer, planifier et valoriser la nature.",
    "en": "A game in which players grow a tree branch by branch, scoring natural features connected along each branch, to learn to observe, plan and value nature."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs font pousser un arbre branche par branche et marquent des points pour les éléments naturels (fleurs, champignons, insectes…) reliés le long de chaque branche, tandis que les esprits de l'arbre fixent des objectifs personnels. Les apprenants observent, planifient et valorisent la nature.\n\n## Public\n\nFamilles, enfants à partir de 8 ans, ludothèques, écoles et groupes intergénérationnels.\n\n## Déroulement\n\n2 à 5 joueurs, environ 30 à 40 min. Déroulé : règles, trois saisons de jeu, décompte final des points, discussion sur les arbres et les forêts.\n\n- Durée : 30–40 min\n- Taille du groupe : 2–5 joueurs\n\n## Compétences\n\nAnimation de jeu, raisonnement spatial, connaissances de base sur les arbres et la vie de la forêt.\n\n## Matériel\n\n- Boîte du jeu Kodama\n- Une table par groupe\n- Cartes de troncs d'arbre (dans la boîte)\n- Bloc de score\n\n## Consignes\n\n- Montrer l'anatomie d'un arbre\n- Faire pousser branche par branche\n- Suivre les saisons\n- Faire le bilan sur la vie de l'arbre",
    "en": "## Presentation\n\nPlayers grow a tree branch by branch, scoring natural features (flowers, mushrooms, insects…) connected along each branch, while tree spirits set personal goals. Learners observe, plan and value nature.\n\n## Audience\n\nFamilies, children from 8, game libraries, schools and intergenerational groups.\n\n## How it runs\n\n2 to 5 players, about 30–40 min. Flow: rules, three seasons of play, final scoring, discussion on trees and forests.\n\n- Duration: 30–40 min\n\n## Skills\n\nGame facilitation, spatial reasoning, basic knowledge of trees and forest life.\n\n## Materials\n\n- Kodama game box\n- One table per group\n- Tree trunk cards (in box)\n- Score pad\n\n## Guidelines\n\n- Show a tree's anatomy\n- Grow branch by branch\n- Follow the seasons\n- Debrief on tree life"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.dontpanicgames.com/fr/shop/jeux/kodama-les-esprits-de-l-arbre",
     "title": "dontpanicgames.com/fr/shop/jeux/kodama-les-esprits-de-l-arbre"
    },
    {
     "url": "https://dontpanicgames.com",
     "title": "dontpanicgames.com"
    }
   ],
   "publisher": "dontpanic",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-12",
   "page": 12,
   "source_language": "en",
   "title": {
    "fr": "Néoville",
    "en": "Néoville"
   },
   "summary": {
    "fr": "Un jeu où les joueurs, architectes, construisent la ville idéale de demain en harmonie avec la nature et centrée sur le bien-être des habitants.",
    "en": "A game in which players are architects building an ideal city of the future in harmony with nature, with a focus on residents' well-being."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs sont des architectes qui construisent une ville idéale du futur, en harmonie avec la nature et centrée sur le bien-être des habitants. Chaque gratte-ciel ou équipement est un pari : s'il est mal placé, il coûte des points.\n\n## Public\n\nAdolescents et adultes, ateliers citoyens et d'urbanisme, collectivités locales, apprenants des métiers du territoire.\n\n## Déroulement\n\n2 à 4 joueurs, à partir de 10 ans, environ 45 min. Déroulé : règles, pose des tuiles, pose des gratte-ciel et des équipements, décompte des points, débat sur l'aménagement local.\n\n- Durée : 45 min\n- Taille du groupe : 2–4 joueurs\n\n## Compétences\n\nAnimation de jeu, notions de base d'urbanisme, mise en relation du jeu avec un territoire réel.\n\n## Matériel\n\n- Boîte du jeu Néoville\n- Une table pour 2 à 4 joueurs\n- Bloc de score\n- Carte du territoire local (facultatif)\n\n## Consignes\n\n- Cadrer la ville du futur\n- Construire une ville de 4×4\n- Parier sur les bâtiments\n- Débattre des choix urbains",
    "en": "## Presentation\n\nPlayers are architects building an ideal city of the future, in harmony with nature and focused on residents' well-being. Each skyscraper or utility is a bet: fail its layout and it costs points.\n\n## Audience\n\nTeenagers and adults, citizen and urban-planning workshops, local authorities, learners in territorial professions.\n\n## How it runs\n\n2 to 4 players, from 10 years, about 45 min. Flow: rules, place tiles, place skyscrapers and utilities, scoring, debate on local planning.\n\n- Duration: 45 min\n\n## Skills\n\nGame facilitation, basic urban-planning notions, linking the game to a real territory.\n\n## Materials\n\n- Néoville game box\n- One table per 2–4 players\n- Score pad\n- Map of the local area (optional)\n\n## Guidelines\n\n- Frame the city of the future\n- Build a 4×4 city\n- Bet on buildings\n- Debate urban choices"
   },
   "audiences": [
    "jeunes",
    "grand public",
    "collectivités"
   ],
   "topics": [
    "territorial-innovation",
    "house-of-form"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/blue-orange/102707-neoville-3664824001307.html",
     "title": "philibertnet.com/fr/blue-orange/102707-neoville-3664824001307.html"
    }
   ],
   "publisher": "blueorange",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-13",
   "page": 13,
   "source_language": "en",
   "title": {
    "fr": "La Glace et le Ciel",
    "en": "La Glace et le Ciel"
   },
   "summary": {
    "fr": "Un jeu coopératif où les joueurs veillent sur l'équilibre entre la vie et les éléments (air, terre, eau), en utilisant tactique et déduction pour préserver la glace et le ciel.",
    "en": "A cooperative game in which players guard the balance between life and the elements (air, earth, water), using tactics and deduction to preserve the ice and the sky."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs sont les gardiens de l'équilibre subtil entre la vie et les éléments : l'air, la terre et l'eau. Seuls, ils ne peuvent rien ; ils doivent coopérer, en utilisant tactique et déduction, pour préserver la glace et le ciel.\n\n## Public\n\nFamilles, enfants à partir de 10 ans, écoles, groupes de jeunes et ateliers de sensibilisation au climat.\n\n## Déroulement\n\n2 à 4 joueurs, à partir de 10 ans, moins de 30 min. Déroulé : règles, jeu coopératif, bilan sur l'interdépendance et l'équilibre du climat.\n\n- Durée : < 30 min\n- Taille du groupe : 2–4 joueurs\n\n## Compétences\n\nAnimation de jeu coopératif, connaissances de base sur le climat, conduite d'un bilan sur la coopération.\n\n## Matériel\n\n- Boîte La Glace et le Ciel\n- Une table pour 2 à 4 joueurs\n- Visuels sur le climat (facultatif)\n- Minuteur\n\n## Consignes\n\n- Jouer en coopération totale\n- Expliquer l'équilibre\n- Partager l'information\n- Faire le bilan sur le climat",
    "en": "## Presentation\n\nPlayers are guardians of the subtle balance between life and the elements: air, earth and water. Alone they can do nothing; they must cooperate, using tactics and deduction to preserve the ice and the sky.\n\n## Audience\n\nFamilies, children from 10, schools, youth groups and climate-awareness workshops.\n\n## How it runs\n\n2 to 4 players, from 10 years, under 30 min. Flow: rules, cooperative play, debrief on interdependence and climate balance.\n\n- Duration: < 30 min\n\n## Skills\n\nCooperative-game facilitation, basic climate knowledge, leading a debrief on cooperation.\n\n## Materials\n\n- La Glace et le Ciel box\n- One table per 2–4 players\n- Climate visuals (optional)\n- Timer\n\n## Guidelines\n\n- Play fully cooperative\n- Explain the balance\n- Share information\n- Debrief on climate"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "transformative-education",
    "complex-systems"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/opla/37975-la-glace-et-le-ciel-2100000896516.html",
     "title": "philibertnet.com/fr/opla/37975-la-glace-et-le-ciel-2100000896516.html"
    }
   ],
   "publisher": "opla",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-14",
   "page": 14,
   "source_language": "en",
   "title": {
    "fr": "Photosynthesis",
    "en": "Photosynthesis"
   },
   "summary": {
    "fr": "Un jeu où les joueurs font grandir des arbres de la graine à la taille adulte pendant que le soleil tourne autour du plateau, pour explorer le cycle de vie des plantes et la concurrence pour la lumière.",
    "en": "A game in which players grow trees from seed to full size as the sun turns around the board, exploring the plant life cycle and competition for light."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs font pousser des arbres de la graine à la taille adulte pendant que le soleil tourne autour du plateau. Les ombres bloquent la lumière, les points de lumière financent la croissance et les arbres arrivés à maturité sont récoltés. Les apprenants explorent le cycle de vie des plantes et la concurrence pour la lumière.\n\n## Public\n\nFamilles, enfants à partir de 8 ans, écoles (biologie), ludothèques et éducateurs à la nature.\n\n## Déroulement\n\n2 à 4 joueurs, à partir de 8 ans, 30 à 60 min. Déroulé : règles, révolutions du soleil, décompte final des points, bilan sur la croissance des forêts.\n\n- Durée : 30–60 min\n- Taille du groupe : 2–4 joueurs\n\n## Compétences\n\nAnimation de jeu, biologie végétale de base, réflexion stratégique.\n\n## Matériel\n\n- Boîte du jeu Photosynthesis\n- Une table pour 2 à 4 joueurs\n- Schéma de la photosynthèse\n- Minuteur\n\n## Consignes\n\n- Expliquer la course du soleil\n- Faire grandir de la graine à l'arbre\n- Gérer la lumière et l'ombre\n- Faire le lien avec la photosynthèse",
    "en": "## Presentation\n\nPlayers grow trees from seed to full size as the sun turns around the board. Shadows block light, light points fund growth and mature trees are harvested. Learners explore the plant life cycle and competition for light.\n\n## Audience\n\nFamilies, children from 8, schools (biology), game libraries and nature educators.\n\n## How it runs\n\n2 to 4 players, from 8 years, 30–60 min. Flow: rules, sun revolutions, final scoring, debrief on how forests grow.\n\n- Duration: 30–60 min\n\n## Skills\n\nGame facilitation, basic plant biology, strategic thinking.\n\n## Materials\n\n- Photosynthesis game box\n- One table per 2–4 players\n- Diagram of photosynthesis\n- Timer\n\n## Guidelines\n\n- Explain the sun's path\n- Grow from seed to tree\n- Manage light and shade\n- Link to photosynthesis"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://blueorangegames.eu/fr/jeux/photosynthesis",
     "title": "blueorangegames.eu/fr/jeux/photosynthesis"
    },
    {
     "url": "https://blueorangegames.eu",
     "title": "blueorangegames.eu"
    }
   ],
   "publisher": "blueorange",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-15",
   "page": 15,
   "source_language": "en",
   "title": {
    "fr": "Planet",
    "en": "Planet"
   },
   "summary": {
    "fr": "Un jeu où chaque joueur façonne une planète magnétique en 3D avec des tuiles de continents et attire des animaux dans des habitats adaptés, pour comprendre les biomes et les habitats.",
    "en": "A game in which each player shapes a 3D magnetic planet with continent tiles and attracts animals to suitable habitats, teaching biomes and habitats."
   },
   "description": {
    "fr": "## Présentation\n\nChaque joueur façonne une planète magnétique en 3D en ajoutant des tuiles de continents (océans, forêts, montagnes, déserts, glace). Les animaux s'installent sur les planètes dont les habitats leur conviennent. Les apprenants comprennent les biomes et les habitats.\n\n## Public\n\nFamilles, enfants à partir de 8 ans, écoles (géographie, biologie), ludothèques.\n\n## Déroulement\n\n2 à 4 joueurs, à partir de 8 ans, environ 30 min. Déroulé : règles, 12 tours de pose de tuiles, cartes d'animaux, décompte des points, bilan.\n\n- Durée : 30 min\n- Taille du groupe : 2–4 joueurs\n\n## Compétences\n\nAnimation de jeu, connaissances de base sur les biomes et les habitats des animaux.\n\n## Matériel\n\n- Boîte du jeu Planet\n- Une table pour 2 à 4 joueurs\n- Carte du monde (facultatif)\n- Bloc de score\n\n## Consignes\n\n- Présenter les biomes\n- Façonner sa propre planète\n- Attirer les animaux\n- Comparer les planètes",
    "en": "## Presentation\n\nEach player shapes a 3D magnetic planet by adding continent tiles (oceans, forests, mountains, deserts, ice). Animals settle on the planets whose habitats suit them. Learners understand biomes and habitats.\n\n## Audience\n\nFamilies, children from 8, schools (geography, biology), game libraries.\n\n## How it runs\n\n2 to 4 players, from 8 years, about 30 min. Flow: rules, 12 rounds of tile placement, animal cards, scoring, debrief.\n\n- Duration: 30 min\n\n## Skills\n\nGame facilitation, basic knowledge of biomes and animal habitats.\n\n## Materials\n\n- Planet game box\n- One table per 2–4 players\n- World map (optional)\n- Score pad\n\n## Guidelines\n\n- Present the biomes\n- Shape your own planet\n- Attract the animals\n- Compare the planets"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/blue-orange/69664-planet-3664824000317.html",
     "title": "philibertnet.com/fr/blue-orange/69664-planet-3664824000317.html"
    }
   ],
   "publisher": "blueorange",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-16",
   "page": 16,
   "source_language": "en",
   "title": {
    "fr": "Sanctuary",
    "en": "Sanctuary"
   },
   "summary": {
    "fr": "Un jeu expert où les joueurs conçoivent un zoo moderne géré scientifiquement, en combinant animaux, bâtiments et projets pour atteindre des objectifs de conservation ; une version simplifiée d'Ark Nova.",
    "en": "An expert game in which players plan a modern, scientifically managed zoo, combining animals, buildings and projects to meet conservation goals; a simplified take on Ark Nova."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs conçoivent un zoo moderne, géré scientifiquement, pour les animaux et les visiteurs, en combinant animaux, bâtiments et projets parmi 135 tuiles afin d'atteindre des objectifs de conservation. Une version simplifiée d'Ark Nova.\n\n## Public\n\nAdolescents à partir de 12 ans et adultes, clubs de jeu, tiers-lieux, apprenants des métiers de l'environnement et du soin aux animaux.\n\n## Déroulement\n\n1 à 5 joueurs, à partir de 12 ans, 1 à 2 heures. Déroulé : règles, partie, décompte des points, débat sur la conservation et la captivité.\n\n- Durée : 1–2 h\n- Taille du groupe : 1–5 joueurs\n\n## Compétences\n\nEnseignement d'un jeu expert, notions de biologie de la conservation, conduite d'un débat critique.\n\n## Matériel\n\n- Boîte du jeu Sanctuary\n- Une table pour 1 à 5 joueurs\n- Fiches de résumé des règles\n- Plage horaire longue\n\n## Consignes\n\n- Présenter les objectifs de conservation\n- Planifier l'agencement du zoo\n- Combiner les habitats\n- Débattre du rôle des zoos",
    "en": "## Presentation\n\nPlayers plan a modern, scientifically managed zoo for animals and visitors, combining animals, buildings and projects from 135 tiles to meet conservation goals. A simplified take on Ark Nova.\n\n## Audience\n\nTeenagers from 12 and adults, gaming clubs, third places, learners in environment and animal-care professions.\n\n## How it runs\n\n1 to 5 players, from 12 years, 1–2 hours. Flow: rules, play, scoring, debate on conservation and captivity.\n\n- Duration: 1–2 h\n\n## Skills\n\nTeaching an expert game, conservation-biology notions, leading a critical debate.\n\n## Materials\n\n- Sanctuary game box\n- One table per 1–5 players\n- Rules summary sheets\n- Long time slot\n\n## Guidelines\n\n- Present conservation goals\n- Plan the zoo layout\n- Combine habitats\n- Debate the role of zoos"
   },
   "audiences": [
    "jeunes",
    "tiers-lieux"
   ],
   "topics": [
    "symbiotic-living",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/super-meeple/157551-sanctuary-3760426550073.html",
     "title": "philibertnet.com/fr/super-meeple/157551-sanctuary-3760426550073.html"
    }
   ],
   "publisher": "supermeeple",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-17",
   "page": 17,
   "source_language": "en",
   "title": {
    "fr": "Harmonies",
    "en": "Harmonies"
   },
   "summary": {
    "fr": "Un jeu où les joueurs façonnent un paysage avec des jetons colorés et accueillent des animaux dont ils recréent l'habitat, pour explorer la façon dont les paysages abritent la biodiversité.",
    "en": "A game in which players shape a landscape with coloured tokens and welcome animals whose habitat they recreate, exploring how landscapes shelter biodiversity."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs façonnent un paysage en plaçant des jetons colorés (eau, arbres, montagnes, champs, bâtiments) et accueillent des animaux dont ils recréent l'habitat. Les apprenants explorent la façon dont les paysages abritent la biodiversité.\n\n## Public\n\nFamilles, enfants à partir de 10 ans, ludothèques, écoles et éducateurs à la nature ; un mode solo est disponible.\n\n## Déroulement\n\n1 à 4 joueurs, à partir de 10 ans, 30 à 45 min. Déroulé : règles, partie, décompte des points, discussion sur les habitats locaux.\n\n- Durée : 30–45 min\n- Taille du groupe : 1–4 joueurs\n\n## Compétences\n\nAnimation de jeu, connaissances de base en écologie et sur les paysages.\n\n## Matériel\n\n- Boîte du jeu Harmonies\n- Une table pour 1 à 4 joueurs\n- Photos de paysages locaux\n- Bloc de score\n\n## Consignes\n\n- Présenter les types de paysages\n- Construire avec les jetons\n- Accueillir les animaux\n- Faire le lien avec la nature locale",
    "en": "## Presentation\n\nPlayers shape a landscape by placing coloured tokens (water, trees, mountains, fields, buildings) and welcome animals whose habitat they recreate. Learners explore how landscapes shelter biodiversity.\n\n## Audience\n\nFamilies, children from 10, game libraries, schools and nature educators; a solo mode is available.\n\n## How it runs\n\n1 to 4 players, from 10 years, 30–45 min. Flow: rules, play, scoring, discussion on local habitats.\n\n- Duration: 30–45 min\n\n## Skills\n\nGame facilitation, basic ecology and landscape knowledge.\n\n## Materials\n\n- Harmonies game box\n- One table per 1–4 players\n- Local landscape photos\n- Score pad\n\n## Guidelines\n\n- Present landscape types\n- Build with tokens\n- Host the animals\n- Link to local nature"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/libellud/134456-harmonies-3558380116684.html",
     "title": "philibertnet.com/fr/libellud/134456-harmonies-3558380116684.html"
    }
   ],
   "publisher": "libellud",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-18",
   "page": 18,
   "source_language": "en",
   "title": {
    "fr": "Parks",
    "en": "Parks"
   },
   "summary": {
    "fr": "Un jeu où des randonneurs parcourent un sentier au fil des saisons et collectent des ressources pour visiter des parcs nationaux et prendre des photos, afin de valoriser les espaces protégés, le tourisme lent et l'émerveillement devant la nature.",
    "en": "A game in which hikers walk a trail through the seasons, collecting resources to visit national parks and take photos, valuing protected areas, slow tourism and wonder at nature."
   },
   "description": {
    "fr": "## Présentation\n\nDeux randonneurs par joueur parcourent un sentier au fil des saisons, en collectant des ressources pour visiter des parcs nationaux et prendre des photos. Le jeu valorise les espaces protégés, le tourisme lent et l'émerveillement devant la nature.\n\n## Public\n\nFamilles, enfants à partir de 10 ans, ludothèques, associations de randonnée et de nature, apprenants du tourisme.\n\n## Déroulement\n\n1 à 5 joueurs, à partir de 10 ans, 30 à 60 min. Déroulé : règles, quatre saisons de randonnée, décompte des points, discussion sur les sites protégés locaux.\n\n- Durée : 30–60 min\n- Taille du groupe : 1–5 joueurs\n\n## Compétences\n\nAnimation de jeu, connaissance des espaces protégés et du tourisme durable.\n\n## Matériel\n\n- Boîte du jeu Parks\n- Une table pour 1 à 5 joueurs\n- Carte des parcs naturels locaux\n- Bloc de score\n\n## Consignes\n\n- Présenter les espaces protégés\n- Randonner au fil des saisons\n- Collecter des ressources naturelles\n- Faire le lien avec les parcs locaux",
    "en": "## Presentation\n\nTwo hikers per player walk a trail through the seasons, collecting resources to visit national parks and take photos. The game values protected areas, slow tourism and wonder at nature.\n\n## Audience\n\nFamilies, children from 10, game libraries, hiking and nature associations, tourism learners.\n\n## How it runs\n\n1 to 5 players, from 10 years, 30–60 min. Flow: rules, four seasons of hikes, scoring, discussion on local protected sites.\n\n- Duration: 30–60 min\n\n## Skills\n\nGame facilitation, knowledge of protected areas and sustainable tourism.\n\n## Materials\n\n- Parks game box\n- One table per 1–5 players\n- Map of local natural parks\n- Score pad\n\n## Guidelines\n\n- Present protected areas\n- Hike through seasons\n- Collect nature resources\n- Link to local parks"
   },
   "audiences": [
    "enfants",
    "grand public",
    "associations"
   ],
   "topics": [
    "house-of-nature",
    "house-of-movement"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/matagot/84231-parks-3760146647305.html",
     "title": "philibertnet.com/fr/matagot/84231-parks-3760146647305.html"
    }
   ],
   "publisher": "matagot",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-19",
   "page": 19,
   "source_language": "en",
   "title": {
    "fr": "Écosystème Forêt",
    "en": "Forest Ecosystem"
   },
   "summary": {
    "fr": "Un jeu de draft de cartes où les joueurs construisent un écosystème forestier, chaque espèce rapportant des points selon ses relations avec les autres, pour découvrir les réseaux alimentaires et l'interdépendance.",
    "en": "A card-drafting game in which players build a forest ecosystem, each species scoring through its relations with others, to discover food webs and interdependence."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs choisissent et passent des cartes (draft) pour construire un écosystème forestier carte par carte. Chaque espèce marque des points selon ses relations avec les autres, ce qui permet aux apprenants de découvrir les réseaux alimentaires et l'interdépendance des espèces de la forêt.\n\n## Public\n\nFamilles, enfants à partir d'environ 8 ans, écoles (biologie), éducateurs à la nature et ludothèques.\n\n## Déroulement\n\nJeu court, environ 20 min. Déroulé : règles, tours de draft, décompte des points, bilan sur qui dépend de qui.\n\n- Durée : 20 min\n\n## Compétences\n\nAnimation de jeu, connaissances de base en écologie et sur les réseaux alimentaires.\n\n## Matériel\n\n- Boîte Écosystème Forêt\n- Une table par groupe\n- Affiche du réseau alimentaire (facultatif)\n- Bloc de score\n\n## Consignes\n\n- Expliquer les liens entre espèces\n- Choisir carte par carte\n- Construire une forêt équilibrée\n- Faire le bilan sur les réseaux alimentaires",
    "en": "## Presentation\n\nPlayers draft cards to build a forest ecosystem card by card. Each species scores according to its relations with the others, so learners discover food webs and the interdependence of forest species.\n\n## Audience\n\nFamilies, children from about 8, schools (biology), nature educators and game libraries.\n\n## How it runs\n\nShort game, around 20 min. Flow: rules, drafting rounds, scoring, debrief on who depends on whom.\n\n- Duration: 20 min\n\n## Skills\n\nGame facilitation, basic ecology and food-web knowledge.\n\n## Materials\n\n- Écosystème Forêt box\n- One table per group\n- Food-web poster (optional)\n- Score pad\n\n## Guidelines\n\n- Explain species links\n- Draft card by card\n- Build a balanced forest\n- Debrief on food webs"
   },
   "audiences": [
    "enfants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/origames/125204-ecosysteme-foret-3760243851605.html",
     "title": "philibertnet.com/fr/origames/125204-ecosysteme-foret-3760243851605.html"
    }
   ],
   "publisher": "origames",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-20",
   "page": 20,
   "source_language": "en",
   "title": {
    "fr": "Forêt mixte (Forest Shuffle)",
    "en": "Mixed Forest (Forest Shuffle)"
   },
   "summary": {
    "fr": "Un jeu où les joueurs plantent des arbres et placent autour d'eux animaux, plantes et champignons, en marquant des points pour les synergies écologiques, pour voir comment une forêt mixte favorise la biodiversité.",
    "en": "A game in which players plant trees and place animals, plants and mushrooms around them, scoring ecological synergies to see how a mixed forest supports biodiversity."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs plantent des arbres et placent des animaux, des plantes et des champignons autour d'eux. Les points viennent des synergies écologiques entre espèces, ce qui permet aux apprenants de voir comment une forêt mixte soutient une riche biodiversité.\n\n## Public\n\nAdolescents à partir de 10 ans et adultes, familles, ludothèques, éducateurs à la nature et apprenants de la foresterie.\n\n## Déroulement\n\n2 à 5 joueurs, à partir de 10 ans, 40 à 60 min. Déroulé : règles, partie jusqu'aux cartes d'hiver, décompte des points, bilan sur la gestion forestière.\n\n- Durée : 40–60 min\n- Taille du groupe : 2–5 joueurs\n\n## Compétences\n\nAnimation de jeu, connaissance des espèces et de l'écologie des forêts européennes.\n\n## Matériel\n\n- Boîte du jeu Forêt mixte\n- Une table pour 2 à 5 joueurs\n- Guide d'identification des espèces (facultatif)\n- Bloc de score\n\n## Consignes\n\n- Présenter les espèces de la forêt\n- Planter d'abord les arbres\n- Associer animaux et plantes\n- Faire le bilan sur les synergies",
    "en": "## Presentation\n\nPlayers plant trees and place animals, plants and mushrooms around them. Points come from ecological synergies between species, so learners see how a mixed forest supports rich biodiversity.\n\n## Audience\n\nTeenagers from 10 and adults, families, game libraries, nature educators and forestry learners.\n\n## How it runs\n\n2 to 5 players, from 10 years, 40–60 min. Flow: rules, play until the winter cards, scoring, debrief on forest management.\n\n- Duration: 40–60 min\n\n## Skills\n\nGame facilitation, knowledge of European forest species and ecology.\n\n## Materials\n\n- Forêt mixte game box\n- One table per 2–5 players\n- Species ID guide (optional)\n- Score pad\n\n## Guidelines\n\n- Present forest species\n- Plant trees first\n- Attach animals and plants\n- Debrief on synergies"
   },
   "audiences": [
    "jeunes",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.philibertnet.com/fr/lookout/127821-foret-mixte-3558380113669.html",
     "title": "philibertnet.com/fr/lookout/127821-foret-mixte-3558380113669.html"
    }
   ],
   "publisher": "lookout",
   "uses": [
    "maison"
   ]
  },
  {
   "id": "agora-21",
   "page": 21,
   "source_language": "en",
   "title": {
    "fr": "Élection sans candidat",
    "en": "Election Without Candidates"
   },
   "summary": {
    "fr": "Un processus collectif pour attribuer un rôle sans appel à candidatures : chacun propose et motive une personne, ce qui reconnaît ses qualités et légitime la personne choisie.",
    "en": "A collective process for assigning a role without a call for candidates: everyone proposes and motivates a person, which recognises qualities and legitimises the chosen person."
   },
   "description": {
    "fr": "## Présentation\n\nUn processus collectif pour attribuer un rôle sans appel à candidatures préalable. Chacun propose une personne et motive son choix. L'outil aide à reconnaître les qualités et les compétences de chacun, à encourager l'engagement et à légitimer la personne choisie au sein du groupe.\n\n## Public\n\nTiers-lieux, associations et collectifs souhaitant attribuer des rôles de manière participative.\n\n## Déroulement\n\nVariable selon la taille du groupe, les échanges et les éventuelles objections.\n\n- Durée : variable\n- Taille du groupe : groupe\n\n## Compétences\n\nAnimation, écoute et pratique du consentement.\n\n## Matériel\n\nDescription du rôle, papier et matériel d'écriture.\n\n## Consignes\n\n- Définir le rôle et les critères\n- Choisir et argumenter\n- Écouter et ajuster\n- Décider par consentement",
    "en": "## Presentation\n\nA collective process for assigning a role without a prior call for candidates. Everyone proposes a person and motivates their choice. The tool helps recognise each person’s qualities and skills, encourage engagement and legitimise the chosen person within the group.\n\n## Audience\n\nThird places, associations and collectives wishing to assign roles in a participative way.\n\n## How it runs\n\nVariable depending on group size, exchanges and any objections.\n\n## Skills\n\nFacilitation, listening and consent practice.\n\n## Materials\n\nRole description, paper and writing materials.\n\n## Guidelines\n\n- Define the role and the criteria\n- Choose and argue\n- Listen and adjust\n- Decide by consent"
   },
   "audiences": [
    "tiers-lieux",
    "associations"
   ],
   "topics": [
    "governance",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "udn",
   "uses": [
    "colibrys"
   ]
  },
  {
   "id": "agora-22",
   "page": 22,
   "source_language": "en",
   "title": {
    "fr": "Décision par consentement",
    "en": "Decision by Mutual Consent"
   },
   "summary": {
    "fr": "Un processus de décision où chacun exprime son ressenti puis ses éventuelles objections à une proposition, afin que les objections l'améliorent et que chaque voix soit entendue.",
    "en": "A decision process in which everyone shares their feelings and then any objections to a proposal, so that objections improve the proposal and every voice is heard."
   },
   "description": {
    "fr": "## Présentation\n\nUn processus dans lequel chacun exprime son ressenti, puis d'éventuelles objections à une proposition. Il donne une place à chaque voix, permet de décider au service du projet et utilise les objections pour améliorer la proposition.\n\n## Public\n\nTiers-lieux, associations et collectifs souhaitant prendre des décisions nécessitant l'adhésion du groupe.\n\n## Déroulement\n\nVariable selon la proposition et les éventuelles objections.\n\n- Durée : variable\n- Taille du groupe : groupe\n\n## Compétences\n\nAnimation, écoute et capacité à explorer les objections.\n\n## Matériel\n\nUne proposition claire et un cadre d'animation.\n\n## Consignes\n\n- Clarifier la proposition\n- Exprimer son ressenti\n- Explorer les objections\n- Améliorer la proposition",
    "en": "## Presentation\n\nA process in which everyone expresses their feelings and then any objections to a proposal. It gives every voice a place, decides in service of the project and uses objections to improve the proposal.\n\n## Audience\n\nThird places, associations and collectives wishing to make decisions requiring the group’s buy-in.\n\n## How it runs\n\nVariable depending on the proposal and any objections.\n\n## Skills\n\nFacilitation, listening and the ability to explore objections.\n\n## Materials\n\nA clear proposal and a facilitation framework.\n\n## Guidelines\n\n- Clarify the proposal\n- Express feelings\n- Explore objections\n- Improve the proposal"
   },
   "audiences": [
    "tiers-lieux",
    "associations"
   ],
   "topics": [
    "governance",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "colibrys"
   ]
  },
  {
   "id": "agora-23",
   "page": 23,
   "source_language": "en",
   "title": {
    "fr": "Fiche de rôle",
    "en": "Role Description"
   },
   "summary": {
    "fr": "Un document qui définit la raison d'être, les responsabilités et le périmètre d'autorité d'un rôle, pour structurer le projet, trouver la bonne personne et lui donner un cadre clair pour agir en autonomie.",
    "en": "A document defining a role's purpose, responsibilities and scope of authority, to structure the project, identify the right person and give them a clear framework to act autonomously."
   },
   "description": {
    "fr": "## Présentation\n\nUne fiche de rôle définit la raison d'être, les responsabilités et le périmètre d'autorité d'un rôle. Elle aide à structurer le projet, à trouver la bonne personne et à lui donner un cadre clair dans lequel agir et décider en autonomie.\n\n## Public\n\nTiers-lieux, associations et collectifs souhaitant clarifier les rôles et les responsabilités.\n\n## Déroulement\n\nÀ la création d'un rôle, puis au fil de son évolution.\n\n- Durée : à la création du rôle, puis au fil de l'eau\n\n## Compétences\n\nAnalyse des besoins, clarification et capacité à déléguer.\n\n## Matériel\n\nUn modèle de fiche de rôle.\n\n## Consignes\n\n- Définir la raison d'être\n- Clarifier les responsabilités\n- Fixer les limites de l'autorité\n- Encourager la responsabilité et la confiance",
    "en": "## Presentation\n\nA role description defines a role’s purpose, responsibilities, and scope of authority. It helps structure the project, identify the right person, and give them a clear framework in which to act and make decisions autonomously.\n\n## Audience\n\nCommunity hubs, associations, and collectives wishing to clarify roles and responsibilities.\n\n## How it runs\n\nWhen a role is created and as it evolves.\n\n## Skills\n\nNeeds analysis, clarification, and the ability to delegate.\n\n## Materials\n\nA role description template.\n\n## Guidelines\n\n- Define the purpose\n- Clarify responsibilities\n- Set the limits of authority\n- Encourage accountability and trust"
   },
   "audiences": [
    "tiers-lieux",
    "associations"
   ],
   "topics": [
    "governance",
    "leadership"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "colibrys",
   "uses": []
  },
  {
   "id": "agora-24",
   "page": 24,
   "source_language": "en",
   "title": {
    "fr": "Processus d'intégration des bénévoles",
    "en": "Volunteer Integration Process"
   },
   "summary": {
    "fr": "Un processus où une personne et le collectif se rencontrent, clarifient leurs attentes et vérifient leur adéquation mutuelle, pour trouver où la personne peut s'épanouir et éviter les intégrations inadaptées.",
    "en": "A process in which a person and the collective meet, clarify expectations and check mutual fit, to find where the person can thrive and avoid unsuitable integrations."
   },
   "description": {
    "fr": "## Présentation\n\nUn processus qui permet à une personne et au collectif de se rencontrer, de clarifier leurs attentes et de vérifier qu'ils se conviennent mutuellement. Il aide à repérer où la personne peut s'épanouir dans le projet et à éviter les intégrations inadaptées.\n\n## Public\n\nTiers-lieux, associations et collectifs qui accueillent des bénévoles.\n\n## Déroulement\n\nVariable selon les rencontres et selon qu'une période d'essai est nécessaire.\n\n- Durée : variable\n\n## Compétences\n\nÉcoute, dialogue et discernement collectif.\n\n## Matériel\n\nUn processus d'intégration partagé par le collectif.\n\n## Consignes\n\n- Se rencontrer et s'écouter\n- Vérifier l'adéquation mutuelle\n- En discuter en groupe\n- Intégrer, mettre à l'essai ou arrêter",
    "en": "## Presentation\n\nA process that enables a person and the collective to meet, clarify their expectations, and check whether they are a good fit for one another. It helps identify where the person can thrive in the project and avoid unsuitable integrations.\n\n## Audience\n\nCommunity hubs, associations, and collectives welcoming volunteers.\n\n## How it runs\n\nVaries according to the meetings and whether a trial period is needed.\n\n## Skills\n\nListening, dialogue, and collective discernment.\n\n## Materials\n\nAn integration process shared by the collective.\n\n## Guidelines\n\n- Meet and listen to one another\n- Check mutual fit\n- Discuss as a group\n- Integrate, trial, or stop"
   },
   "audiences": [
    "tiers-lieux",
    "associations"
   ],
   "topics": [
    "governance",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "colibrys",
   "uses": []
  },
  {
   "id": "agora-25",
   "page": 25,
   "source_language": "en",
   "title": {
    "fr": "Charte relationnelle",
    "en": "Relational Charter"
   },
   "summary": {
    "fr": "Une charte qui définit les valeurs et les principes guidant les relations au sein d'un collectif, exprime l'ADN du projet et sert de référence pour clarifier les situations relationnelles.",
    "en": "A charter defining the values and principles that guide relationships within a collective, expressing the project's DNA and serving as a reference to clarify relational situations."
   },
   "description": {
    "fr": "## Présentation\n\nUne charte relationnelle définit les valeurs et les principes qui guident les relations au sein du collectif. Elle exprime l'ADN du projet, offre un cadre commun et sert de référence pour clarifier les situations relationnelles.\n\n## Public\n\nTiers-lieux, associations et collectifs souhaitant construire un cadre relationnel commun.\n\n## Déroulement\n\nLa présenter à l'accueil des nouveaux membres et s'y référer au besoin.\n\n- Durée : permanent (à l'accueil, puis au besoin)\n\n## Compétences\n\nÉcoute, dialogue et capacité à faire vivre le cadre collectif.\n\n## Matériel\n\nUne charte relationnelle accessible à tous.\n\n## Consignes\n\n- Définir des valeurs communes\n- Les communiquer\n- Les mettre en pratique\n- S'y référer en cas de difficulté",
    "en": "## Presentation\n\nA relational charter defines the values and principles that guide relationships within the collective. It expresses the project’s DNA, provides a shared framework, and serves as a reference for clarifying relational situations.\n\n## Audience\n\nCommunity hubs, associations, and collectives wishing to build a shared relational framework.\n\n## How it runs\n\nShare it during onboarding and refer to it as needed.\n\n## Skills\n\nListening, dialogue, and the ability to bring the collective framework to life.\n\n## Materials\n\nA relational charter accessible to everyone.\n\n## Guidelines\n\n- Define shared values\n- Communicate them\n- Put them into practice\n- Refer to them when difficulties arise"
   },
   "audiences": [
    "tiers-lieux",
    "associations"
   ],
   "topics": [
    "governance",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "colibrys",
   "uses": []
  },
  {
   "id": "agora-27",
   "page": 27,
   "source_language": "en",
   "title": {
    "fr": "Dâmbovița Delivery, festival de la rivière",
    "en": "River Delivery (Dâmbovița Delivery)"
   },
   "summary": {
    "fr": "Un festival public de deux jours sur un site de berge réhabilité, démonstration temporaire d'une berge écologiquement reconquise, mêlant loisirs, art, science et débat citoyen.",
    "en": "A two-day public festival on a reclaimed riverside site, a temporary proof of concept of an ecologically reclaimed riverfront mixing recreation, art, science and civic debate."
   },
   "description": {
    "fr": "## Présentation\n\nUn festival public de deux jours organisé directement sur un site de berge réhabilité, conçu comme une preuve de concept vivante et temporaire de la vision Dâmbovița Apă Dulce. Le temps d'un week-end, la berge devient un espace public animé mêlant loisirs, art, science et débat citoyen, pour montrer concrètement à quoi pourrait ressembler une berge écologiquement reconquise. Pendant le festival, nous organisons des tables rondes sur la résilience climatique, des présentations de chercheurs sur la biodiversité, des outils participatifs comme la Carte affective et le lancement d'initiatives liées, comme le concours d'idées Dâmbovița 2035. Plutôt que de plaider seulement pour la transition écologique, le festival permet à des dizaines de milliers de visiteurs de la vivre directement, en utilisant l'ampleur et la joie de l'événement comme argument de persuasion, afin de créer une dynamique publique et institutionnelle en faveur d'un changement durable.\n\n## Public\n\nGrand public (habitants de Bucarest de tous âges et de tous intérêts), ainsi qu'un large écosystème d'organisations partenaires, d'artistes, de chercheurs, d'universités et de groupes citoyens qui conçoivent et animent chacun des activités ; implicitement aussi les décideurs, invités à constater par eux-mêmes le potentiel démontré de la rivière.\n\n## Déroulement\n\nUn événement phare organisé chaque année, sur un tronçon de rivière ou un ponton différent à chaque édition. Chaque édition dure un week-end complet, environ de 10 h à 22 h les deux jours.\n\n- Durée : 1 week-end (2 jours, ~10 h–22 h), annuel\n- Taille du groupe : dizaines de partenaires, dizaines de milliers de visiteurs\n\n## Compétences\n\nProduction et logistique d'événements de grande envergure, coordination de partenariats multi-acteurs (sélectionner et programmer des dizaines de contributeurs indépendants dans un programme cohérent), gestion de bénévoles, communication et relations presse (presse, réseaux sociaux, réalisation d'un film récapitulatif), et recherche de financements auprès de financeurs publics et privés.\n\n## Matériel\n\n- Infrastructure événementielle temporaire\n- Équipement nautique\n- Matériel d'exposition et d'installation de chaque partenaire contributeur\n- Un système de coordination des bénévoles\n- Financement multipartenaire\n\n## Consignes\n\n- Organisé de façon centrale par une organisation et des dizaines de partenaires coorganisateurs à chaque édition (universités, artistes, ONG, clubs sportifs, chercheurs, etc.).\n- Un week-end complet (2 jours), environ de 10 h à 22 h",
    "en": "## Presentation\n\nA two-day public festival staged directly on a reclaimed riverside site, designed to function as a living, temporary proof-of-concept for the Dâmbovița Apă Dulce vision. For one weekend, the riverbank becomes a vibrant public space mixing recreation, art, science and civic debate to demonstrate, in practice, what an ecologically reclaimed riverfront could look like. During the festival, we organise climate-resilience panels, biodiversity presentations by researchers, participatory tools like the Affective Map, and launches of related initiatives such as the Dâmbovița 2035 ideas competition. Rather than only arguing the case for ecological transition, the festival lets tens of thousands of visitors experience it directly — using the sheer scale and joy of the event itself as persuasion, to build public and institutional momentum for permanent change.\n\n## Audience\n\nGeneral public — Bucharest residents of all ages and interests — plus a broad ecosystem of partner organizations, artists, researchers, universities and civic groups who each co-design and run individual activities; implicitly also decision-makers, invited to witness the demonstrated potential of the river firsthand.\n\n## How it runs\n\nA flagship event held annually, at a different river segment/pier each edition. Each edition runs a full weekend, roughly 10:00–22:00 both days.\n\n## Skills\n\nLarge-scale event production and logistics, multi-stakeholder partnership coordination (curating and scheduling dozens of independent contributors into one coherent program), volunteer management, communications/PR (press, social media, aftermovie production), and fundraising across public and private funders.\n\n## Materials\n\n- Temporary event infrastructure\n- Water equipment\n- Exhibition/installation materials from each contributing partner\n- A volunteer coordination system\n- Multi-partner funding\n\n## Guidelines\n\n- Centrally organized by one organisation + dozens of co-organizing partners per edition (universities, artists, NGOs, sports clubs, researchers etc).\n- Full weekend (2 days), ~10:00–22:00"
   },
   "audiences": [
    "grand public",
    "associations",
    "collectivités",
    "experts / techniciens"
   ],
   "topics": [
    "new-gatherings",
    "water-soils",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery-opera-romana",
     "title": "dambovitaapadulce.ro/dambovita-delivery-opera-romana"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-28",
   "page": 28,
   "source_language": "en",
   "title": {
    "fr": "Appel à projets citoyens",
    "en": "Open Calls for Citizen Involvement"
   },
   "summary": {
    "fr": "Un appel public, lancé avant chaque édition de Dâmbovița Delivery, invitant équipes, étudiants, ONG et artistes à proposer des projets et expériences qui animent la berge, pour que le festival soit coécrit par la ville.",
    "en": "A public call, launched before each Dâmbovița Delivery edition, inviting teams, students, NGOs and artists to propose projects and experiments that activate the riverbank, making the festival co-authored by the city."
   },
   "description": {
    "fr": "## Présentation\n\nAvant chaque édition de Dâmbovița Delivery, Nod lance un appel public invitant équipes, étudiants, ONG, artistes et groupes interdisciplinaires à proposer des projets, ateliers, installations ou expériences qui animent la berge. Un exemple concret : l'appel « Dâmbovița Delivery Regie » (2026), sur le thème « La ville en mode test », a invité des propositions traitant la ville comme un espace vivant et testable : installations participatives, prototypes physiques ou numériques, interventions urbaines temporaires, ateliers, performances, jeux urbains, visites guidées, expositions, débats et autres formats participatifs. Les propositions étaient évaluées selon leur lien avec la rivière et la nature urbaine, le degré de véritable participation du public (tester, construire, voter, contribuer, et non seulement regarder), leur caractère expérimental, l'interdisciplinarité, l'implication des jeunes et la capacité d'adaptation ludique. L'appel fait du contenu du festival une création collective de l'écosystème créatif et citoyen de la ville, plutôt qu'une programmation décidée d'en haut, et offre aux équipes jeunes et émergentes une vraie plateforme, un budget et un public.\n\n## Public\n\nÉtudiants, facultés, universités et lycées et leurs enseignants, groupes interdisciplinaires, ONG de l'environnement et citoyennes, artistes, designers, architectes, urbanistes, ingénieurs, chercheurs, etc.\n\n## Déroulement\n\nOrganisé comme une période de candidature définie avant chaque édition du festival. Pour Regie 2026 : appel lancé le 12.06, date limite de candidature le 24.07, projets sélectionnés annoncés le 30.07, événement les 3 et 4.10.\n\n- Durée : 6 semaines de candidature + 2 mois de préparation\n- Taille du groupe : ~40 équipes financées\n\n## Compétences\n\nRédaction de proposition (formuler une idée claire, testable et réalisable), planification de base du projet et du budget, compétences d'animation pour mener un format participatif devant le public, coordination logistique légère avec l'organisation hôte. Soutien offert aux équipes sélectionnées : jusqu'à 500 € de financement direct pour le matériel, la production ou les honoraires ; soutien logistique (tables, chaises, électricité) ; soutien de coordination de l'équipe de Dâmbovița Delivery ; visibilité sur tous les canaux de communication du festival.\n\n## Matériel\n\n- Formulaire de candidature en ligne\n- communication publique\n- le site du festival lui-même comme lieu de réalisation.\n\n## Consignes\n\n- Environ 40 équipes sont acceptées et financées\n- 6 semaines de candidature, 1 semaine pour annoncer la sélection\n- 2 mois de préparation avant l'événement.",
    "en": "## Presentation\n\nAhead of each Dâmbovița Delivery edition, Nod launches a public call inviting teams, students, NGOs, artists & interdisciplinary groups to propose projects, workshops, installations or experiments that activate the riverbank. A concrete example: the \"Dâmbovița Delivery Regie\" call (2026), themed \"The City in Testing Mode\", invited proposals that treat the city as a living, testable space — participatory installations, physical/digital prototypes, temporary urban interventions, workshops, performances, urban games, guided tours, exhibitions, debates and other participatory formats. Proposals were judged on their relationship to the river and urban nature, degree of genuine public participation (testing, building, voting, contributing — not just watching), experimental character, interdisciplinarity, youth involvement, and playful adaptability. The call turns the festival's content into something co-authored by the city's own creative and civic ecosystem rather than curated top-down, giving young and emerging teams a real platform, budget and audience.\n\n## Audience\n\nStudents, faculties/universities/high schools and their teachers, interdisciplinary groups, environment&civic NGOs, artists, designers, architects, urbanists, engineers, researchers etc\n\n## How it runs\n\nRun as a defined application window ahead of each festival edition. For Regie 2026: call launched 12.06, application deadline 24.07, selected projects announced 30.07, event held 3–4.10\n\n## Skills\n\nProposal writing (articulating a clear, testable, feasible idea), basic project and budget planning, facilitation skills to run a participatory format for a public audience, light logistics coordination with the host organization. Support offered to selected teams: Up to €500 in direct funding for materials, production or fees; logistic support (tables, chairs, electricity); coordination support from the Dâmbovița Delivery team; visibility across all festival communication channels.\n\n## Materials\n\n- Online application form\n- public communication\n- the festival site itself as the delivery venue.\n\n## Guidelines\n\n- around 40 teams are accepted and funded\n- 6-week application window, 1 week announce of selection\n- 2 months of preparation before the event."
   },
   "audiences": [
    "étudiants",
    "associations",
    "experts / techniciens"
   ],
   "topics": [
    "territorial-innovation",
    "investments-philanthropy",
    "arts-culture"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/apel-de-proiecte-regie",
     "title": "dambovitaapadulce.ro/apel-de-proiecte-regie"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-29",
   "page": 29,
   "source_language": "en",
   "title": {
    "fr": "Carte affective de la rivière",
    "en": "The Affective Map of the River"
   },
   "summary": {
    "fr": "Un outil de consultation participative où habitants et visiteurs remplissent une grande carte de la rivière Dâmbovița avec leurs souvenirs, idées et souhaits, pour créer un témoignage visuel collectif qui peut éclairer les décisions de régénération.",
    "en": "A participatory consultation tool in which residents and visitors fill a large map of the Dâmbovița River with their memories, ideas and wishes, creating a collective visual record that can inform regeneration decisions."
   },
   "description": {
    "fr": "## Présentation\n\nLa Carte affective est un outil de consultation participative par lequel habitants et visiteurs remplissent une carte grand format de la rivière Dâmbovița lors de sa traversée de la ville avec leurs propres souvenirs, idées et souhaits liés à la rivière. Elle offre aux gens un moyen direct et tangible d'exprimer leur relation à un espace urbain longtemps perçu comme inutilisé ou inaccessible, en transformant des perceptions individuelles en un témoignage visuel collectif qui peut éclairer les décisions sur la régénération de la rivière.\n\n## Public\n\nGrand public : habitants de Bucarest et visiteurs de l'événement de tous âges. Particulièrement efficace pour toucher des personnes qui ne participeraient pas normalement à des consultations publiques formelles.\n\n## Déroulement\n\nInstallée comme un poste fixe lors de grands événements publics consacrés à la rivière (par exemple Dâmbovița Delivery), active pendant toute la durée de l'événement. Les participants peuvent s'y joindre à tout moment ; l'exercice dure 2 à 5 minutes par personne, tandis que la carte continue de s'enrichir tout au long de l'événement.\n\n- Durée : 2–5 min / personne, station ouverte tout l'événement\n- Taille du groupe : 1–2 animateurs, public libre\n\n## Compétences\n\nAnimateurs : animation de base (accueillir les gens, expliquer brièvement l'exercice, encourager un partage ouvert et sans jugement). Aucune compétence technique ou spécialisée n'est nécessaire. Participants : aucune expertise préalable requise.\n\n## Matériel\n\n- grande carte imprimée du corridor de la rivière Dâmbovița\n- notes adhésives et autocollants\n- marqueurs et stylos\n- une table ou un stand (facultatif)\n\n## Consignes\n\n- 1 à 2 animateurs ou bénévoles tiennent le poste de la carte.\n- 2 à 5 min par participant\n- le poste reste ouvert pendant tout l'événement",
    "en": "## Presentation\n\nThe Affective Map is a participatory consultation tool through which residents and visitors fill in a large-scale map of the Dâmbovița River as it crosses the city with their own memories, ideas and wishes related to the river. It gives people a direct, tangible way to voice their relationship with an urban space long perceived as unused or inaccessible, turning individual perceptions into a collective, visual record that can inform decisions on the river's regeneration.\n\n## Audience\n\nGeneral public — residents of Bucharest & event visitors of all ages. Particularly effective at reaching people who wouldn't normally take part in formal public consultations.\n\n## How it runs\n\nDeployed as a standing station within larger public events dedicated to the river (e.g. Dâmbovița Delivery), active for the full duration of the event. Participants can join at any moment; the exercise itself takes 2–5 minutes per person, while the map keeps growing throughout the event.\n\n## Skills\n\nFacilitators: Basic facilitation — welcoming people, explaining the exercise briefly, encouraging open, judgment-free sharing. No technical or specialised skills needed. Participants: No prior expertise required\n\n## Materials\n\n- large printed map of the Dâmbovița river corridor\n- sticky notes/stickers\n- markers/pens\n- a table or stand (optional)\n\n## Guidelines\n\n- 1-2 facilitators/volunteers staff the map station wish.\n- 2–5 min/ participant\n- the station stays open for the whole event"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "water-soils",
    "narratives-storytelling",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nodmakerspace.ro/harta-afectiva",
     "title": "nodmakerspace.ro/harta-afectiva"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-30",
   "page": 30,
   "source_language": "en",
   "title": {
    "fr": "Enquête de perception de la rivière",
    "en": "River Perception Survey"
   },
   "summary": {
    "fr": "Une courte enquête reproductible menée sur des tronçons successifs de la rivière pour mesurer la perception de la Dâmbovița et de la nature urbaine par les habitants, et alimenter consultations, programmation et priorités urbaines.",
    "en": "A short, repeatable survey run on successive river segments to measure how residents perceive the Dâmbovița river and urban nature, feeding consultations, event programming and urban priorities."
   },
   "description": {
    "fr": "## Présentation\n\nUne courte enquête reproductible, déployée sur des tronçons successifs de la rivière, pour mesurer comment les habitants perçoivent leur relation avec la rivière Dâmbovița et, plus largement, avec la nature urbaine. Elle recueille : le profil démographique, la fréquence d'usage des berges, les activités pratiquées, les obstacles perçus (pollution, manque de sécurité, infrastructures médiocres, circulation), les améliorations souhaitées et, selon le tronçon, la confiance dans l'eau filtrée de la rivière, le soutien à la piétonnisation, la croyance en la rivière comme corridor vert fédérateur et la volonté de participer à des actions de plantation ou de nettoyage. Les résultats sont synthétisés dans un court rapport d'interprétation et alimentent directement les consultations publiques, la programmation d'événements et les priorités d'intervention urbaine le long de la rivière.\n\n## Public\n\nHabitants et usagers quotidiens de la zone étudiée : grand public de tous âges, touché en ligne (lien partagé) et sur place pendant les événements (QR code ou tablette).\n\n## Déroulement\n\nMenée par vagues successives, chacune liée à un tronçon de rivière et à un moment précis.\n\n- Durée : 5–10 min / répondant, vagues de plusieurs semaines\n\n## Compétences\n\nAnimateurs : adaptation des questions de l'enquête au contexte local ; analyse de données de base (pourcentages, moyennes sur des échelles de type Likert) ; rédaction de synthèse pour le rapport d'interprétation. Participants : aucune expertise préalable requise.\n\n## Matériel\n\n- Questionnaire Google Forms (adapté à chaque tronçon et à chaque vague)\n- QR code\n\n## Consignes\n\n- Rempli en ligne par la personne elle-même, ou avec l'aide d'un bénévole sur place pendant les événements\n- 5 à 10 min par répondant\n- chaque vague recueille des réponses pendant plusieurs semaines avant d'être clôturée et analysée.",
    "en": "## Presentation\n\nA short, repeatable survey deployed on successive river segments to measure how residents perceive their relationship with the Dâmbovița river and with urban nature more broadly. It captures: demographic profile, frequency of use of the riverside area, activities practiced, perceived barriers (pollution, lack of safety, poor infrastructure, traffic), desired improvements, and — depending on the segment — trust in filtered river water, support for pedestrianization, belief in the river as a unifying green corridor, and willingness to volunteer for planting/clean-up actions. Results are synthesized into a short interpretation report and feed directly into shaping public consultations, event programming and priorities for urban intervention along the river.\n\n## Audience\n\nResidents and everyday users of the surveyed area — general public, all ages, reached online (shared link) and on-site during events (QR code / tablet).\n\n## How it runs\n\nRun in successive waves, each tied to one river segment and one moment in time\n\n## Skills\n\nFacilitators: Adapting survey questions to local context; basic data analysis (percentages, averages on Likert-type scales); synthesis writing for the interpretation report. Participants: No prior expertise required\n\n## Materials\n\n- Google Forms questionnaire (adapted per segment/wave)\n- QR code\n\n## Guidelines\n\n- Self-administered online, or facilitated on-site during events by a volunteer\n- 5–10 min/respondent\n- each wave collects responses over several weeks before being closed and analyzed."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "metrics",
    "water-soils"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-31",
   "page": 31,
   "source_language": "en",
   "title": {
    "fr": "Barrière flottante anti-déchets",
    "en": "Floating Waste Barrier"
   },
   "summary": {
    "fr": "Une barrière flottante low-tech, faite de bidons réemployés et de bâches récupérées, qui retient les déchets plastiques avant qu'ils ne partent en aval et rend la pollution visible pour sensibiliser.",
    "en": "A low-tech floating barrier built from reused containers and recovered banners that stops plastic waste before it flows downstream and makes river pollution visible to raise awareness."
   },
   "description": {
    "fr": "## Présentation\n\nUne barrière flottante simple et ingénieuse qui arrête le plastique et les autres déchets d'origine humaine avant qu'ils ne descendent le courant, construite à partir de bidons de 5 litres réemployés enveloppés dans des bâches publicitaires récupérées. Au-delà de sa fonction directe de nettoyage, l'outil sert de dispositif de sensibilisation concret : il rend la pollution de la rivière visible et tangible, transforme la collecte des déchets en rituel communautaire récurrent et déplace la conversation de « qui ramasse les déchets » vers l'objectif plus profond de réduire la consommation à la source.\n\n## Public\n\nMakers, ONG de l'environnement, pouvoirs publics locaux et autres communautés intéressées par des solutions de lutte contre la pollution low-tech et reproductibles.\n\n## Déroulement\n\nPrototype construit en 2023 par l'équipe du Nod Makerspace ; première barrière de 25 m installée près du boulevard Abatorului, qui a collecté environ 80 kg de déchets le premier mois (plus d'une tonne par an prévue si elle fonctionne en continu). Depuis 2025, extension avec le partenaire Fepra Waste Management / Asociația Planeta Verde : trois barrières sont désormais actives, dont Debarcader Națiunile Unite (installée en avril 2025) et Debarcader Operă (installée en juillet 2025), d'autres sont prévues. Les déchets sont collectés périodiquement à chaque emplacement.\n\n- Durée : permanent (installation + relevés périodiques)\n- Taille du groupe : 2 personnes avec bateau pour l'installation\n\n## Compétences\n\nNotions de base de gréement, nouage et tension de câbles ; compréhension du courant de la rivière et du positionnement pour placer efficacement la barrière ; compétences de base en fabrication et en sciage pour assembler les flotteurs et le filet.\n\n## Matériel\n\n- Bouteilles plastiques de 5 L réemployées (flotteurs)\n- Bâches publicitaires récupérées (corps en filet de la barrière)\n- 4 manilles de gréement avec boulons, corde en polypropylène + un bateau\n\n## Consignes\n\n- 2 personnes avec accès à un bateau, pour l'installation et le démontage\n- Infrastructure permanente. Contrôles techniques périodiques en plus des tournées de vidage des déchets.\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Fepra / Asociația Planeta Verde.",
    "en": "## Presentation\n\nA simple, inventive floating barrier that stops plastic and other human-made waste before it flows downstream, built from reused 5-litre containers wrapped in recovered advertising banners. Beyond its direct cleanup function, the tool works as a hands-on awareness device: it makes river pollution visible and tangible, turns waste collection into a recurring community ritual, and shifts the conversation from \"who collects the trash\" to the deeper goal of reducing consumption at the source.\n\n## Audience\n\nMakers, environmental NGOs, local public authorities and other communities interested in low-tech, replicable pollution-control solutions\n\n## How it runs\n\nPrototype built in 2023 by the Nod Makerspace team, first 25m barrier installed near Bd. Abatorului, collecting ~80 kg of waste in its first month (projected 1+ tonne/year if run continuously). From 2025, expanded with partner Fepra Waste Management / Asociația Planeta Verde: three barriers now active — Debarcader Națiunile Unite (installed April 2025), Debarcader Operă (installed July 2025), with more planned. Waste is collected periodically at each location.\n\n## Skills\n\nBasic rigging/knot-tying and cable tensioning, Understanding of river flow/positioning to place the barrier effectively, Basic fabrication and sawing skills to assemble floats and mesh.\n\n## Materials\n\n- Reused 5L plastic bottles (floats)\n- Recovered advertising banners (mesh body of the barrier)\n- 4 rigging shackles with bolts, polypropylene rope + a boat\n\n## Guidelines\n\n- 2 p. with boat access, for installing/dismantling\n- Ongoing infrastructure. Periodic technical checks beyond the waste-emptying rounds.\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Fepra / Asociația Planeta Verde."
   },
   "audiences": [
    "associations",
    "collectivités",
    "experts / techniciens"
   ],
   "topics": [
    "low-tech",
    "water-soils"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/bariera-plutitoare",
     "title": "dambovitaapadulce.ro/bariera-plutitoare"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-32",
   "page": 32,
   "source_language": "en",
   "title": {
    "fr": "Vidage citoyen de la barrière flottante",
    "en": "Community River Clean-up Actions"
   },
   "summary": {
    "fr": "Des séances périodiques où les habitants vident, trient et recensent les déchets retenus par la barrière flottante, pour rendre la pollution visible et chiffrable et créer un rituel citoyen récurrent autour de la rivière.",
    "en": "Periodic sessions where residents empty, sort and log the waste trapped by the floating barrier, making pollution visible and countable and building a recurring civic ritual around the river."
   },
   "description": {
    "fr": "## Présentation\n\nDes séances de nettoyage périodiques qui invitent les habitants à vider directement les déchets retenus par la barrière, à les trier et à consigner les résultats (sacs collectés, volume, photo) dans un groupe WhatsApp partagé. L'objectif n'est pas seulement de nettoyer : il s'agit de rendre la pollution visible et chiffrable, de créer un rituel citoyen récurrent autour de la rivière et de déplacer le débat public de « qui doit ramasser cela » vers la réduction de la consommation en amont. Chaque séance rend public son impact (nombre de bénévoles, sacs collectés, m³ de déchets).\n\n## Public\n\nGrand public : habitants, familles, étudiants, groupes de bénévoles d'entreprises (RSE) ; aucune expérience préalable requise, ouvert à tous les âges pour un travail physique léger en plein air.\n\n## Déroulement\n\nSéances récurrentes à chaque emplacement de barrière, annoncées individuellement. Chaque séance se déroule en général sur une journée, de quelques heures ; la fréquence suit l'accumulation des déchets à chaque barrière.\n\n- Durée : quelques heures / session\n- Taille du groupe : 1–2 animateurs + bénévoles\n\n## Compétences\n\nParticipants : rien n'est requis, hormis la bonne volonté et une connaissance de base de la sécurité ; Animateurs : compétences légères de coordination et de communication pour briefer les groupes et suivre les quantités collectées.\n\n## Matériel\n\n- Gants de protection\n- Sacs poubelle HDPE de 240 L\n- Bac de collecte sécurisé à chaque site de barrière\n- Chaussures confortables, chapeaux et gourdes réutilisables\n\n## Consignes\n\n- 1 à 2 animateurs, qui informent les bénévoles sur place des règles de sécurité et de tri\n- les bénévoles vident la barrière, trient les plastiques et la matière biodégradable, déposent les sacs scellés dans les bacs prévus, puis consignent le décompte et une photo dans le groupe WhatsApp de l'équipe.",
    "en": "## Presentation\n\nPeriodic clean-up sessions that invite residents to directly empty the waste trapped by the barrier, sort it, and log the results (bags collected, volume, photo) in a shared WhatsApp group. The goal isn't only cleaning — it's making pollution visible and countable, building a recurring civic ritual around the river, and shifting public conversation from \"who should collect this\" toward reducing consumption in the first place. Each session publicly reports its impact (number of volunteers, bags collected, m³ of waste).\n\n## Audience\n\nGeneral public — local residents, families, students, corporate/CSR volunteer groups; no prior experience needed, open to all ages willing to do light physical work outdoors.\n\n## How it runs\n\nRecurring sessions at each barrier location, announced individually. Each session typically runs as a single-day event of a few hours; frequency follows the accumulation of waste at each barrier.\n\n## Skills\n\nParticipants: None required beyond willingness and basic safety awareness; Facilitators: light coordination and communication skills to brief groups and track collected quantities.\n\n## Materials\n\n- Protective gloves\n- HDPE 240L garbage bags\n- Secured collection bin at each barrier site\n- Comfy shoes, hats & reusable water bottles\n\n## Guidelines\n\n1-2 facilitators, briefing volunteers on safety&sorting rules on-site, volunteers empty the barrier, sort plastics from biodegradable matter, deposit sealed bags in the specific bins, log the count + a photo in the team's WhatsApp group."
   },
   "audiences": [
    "grand public",
    "entreprises"
   ],
   "topics": [
    "water-soils",
    "new-gatherings"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/bariera-plutitoare",
     "title": "dambovitaapadulce.ro/bariera-plutitoare"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-33",
   "page": 33,
   "source_language": "en",
   "title": {
    "fr": "Ramassage citoyen de déchets",
    "en": "Community Clean-up Actions"
   },
   "summary": {
    "fr": "Des bénévoles ramassent les déchets sur les berges, dans les rues et sur des terrains oubliés entre domaine public et privé, pour rendre visibles ces espaces négligés et créer un sentiment d'appartenance.",
    "en": "Volunteers clean litter from riverbanks, streets and forgotten land between public and private ownership, making neglected spaces visible and building a sense of ownership around them."
   },
   "description": {
    "fr": "## Présentation\n\nDes bénévoles se réunissent pour nettoyer physiquement les déchets sur les berges, dans les rues voisines et sur des parcelles oubliées, souvent à cheval sur le public et le privé et qu'aucune institution n'entretient activement. L'objectif n'est pas seulement le nettoyage : il s'agit de rendre visibles des espaces partagés négligés, de montrer ce que l'action citoyenne collaborative peut accomplir, de produire un impact concret et publiquement rapporté (bénévoles, sacs, m³ de déchets) et de créer un sentiment d'appartenance autour des espaces urbains proches de la rivière.\n\n## Public\n\nGrand public : habitants, familles, étudiants, réseaux de bénévoles d'associations partenaires ; aucune expérience préalable requise, ouvert à toute personne prête à effectuer un travail physique léger en plein air.\n\n## Déroulement\n\nRécurrent, plusieurs fois par an, chaque séance étant liée à une date et à une zone précises. Chaque séance dure quelques heures et commence en général à un point et une heure de rendez-vous fixes.\n\n- Durée : quelques heures / session\n- Taille du groupe : 1–2 animateurs + bénévoles\n\n## Compétences\n\nParticipants : rien n'est requis ; Animateurs : compétences de base en logistique et en coordination (répartir les participants en équipes, informer sur la sécurité, compter et rapporter les résultats).\n\n## Matériel\n\n- Gants de protection\n- Sacs poubelle HDPE de 240 L\n- Chaussures confortables, chapeaux et gourdes réutilisables, selon la météo\n\n## Consignes\n\n- 1 à 2 animateurs. Les participants s'inscrivent à l'avance via un Google Form\n- le jour même, ils se retrouvent à un point fixe, sont répartis en équipes et en zones par les animateurs, reçoivent un bref briefing de sécurité, puis nettoient leur zone attribuée.",
    "en": "## Presentation\n\nCommunity volunteers gather to physically clean litter from riverbanks, nearby streets and forgotten pockets of land — often areas caught between public and private ownership that no institution actively maintains. The goal isn't only the cleanup itself: it's making neglected shared spaces visible, demonstrating what collaborative civic action can achieve, generating a concrete, publicly reported impact (volunteers, bags, m³ of waste), and building a sense of ownership and belonging around the urban spaces near the river.\n\n## Audience\n\nGeneral public — local residents, families, students, partner-association volunteer networks; no prior experience needed, open to anyone willing to do light outdoor physical work\n\n## How it runs\n\nRecurring, several times a year, each tied to a specific date and zone. Each single session runs a few hours, typically starting with a fixed meeting point/time.\n\n## Skills\n\nParticipants: None required; Facilitators: basic logistics and coordination skills — splitting participants into teams, briefing on safety, tallying and reporting results\n\n## Materials\n\n- Protective gloves\n- HDPE 240L garbage bags\n- Comfy shoes, hats & reusable water bottles, depending on the weather\n\n## Guidelines\n\n- 1-2 facilitators. Participants pre-register via a Google Form\n- on the day they meet at a fixed point, are split into teams/zones by facilitators, short safety briefing, then clean their assigned zone"
   },
   "audiences": [
    "grand public",
    "associations"
   ],
   "topics": [
    "water-soils",
    "new-gatherings"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/ecologizare-opera-romana-5-septembrie",
     "title": "dambovitaapadulce.ro/ecologizare-opera-romana-5-septembrie"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-34",
   "page": 34,
   "source_language": "en",
   "title": {
    "fr": "Plantations citoyennes sur les berges",
    "en": "Riverbank Planting Actions"
   },
   "summary": {
    "fr": "Des bénévoles plantent des arbustes et des vivaces locales sur des parcelles de berge nues ou dégradées, guidés par des experts en horticulture, pour développer la biodiversité et faire de la plantation un rituel citoyen récurrent.",
    "en": "Volunteers plant native shrubs and perennials on bare or degraded riverbank patches, guided by horticultural experts, to build biodiversity and turn planting into a recurring civic ritual."
   },
   "description": {
    "fr": "## Présentation\n\nDes bénévoles plantent des arbustes et des plantes herbacées vivaces d'espèces locales ou indigènes sur des parcelles de verdure nues ou dégradées le long de la berge, guidés par des organisations partenaires disposant d'une expertise horticole et écologique. Au-delà de l'effet immédiat de verdissement, l'action construit une biodiversité durable le long du corridor de la rivière, produit un modèle tangible et mesurable de réhabilitation écologique et, calée sur des dates symboliques comme la Journée internationale des rivières, fait de la plantation un rituel citoyen récurrent qui reconnecte les citoyens à la rivière.\n\n## Public\n\nGrand public : bénévoles, familles, étudiants, groupes d'entreprises (RSE)\n\n## Déroulement\n\nAnnuel ou récurrent, en général calé sur une date symbolique ; édition phare le 14 mars (Journée internationale des rivières). Séance d'une journée, de quelques heures, programmée en général au début du printemps pour une meilleure reprise des plantes.\n\n- Durée : quelques heures, annuel (14 mars)\n- Taille du groupe : 1 organisateur + 1 paysagiste + bénévoles\n\n## Compétences\n\nParticipants : rien n'est requis ; Organisateurs : une expertise horticole ou écologique est nécessaire pour choisir les espèces locales adaptées et guider la bonne technique de plantation (espacement, profondeur, arrosage) ; logistique et coordination légères de l'événement.\n\n## Matériel\n\n- plantes locales ou indigènes\n- outils de plantation (bêches, truelles, gants), eau d'arrosage\n- paillis\n- chaussures confortables, chapeaux et gourdes\n\n## Consignes\n\n- 1 organisateur, 1 expert paysagiste. Les participants s'inscrivent à l'avance via un Google Form\n- le jour même, les bénévoles sont répartis en équipes et en zones, l'expert guide la bonne technique de plantation et le choix des espèces.",
    "en": "## Presentation\n\nCommunity volunteers plant shrubs and perennial herbaceous plants of local/native species on bare or degraded green patches along the riverbank, guided by partner organizations with horticultural and ecological expertise. Beyond the immediate greening effect, the action builds long-term biodiversity along the river corridor, produces a tangible, measurable model of ecological rehabilitation, and — timed to symbolic dates such as International Rivers Day — turns planting into a recurring civic ritual that reconnects citizens with the river.\n\n## Audience\n\nGeneral public — volunteers, families, students, corporate/CSR groups\n\n## How it runs\n\nAnnual/recurring, usually timed to a symbolic date — flagship edition on 14 March (International Rivers Day). Single-day session, a few hours long, typically scheduled in early spring for best plant survival.\n\n## Skills\n\nParticipants: None required; Organisers: Horticultural/ecological expertise is needed to select appropriate native species and guide correct planting technique (spacing, depth, watering); light event logistics and coordination.\n\n## Materials\n\n- local/native plants\n- planting tools (spades, trowels, gloves), water for irrigation\n- mulch\n- comfy shoes, hats & water bottles\n\n## Guidelines\n\n- 1 organiser, 1 landscape expert. Participants pre-register via a Google Form\n- on the day, volunteers are split into teams/zones, the expert guides correct planting technique and species choice"
   },
   "audiences": [
    "grand public",
    "entreprises"
   ],
   "topics": [
    "land-regeneration",
    "water-soils",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://tinyurl.com/247dvc26",
     "title": "tinyurl.com/247dvc26"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-35",
   "page": 35,
   "source_language": "en",
   "title": {
    "fr": "Gardiens de la rivière",
    "en": "River Custodians"
   },
   "summary": {
    "fr": "Un poste rémunéré de personnes qui relient balades en bateau, barrière flottante et actions de nettoyage en une présence continue sur la rivière : accueil des visiteurs, sécurité, documentation des activités et des déchets collectés.",
    "en": "A paid role of people who link boat rides, the floating barrier and clean-up actions into one staffed presence on the river, welcoming visitors, ensuring safety and documenting activity and waste collected."
   },
   "description": {
    "fr": "## Présentation\n\nLes Gardiens de la rivière sont l'ossature humaine qui relie plusieurs outils de DAD en une présence continue sur l'eau. Ils transportent la flotte de bateaux d'un lieu à l'autre, accueillent les visiteurs à chaque point d'accès à l'eau, expliquent le but et la vision du programme et encouragent activement la participation à la collecte des déchets de la rivière. Ils veillent aussi à ce que les usagers respectent les règles de sécurité sur l'eau, à ce que les bateaux soient correctement amarrés à quai, et documentent, avec des photos, à la fois les activités réalisées et la quantité de déchets collectés sur la barrière flottante. Concrètement, ce rôle transforme trois outils distincts (balades en bateau, barrière flottante et actions de nettoyage de la rivière) en une présence cohérente et encadrée sur la berge, en s'assurant que chacun fonctionne réellement au quotidien, et pas seulement pendant les week-ends phares du festival.\n\n## Public\n\nCitoyens disponibles le week-end, à l'aise en plein air et près de l'eau, avec un style de communication fiable, calme mais ferme ; emploi rémunéré.\n\n## Déroulement\n\n20 à 25 jours d'activation par an, de 1 à 2 heures chacun, en général le week-end, aux pontons.\n\n- Durée : créneaux de 1–2 h, 20–25 jours / an\n- Taille du groupe : 1–2 gardiens\n\n## Compétences\n\nPermis de conduire de catégorie B, connaissances de base de la sécurité sur l'eau, communication avec le public et gestion légère des conflits, fiabilité et autonomie (souvent seul pour toute une vacation), coordination logistique légère entre les sites.\n\n## Matériel\n\n- La flotte de bateaux et un véhicule tracteur ou une remorque\n- Gilets de sauvetage et équipement de sécurité sur l'eau\n- Un téléphone ou un appareil photo pour la documentation, et l'accès au canal de signalement des déchets de la barrière (groupe WhatsApp).\n\n## Consignes\n\nVacations de 1 à 2 heures, 20 à 25 fois par an, concentrées sur les week-ends",
    "en": "## Presentation\n\nRiver Custodians are the human backbone linking several DAD tools into one continuous presence on the water. They transport the boat fleet between locations, welcome visitors at each water-access point, explain the program's purpose and vision, and actively encourage participation in collecting waste from the river. They also make sure users follow on-water safety rules, keep boats properly secured while docked, and document — with photos — both the activities carried out and the quantity of waste collected from the floating barrier. In practice, the role turns three separate tools — boat rides, the floating barrier, and river clean-up actions — into one coherent, staffed presence on the riverbank, making sure each one actually works day-to-day, not only during flagship festival weekends.\n\n## Audience\n\nCitizens, available on weekends, comfortable outdoors and around water, with a trustworthy, calm-but-firm communication style; remunerated job.\n\n## How it runs\n\n20–25 activation days per year, 1–2 hours each, usually on weekends, at the docks\n\n## Skills\n\nCategory B driving license, basic water-safety knowledge, public-facing communication and light conflict management, reliability and independence (often working solo for a full shift), light logistics coordination between locations.\n\n## Materials\n\n- The boat fleet and a towing vehicle/trailer\n- Life jackets and on-water safety equipment\n- A phone or camera for documentation, access to the barrier's waste-reporting channel (WhatsApp group).\n\n## Guidelines\n\n1–2 hour shifts, 20–25 times a year, concentrated on weekends"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "water-soils",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nodmakerspace.ro/job-custode-barci",
     "title": "nodmakerspace.ro/job-custode-barci"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-36",
   "page": 36,
   "source_language": "en",
   "title": {
    "fr": "Concours d'idées Dâmbovița 2035",
    "en": "Ideas / Vision Competition"
   },
   "summary": {
    "fr": "Un appel international invitant des professionnels et des équipes interdisciplinaires à proposer des concepts visionnaires pour 6 zones clés le long de la Dâmbovița, en repensant la rivière comme un corridor urbain vert et bleu.",
    "en": "An international call for professionals and interdisciplinary teams to propose visionary concepts for 6 key zones along the Dâmbovița, reimagining the river as a green-blue urban corridor."
   },
   "description": {
    "fr": "## Présentation\n\nUn appel international invitant des professionnels et des équipes interdisciplinaires (architecture, urbanisme, paysagisme, ingénierie environnementale, design urbain) à proposer des concepts visionnaires pour 6 zones clés le long de la Dâmbovița, en repensant la rivière comme un corridor urbain vert et bleu plutôt que comme un canal routier des années 1980. L'appel vise à ouvrir un débat public sur la façon dont la ville peut se reconnecter à la rivière grâce à un aménagement favorable aux piétons et aux cyclistes et fondé sur la nature, et à alimenter un modèle de gestion de la rivière à long terme. Les concepts doivent être visuellement expressifs et accessibles à un large public ; les propositions lauréates sont exposées publiquement, en ligne et physiquement sur place dans leurs zones respectives, et offrent aux communautés et aux autorités des repères concrets pour la future régénération.\n\n## Public\n\nProfessionnels et équipes interdisciplinaires d'architecture, d'urbanisme, de paysagisme, d'ingénierie environnementale et de design urbain ; ouvert aux candidatures collaboratives incluant des étudiants ou des créatifs de domaines voisins.\n\n## Déroulement\n\nEnviron 5 semaines d'appel ouvert (lancement, visites de site avec les organisateurs, date limite de dépôt), suivies d'une semaine d'évaluation par un jury international et d'un événement public de présentation des résultats.\n\n- Durée : ≈ 5 semaines + 1 semaine de jury\n- Taille du groupe : équipes professionnelles\n\n## Compétences\n\nCompétences professionnelles de conception et techniques en architecture, urbanisme, paysagisme ou ingénierie environnementale ; capacité à traduire des visions urbaines complexes en concepts visuellement convaincants et accessibles au public.\n\n## Matériel\n\n- Cahier des charges du concours publié\n- Planches de présentation visuelles et graphiques\n- Canal de dépôt en ligne\n- Espace d'exposition\n\n## Consignes\n\nLes équipes choisissent l'une des 6 zones d'étude et déposent une planche conceptuelle visuelle illustrant la régénération urbaine",
    "en": "## Presentation\n\nAn international call inviting professionals&interdisciplinary teams (architecture, urbanism, landscape design, environmental engineering, urban design) to propose visionary concepts for 6 key zones along the Dâmbovița, reimagining the river as a green-blue urban corridor rather than a 1980s traffic canal. The call is meant to open public debate on how the city can reconnect to the river through pedestrian- and cyclist-friendly, nature-based design, and to feed a long-term river-management model. Concepts must be visually expressive and accessible to a general audience — the winning proposals are exhibited publicly, both online and physically on-site in their respective zones, giving communities and authorities concrete reference points for future regeneration.\n\n## Audience\n\nProfessionals and interdisciplinary teams from architecture, urbanism, landscape architecture, environmental engineering and urban design; open to collaborative entries including students or creatives from related fields.\n\n## How it runs\n\nRoughly a 5-week open call (launch, site visits with organizers, submission deadline), followed by a 1-week international jury evaluation and a public results event.\n\n## Skills\n\nProfessional-level design and technical skills in architecture, urban planning, landscape design or environmental engineering; ability to translate complex urban visions into visually compelling, publicly accessible concepts.\n\n## Materials\n\n- Published competition brief\n- Visual/graphic presentation boards\n- Online submission channel\n- Exhibition space\n\n## Guidelines\n\nTeams choose one of 6 study areas& submit a visual concept board illustrating urban regeneration"
   },
   "audiences": [
    "experts / techniciens",
    "étudiants"
   ],
   "topics": [
    "territorial-innovation",
    "house-of-form",
    "water-soils"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.anuala.ro/dambovita2035/",
     "title": "anuala.ro/dambovita2035"
    },
    {
     "url": "https://www.anuala.ro/dambovita2035/proiecte/",
     "title": "anuala.ro/dambovita2035/proiecte"
    }
   ],
   "publisher": "patzaichin",
   "uses": [
    "dad",
    "anuala"
   ]
  },
  {
   "id": "agora-37",
   "page": 37,
   "source_language": "en",
   "title": {
    "fr": "Manifeste pour la Dâmbovița",
    "en": "Manifesto for the River"
   },
   "summary": {
    "fr": "Un document de plaidoyer coécrit appelant administration, entreprises, monde académique et ONG à faire de la rivière un corridor de créativité et de collaboration, signé par de hauts responsables comme engagement citable.",
    "en": "A co-authored advocacy document calling on administration, business, academia and NGOs to turn the river into a corridor of creativity and collaboration, signed by top officials as a citable commitment."
   },
   "description": {
    "fr": "## Présentation\n\nUn document de plaidoyer concis, coécrit, qui appelle l'administration publique, les entreprises, le monde académique, la recherche et les ONG à transformer la rivière en un corridor de créativité et de collaboration générant du capital économique, scientifique, social et de réputation. Il est structuré en blocs clairs et persuasifs : une Vision (la rivière comme corridor vert et bleu d'ici 2035 et modèle national de réhabilitation écologique d'ici 2050), une section Contexte qui nomme le potentiel inexploité de la rivière, une Finalité commune, quatre Objectifs communs (un modèle de gouvernance en coalition ; l'éducation à la durabilité ; financements et partenariats, etc.), ainsi que des Actions possibles et souhaitables (reproduire des projets pilotes comme Dâmbovița Delivery, des barrières flottantes anti-déchets, des interventions d'acupuncture urbaine, des campagnes de sensibilisation). Présenté lors d'une conférence de presse et signé physiquement par de hauts responsables, il transforme la bonne volonté institutionnelle en un engagement documenté et citable, un outil de persuasion visant directement à rallier les autorités à l'agenda de la transition écologique.\n\n## Public\n\nDécideurs et acteurs institutionnels : gouvernement, Chancellerie du Premier ministre, mairie de la ville et mairies d'arrondissement, organismes de développement métropolitain, et médias.\n\n## Déroulement\n\nRédigé et signé lors d'une conférence de presse (pendant Dâmbovița Delivery), il fonctionne ensuite comme un document ouvert et vivant : il invite d'autres institutions à le rejoindre au fil du temps, avec un horizon affiché à 2035 (corridor vert et bleu) et à 2050 (réhabilitation écologique complète).\n\n- Durée : une signature publique, horizon 2035–2050\n\n## Compétences\n\nRédaction de politique publique et de plaidoyer (structurer de façon persuasive la vision, le contexte, les objectifs partagés et les actions concrètes), construction de relations avec les parties prenantes pour obtenir des signatures de haut niveau, prise de parole en public et animation de conférence de presse, construction de coalition et suivi.\n\n## Matériel\n\n- Document imprimé à l'identité visuelle du projet\n- Page de signatures\n- Logistique de la conférence de presse (lieu, invitations aux médias, visuels)\n\n## Consignes\n\n- Rédigé et porté par au moins 1 organisation ou équipe, signé physiquement lors d'une conférence de presse par de hauts responsables\n- Un seul événement formel de signature et de lancement",
    "en": "## Presentation\n\nA concise advocacy document, co-authored, calling on public administration, business, academia/research&NGOs to transform the river into a corridor of creativity and collaboration that generates economic, scientific, social and reputational capital. It is structured in clear persuasive blocks: a Vision (the river as a green-blue corridor by 2035, and a national model of ecological rehabilitation by 2050), a Context section naming the river's untapped potential, a Common Purpose, four Common Objectives (a coalition governance model; sustainability education; funding&partnerships etc), + Possible & Desirable Actions (replicating pilot projects like Dâmbovița Delivery, floating waste barriers, urban-acupuncture interventions, awareness campaigns). Presented at a press conference and physically signed by top officials, it converts institutional goodwill into a documented, citable commitment — a persuasion tool aimed squarely at winning authorities over to the ecological-transition agenda.\n\n## Audience\n\nDecision-makers and institutional stakeholders — government, the Prime Minister's Chancellery, city hall / district mayoralties, metropolitan development bodies + media\n\n## How it runs\n\nDrafted & signed at a press conference (during Dâmbovița Delivery), functions afterward as an open, living document: it invites further institutions to join over time, with a stated horizon running to 2035 (green-blue corridor) and 2050 (full ecological rehabilitation).\n\n## Skills\n\nPolicy/advocacy writing (structuring vision, context, shared objectives and concrete actions persuasively), stakeholder relationship-building to secure high-level signatures, public-speaking and press-conference facilitation, coalition-building and follow-up.\n\n## Materials\n\n- Branded printed document\n- Signature page\n- Press-conference logistics (venue, media invitations, visuals)\n\n## Guidelines\n\n- Drafted & led by at least 1 organisation / team, physically signed at a press conference by top officials\n- A single formal signing / launch event"
   },
   "audiences": [
    "collectivités"
   ],
   "topics": [
    "governance",
    "narratives-storytelling",
    "water-soils"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nodmakerspace.ro/wp-content/uploads/2024/11/Manifest-pentru-Dambovita.pdf",
     "title": "nodmakerspace.ro/wp-content/uploads/2024/11/Manifest-pentru-Dambovita.pdf"
    }
   ],
   "publisher": "patzaichin",
   "uses": [
    "dad",
    "nod"
   ]
  },
  {
   "id": "agora-38",
   "page": 38,
   "source_language": "en",
   "title": {
    "fr": "Débat de rue pour la transition écologique",
    "en": "Street Debate for Ecological Transition"
   },
   "summary": {
    "fr": "Une table ronde d'experts tenue dans l'espace public, sur la berge au milieu de la foule d'un festival, pour que les passants puissent s'arrêter, écouter et participer, et faire de l'action climatique un sujet citoyen quotidien.",
    "en": "An expert panel discussion held in public space, on the riverbank amid a festival crowd, so passersby can stop, listen and join in, making climate action an everyday civic topic."
   },
   "description": {
    "fr": "## Présentation\n\nUne table ronde d'experts tenue directement dans l'espace public ou dans la rue, sur la berge, au milieu de la foule d'un festival, plutôt que dans une salle de conférence fermée, de sorte que les passants puissent s'arrêter, écouter et se joindre à la discussion aux côtés des spécialistes invités. Exemples de sujets : comment transformer la Dâmbovița en corridor vert et bleu, réduire la circulation automobile sur le Splaiul Dâmboviței, lutter contre les îlots de chaleur urbains et réduire l'impact du bruit et de la pollution de l'air sur la qualité de vie. Les intervenants viennent de l'urbanisme, de la santé publique, de l'écologie et de l'administration locale. L'objectif est de traduire les arguments techniques de résilience climatique en une conversation publique accessible, de bâtir une compréhension partagée entre citoyens et décideurs et de faire de l'action climatique un sujet civique du quotidien plutôt qu'un sujet réservé aux experts.\n\n## Public\n\nGrand public et visiteurs du festival de passage (sans inscription, cadre informel en plein air), aux côtés de spécialistes invités (urbanisme, santé publique, écologie, administration locale) et de modérateurs de la société civile.\n\n## Déroulement\n\nOrganisé comme une session programmée dans le cadre du festival Dâmbovița Delivery. Chaque session dure environ 1 à 1,5 heure.\n\n- Durée : 1–1,5 h\n- Taille du groupe : 1 modérateur + 3–5 intervenants, public libre\n\n## Compétences\n\nModération de table ronde et animation de prise de parole en public, capacité à traduire des sujets techniques ou politiques dans un langage accessible, sélection d'intervenants de plusieurs disciplines, logistique légère d'événement (sonorisation, sièges, enregistrement).\n\n## Matériel\n\n- Scène ou espace de sièges en plein air\n- microphone et système de sonorisation\n- notes de briefing du modérateur\n- installation facultative d'enregistrement ou de diffusion en direct pour une publication ultérieure\n\n## Consignes\n\n- 1 modérateur\n- 3 à 5 spécialistes invités par table ronde, issus de disciplines différentes\n- la parole est ouverte pour des questions et commentaires de toute personne de passage.",
    "en": "## Presentation\n\nAn expert panel discussion held directly in public/street space — on the riverbank, in the middle of a festival crowd — rather than in a closed conference room, so passersby can stop, listen and join in alongside invited specialists. Examples of topics: how to transform the Dâmbovița into a green-blue corridor, cut car traffic on Splaiul Dâmboviței, fight urban heat islands, and reduce the impact of noise and air pollution on quality of life. Panelists span urbanism, public health, ecology and local administration. The goal is to translate technical climate-resilience arguments into an accessible public conversation, build shared understanding between citizens and decision-makers, and normalize climate action as an everyday civic topic rather than an expert-only one.\n\n## Audience\n\nGeneral public / festival visitors passing by (no registration needed, informal open-air setting), alongside invited specialists (urbanism, public health, ecology, local administration) and civil-society moderators.\n\n## How it runs\n\nHeld as a scheduled session within the Dâmbovița Delivery festival program. Each session runs roughly 1–1.5 hours.\n\n- Duration: 1–1,5 h\n\n## Skills\n\nPanel moderation and public-speaking facilitation, ability to translate technical/policy topics into accessible language, panelist curation across disciplines, light event logistics (sound, seating, recording).\n\n## Materials\n\n- Open-air stage/seating area\n- microphone and sound system\n- moderator briefing notes\n- optional recording/livestream setup for later publication\n\n## Guidelines\n\n- 1 moderator\n- 3–5 invited specialists per panel from different disciplines\n- open floor for questions and comments from anyone stopping by."
   },
   "audiences": [
    "grand public",
    "experts / techniciens",
    "collectivités"
   ],
   "topics": [
    "new-gatherings",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "canicule",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.youtube.com/watch?v=SZOUj68r0GQ",
     "title": "youtube.com/watch?v=SZOUj68r0GQ"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-39",
   "page": 39,
   "source_language": "en",
   "title": {
    "fr": "Ponton connecté et données ouvertes (Smart Data)",
    "en": "Smart Deck / Smart Data"
   },
   "summary": {
    "fr": "Un ponton connecté qui mesure en continu la qualité de l'eau et de l'air, le bruit et le trafic sur l'eau, et publie des données ouvertes avec des explications en langage clair pour rendre compréhensible la santé de la rivière.",
    "en": "A connected pontoon that continuously measures water quality, air quality, noise and water traffic, publishing open data with plain-language explanations to make the river's health understandable."
   },
   "description": {
    "fr": "## Présentation\n\nUn « Smart Deck » installé au Debarcaderul Operă mesure en continu la qualité de l'eau (température, oxygène dissous, pH, conductivité, TDS, ORP), la qualité de l'air (PM2,5, PM10, NOx, COV) et le bruit urbain, avec un module de trafic sur l'eau (comptage des personnes, des oiseaux et des bateaux via le 5G Lab d'Orange). Les données sont publiées sous forme de cartes interactives, de graphiques, d'indicateurs de suivi et de fichiers CSV téléchargeables, accompagnés d'explications en langage clair pour que les mesures scientifiques deviennent des récits accessibles sur la santé de la rivière. L'outil fait de la Dâmbovița un « baromètre vivant » de la ville et sert d'instrument de sensibilisation, d'éducation et de plaidoyer, en mettant des preuves claires et continuellement mises à jour sous les yeux des citoyens comme des autorités, pour soutenir de meilleures décisions en matière de résilience climatique et de qualité environnementale.\n\n## Public\n\nGrand public, étudiants et enseignants, chercheurs et universités partenaires (données validées par la Faculté de biologie de l'Université de Bucarest), et pouvoirs publics et décideurs ayant besoin d'une base de preuves pour les politiques et les investissements.\n\n## Déroulement\n\nUne installation permanente, toujours active (et non un événement ponctuel). Elle diffuse des données en continu, avec des vues au choix (des dernières 24 heures jusqu'à 1 an).\n\n- Durée : permanent\n\n## Compétences\n\nExpertise en sciences de l'environnement et en hydrobiologie pour interpréter et expliquer les données, ingénierie de capteurs et maintenance IoT, développement web et de tableaux de bord de données, et médiation scientifique pour traduire des paramètres techniques en explications accessibles au public.\n\n## Matériel\n\n- matériel du ponton flottant\n- capteurs de qualité de l'eau\n- capteurs de qualité de l'air et de bruit\n- connexion internet pour la transmission des données\n- un tableau de bord ou site web public\n\n## Consignes\n\n- des partenaires techniques pour installer et maintenir le matériel de capteurs et la plateforme de données\n- une petite équipe gère le tableau de bord public et les contenus explicatifs.\n- Suivi continu et permanent",
    "en": "## Presentation\n\nA \"Smart Deck\" installed at Debarcaderul Operă continuously measures water quality (temperature, dissolved oxygen, pH, conductivity, TDS, ORP), air quality (PM2.5, PM10, NOx, VOCs) and urban noise, with a water-traffic module (counting people, birds and boats via Orange's 5G Lab). Data is published through interactive maps, graphs, monitoring indicators and downloadable CSVs, paired with plain-language explanations so scientific readings become accessible stories about the river's health. The tool turns the Dâmbovița into a \"living barometer\" of the city, functioning as an awareness, education and advocacy instrument — putting clear, continuously updated evidence in front of both citizens and authorities to support better decisions on climate resilience and environmental quality.\n\n## Audience\n\nGeneral public, students and educators, researchers and partner universities (data validated by the University of Bucharest's Biology Faculty), and public authorities/decision-makers who need an evidence base for policy and investment.\n\n## How it runs\n\nA permanent, always-on installation (not a single event). Streams data continuously, with selectable views (last 24 hours up to 1 year)\n\n## Skills\n\nEnvironmental science / hydrobiology expertise to interpret and explain the data, sensor engineering and IoT maintenance, web/data-dashboard development, and science communication to translate technical parameters into accessible public explanations.\n\n## Materials\n\n- floating pontoon hardware\n- water-quality sensors\n- air-quality and noise sensors\n- internet connectivity for data transmission\n- a public dashboard / website\n\n## Guidelines\n\n- technical partners to install and maintain the sensor hardware and data platform\n- a small team manages the public dashboard and explainer content.\n- Continuous/ongoing monitoring"
   },
   "audiences": [
    "grand public",
    "étudiants",
    "experts / techniciens",
    "collectivités"
   ],
   "topics": [
    "open-data-technology",
    "metrics",
    "water-soils"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/smartdata/",
     "title": "dambovitaapadulce.ro/smartdata"
    },
    {
     "url": "https://www.youtube.com/watch?v=J8mg9pRwB6s&t=3s",
     "title": "youtube.com/watch?v=J8mg9pRwB6s&t=3s"
    },
    {
     "url": "https://aerlive.ro/ica/opera/",
     "title": "aerlive.ro/ica/opera"
    },
    {
     "url": "https://www.youtube.com/watch?v=VITVOl9trPY",
     "title": "youtube.com/watch?v=VITVOl9trPY"
    }
   ],
   "publisher": "patzaichin",
   "uses": [
    "dad",
    "unibuc",
    "orange"
   ]
  },
  {
   "id": "agora-40",
   "page": 40,
   "source_language": "en",
   "title": {
    "fr": "Médiation scientifique au bord de la rivière",
    "en": "Science Communication"
   },
   "summary": {
    "fr": "Des chercheurs et des scientifiques de terrain partagent sur la berge, par des démonstrations concrètes, ce qu'ils étudient de l'écosystème de la Dâmbovița, pour rendre sa vie cachée visible et digne d'être protégée.",
    "en": "Researchers and field scientists share on the riverbank, through hands-on demonstrations, what they study about the Dâmbovița's ecosystem, making its hidden life visible and worth protecting."
   },
   "description": {
    "fr": "## Présentation\n\nAmène des chercheurs universitaires et des scientifiques de terrain indépendants directement sur la berge pour partager, sous des formats accessibles et concrets, ce qu'ils étudient de l'écosystème de la Dâmbovița : biodiversité, qualité de l'eau, faune urbaine. Au lieu de cours magistraux dans un cadre académique fermé, les sessions utilisent des outils de démonstration en direct (microscopes, jumelles, matériel de plongée, spécimens vivants) dans des créneaux courts et répétés, pour que les passants puissent venir librement. Les formats comprennent des présentations guidées de la biodiversité aquatique par des chercheurs et plongeurs de terrain, des stations « la vie sous le microscope et à la jumelle » tenues par des équipes de biologie et de zoologie de l'université, des visites ornithologiques guidées et des ateliers de science participative où le public aide lui-même à collecter des observations. L'objectif est de rendre visible la vie écologique cachée de la rivière et de montrer qu'elle mérite d'être protégée, en transformant la recherche scientifique en une expérience directe et convaincante qui renforce le soutien du public à la transition écologique. Elle complète Smart Data, qui prolonge le même effort de médiation scientifique sous une forme numérique permanente.\n\n## Public\n\nGrand public et visiteurs du festival de tous âges, en particulier familles et enfants, ainsi qu'étudiants et futurs chercheurs potentiels attirés par ce domaine.\n\n## Déroulement\n\nRécurrent lors des éditions du festival Dâmbovița Delivery, sous forme de courtes sessions répétées tout au long de la journée : par exemple, présentations de la biodiversité aquatique 3 fois par jour (13 h à 13 h 30, 15 h 30 à 16 h 30, 18 h 30 à 19 h 30), stations « la vie invisible de la Dâmbovița » en continu de 10 h à 19 h, visites ornithologiques à heures fixes, ateliers de science participative de 11 h à 15 h.\n\n- Durée : sessions de 15–30 min sur la journée\n\n## Compétences\n\nExpertise de recherche dans la matière (biologie, écologie, plongée et travail de terrain), compétences de médiation scientifique pour traduire la recherche à destination du grand public et des familles, animation concrète auprès d'enfants et de non-spécialistes.\n\n## Matériel\n\n- Équipement de terrain et de laboratoire\n- panneaux ou signalétique explicatifs\n- stand au festival\n\n## Consignes\n\n- Animé par des chercheurs de terrain, des plongeurs et des équipes universitaires (départements de biologie et de zoologie), qui apportent leur propre équipement et expertise\n- la plupart des sessions sont en accès libre sans réservation, certaines ayant toutefois une capacité limitée\n- Sessions courtes et répétées de 15 à 30 minutes tout au long de la journée du festival",
    "en": "## Presentation\n\nBrings university researchers and independent field scientists directly to the riverbank to share, in accessible, hands-on formats, what they study about the Dâmbovița's ecosystem — biodiversity, water quality, urban wildlife. Instead of lectures in a closed academic setting, sessions use live demonstration tools (microscopes, binoculars, diving equipment, live specimens) in short, repeated time slots so passersby can drop in freely. Formats include guided aquatic-biodiversity presentations by field researchers/divers, \"life under the microscope and through binoculars\" stations run by university biology and zoology teams, guided ornithological tours, and participatory-science workshops where the public itself helps collect observations. The goal is to make the river's hidden ecological life visible and worth protecting — turning scientific research into a persuasive, first-hand experience that builds public support for ecological transition. It complements Smart Data, which carries the same science-communication effort into a permanent, digital form.\n\n## Audience\n\nGeneral public and festival visitors of all ages, especially families and children, plus students and potential future researchers drawn toward the field.\n\n## How it runs\n\nRecurring within Dâmbovița Delivery festival editions, as short repeated sessions throughout the day — e.g. aquatic-biodiversity presentations 3× daily (13:00–13:30, 15:30–16:30, 18:30–19:30), \"the unseen life of the Dâmbovița\" stations running continuously 10:00–19:00, ornithological tours at fixed hourly slots, participatory-science workshops 11:00–15:00.\n\n## Skills\n\nSubject-matter research expertise (biology, ecology, diving/fieldwork), science-communication skills to translate research for lay and family audiences, hands-on facilitation for children and non-specialists.\n\n## Materials\n\n- Field/lab equipment\n- explainer signage/panels\n- stand at the festival\n\n## Guidelines\n\n- Led by field researchers, divers and university faculty teams (Biology/Zoology departments), who bring their own equipment and expertise\n- most sessions are walk-up/open access, though capacity-limited ones\n- Short, repeated 15–30 minute sessions throughout the festival day"
   },
   "audiences": [
    "grand public",
    "enfants",
    "étudiants"
   ],
   "topics": [
    "transformative-education",
    "water-soils",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery-opera-romana",
     "title": "dambovitaapadulce.ro/dambovita-delivery-opera-romana"
    },
    {
     "url": "https://www.youtube.com/watch?v=VITVOl9trPY",
     "title": "youtube.com/watch?v=VITVOl9trPY"
    }
   ],
   "publisher": "unibuc",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-41",
   "page": 41,
   "source_language": "en",
   "title": {
    "fr": "Yoga sauvage pour activer un espace naturel",
    "en": "Guerilla Yoga for Activating a Natural Space"
   },
   "summary": {
    "fr": "Des séances gratuites de yoga en plein air sur une berge réhabilitée, qui animent un espace naturel sous-utilisé et stigmatisé et montrent qu'il est sûr, accueillant et agréable à fréquenter.",
    "en": "Free outdoor yoga sessions on a reclaimed riverbank that activate an underused, stigmatised natural space, showing it is safe, welcoming and worth spending time in."
   },
   "description": {
    "fr": "## Présentation\n\nSortir le yoga du studio pour le pratiquer directement sur la berge réhabilitée : une activité simple, gratuite et à infrastructure minimale qui « active » un espace naturel autrement sous-utilisé et stigmatisé, avec pour seuls moyens des corps, des tapis et une attention calme. Sans nécessiter de construction ni d'investissement, elle montre de la façon la plus directe possible que le ponton est désormais sûr, accueillant et agréable à fréquenter, et invite les gens à s'arrêter, à respirer et à se reconnecter physiquement à la rivière. Chaque séance devient une petite preuve visible qu'un espace urbain « oublié » peut favoriser le bien-être et les loisirs calmes, et renforce l'idée plus large que les berges appartiennent aux gens, et non à la circulation.\n\n## Public\n\nGrand public : habitants et passants de tous niveaux, aucune expérience du yoga requise ; attire en général des lève-tôt, des familles et des habitués du quartier.\n\n## Déroulement\n\nSéances gratuites récurrentes, tenues sur les pontons flottants et le platelage en bois de l'embarcadère Timpuri Noi, à la fois pendant les week-ends du festival et, façon « sauvage », sous forme d'activations autonomes plus discrètes en dehors des dates du festival.\n\n- Durée : ≈ 1 h\n- Taille du groupe : 1 professeur, public libre\n\n## Compétences\n\nUn instructeur certifié ou expérimenté, capable de mener des séances en plein air pour des participants de niveaux variés\n\n## Matériel\n\n- Tapis de yoga\n- L'espace naturel existant\n\n## Consignes\n\n- Instructeur de yoga partenaire\n- participation libre, sans inscription.\n- Séances courtes d'environ 1 heure, en général tôt le matin\n- renouvelables chaque semaine ou chaque mois",
    "en": "## Presentation\n\nTakes yoga out of the studio and directly onto the reclaimed riverbank — a simple, no-cost, minimal-infrastructure activity that \"activates\" an otherwise underused and stigmatised natural space using only bodies, mats and calm attention. Rather than requiring construction or investment, it shows in the most direct way possible that the pier is now safe, welcoming and worth spending time in — inviting people to stop, breathe, and reconnect physically with the river. Each session becomes small, visible proof that a \"forgotten\" urban space can support wellbeing &quiet recreation, reinforcing the broader idea that riverside spaces belong to people, not traffic.\n\n## Audience\n\nGeneral public — local residents and passersby of all levels, no yoga experience needed; typically draws early risers, families, and neighborhood regulars.\n\n## How it runs\n\nRecurring free sessions, held on the floating pontoons/wood decking of Timpuri Noi Pier— both as part of festival weekends and, in guerrilla fashion, as lower-key standalone activations outside festival dates.\n\n- Duration: ≈ 1 h\n\n## Skills\n\nA certified or experienced instructor able to lead outdoor sessions for mixed-level participants\n\n## Materials\n\n- Yoga mats\n- The existing natural space\n\n## Guidelines\n\n- Partner yoga instructor\n- open participation, no registration required.\n- Short ~1-hour sessions, typically early morning\n- repeatable weekly/monthly"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "house-of-movement",
    "healthcare"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.facebook.com/nodmakerspace/posts/pfbid0V2eGYh6BSEqhcBptW12pdfzUvudG8SKDNsxdZcuBUusFDjjDgXAZVVcKXNC6b6iBl",
     "title": "facebook.com/nodmakerspace/posts/pfbid0V2eGYh6BSEqhcBptW12pdfzUvudG8SKDNsxdZcuBUusFDjjDgXAZVVcKXNC6b6iBl"
    }
   ],
   "publisher": "nod",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-42",
   "page": 42,
   "source_language": "en",
   "title": {
    "fr": "Balades en barque sur la Dâmbovița",
    "en": "Boat Rides on the Dâmbovița"
   },
   "summary": {
    "fr": "De courtes balades guidées en barque qui font découvrir la Dâmbovița depuis l'eau, pour créer attachement et responsabilité ; la barque est à la fois un moyen d'accès et un outil de sensibilisation.",
    "en": "Short guided boat rides that let participants experience the Dâmbovița from the water, building attachment and responsibility; the boat is both a way in and an awareness tool."
   },
   "description": {
    "fr": "## Présentation\n\nDe courtes balades guidées sur la Dâmbovița qui permettent aux participants de vivre la rivière depuis l'eau elle-même, et pas seulement depuis le quai. L'objectif est de faire passer le rapport du public à la Dâmbovița de distant et abstrait à direct et physique : voir de près l'eau, les berges, la faune et la pollution crée un sentiment d'attachement et de responsabilité bien plus fort que n'importe quelle explication donnée depuis la terre ferme. Les balades sont généralement associées à d'autres actions de Dâmbovița Apă Dulce (nettoyages, barrière flottante, enquêtes de perception de la rivière), de sorte que le bateau devient à la fois un moyen d'accès et un outil de sensibilisation.\n\n## Public\n\nGrand public de tous âges, visiteurs de festivals et d'événements, organisations partenaires et pouvoirs publics locaux invités à constater par eux-mêmes l'état de la rivière.\n\n## Déroulement\n\nBalades courtes et répétées (quelques minutes chacune), organisées en continu pendant une journée d'événement, en général dans le cadre d'un événement plus large de Dâmbovița Apă Dulce ou de Dâmbovița Delivery.\n\n- Durée : quelques minutes par balade, en continu\n- Taille du groupe : par barque\n\n## Compétences\n\nPilotage de petites embarcations et navigation fluviale, gestion de la sécurité des passagers, animation légère pour guider la conversation sur l'eau.\n\n## Matériel\n\nPetite(s) embarcation(s) non motorisée(s) (type canoë ou barque), gilets de sauvetage et équipement de sécurité de base, point de rendez-vous sur la berge\n\n## Consignes\n\n- Animé par des Gardiens de la rivière formés\n- Se déroule en courtes sessions enchaînées tout au long de l'événement, si la météo et le niveau de l'eau le permettent.",
    "en": "## Presentation\n\nShort guided rides on the Dâmbovița that let participants experience the river from the water itself, not just from the embankment. The goal is to shift the public's relationship with the Dâmbovița from distant and abstract to direct and physical — seeing the water, the banks, the wildlife and the pollution up close builds a much stronger sense of attachment and responsibility than any explanation from land ever could. The rides are usually paired with other Dâmbovița Apă Dulce actions (clean-ups, the floating barrier, river-perception surveys), so the boat becomes both a mode of access and an awareness-raising tool in itself.\n\n## Audience\n\nGeneral public of all ages, festival and event visitors, partner organizations and local authorities invited to see the river's condition firsthand.\n\n## How it runs\n\nShort, repeated rides (a few minutes each) run continuously across an event day, typically as part of a larger Dâmbovița Apă Dulce / Dâmbovița Delivery event.\n\n## Skills\n\nSmall-boat handling & river navigation, safety management for passengers, light facilitation to guide the on-water conversation.\n\n## Materials\n\nSmall non-motorized boat(s) (canoe/rowboat type), life jackets and basic safety equipment, meeting point on the riverbank\n\n## Guidelines\n\n- Facilitated by trained River Custodians\n- Runs in short back-to-back sessions throughout the event, weather and water-level permitting."
   },
   "audiences": [
    "grand public",
    "collectivités"
   ],
   "topics": [
    "water-soils",
    "house-of-movement"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/plimbari-dambovita-2025/",
     "title": "dambovitaapadulce.ro/plimbari-dambovita-2025"
    }
   ],
   "publisher": "patzaichin",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-43",
   "page": 43,
   "source_language": "en",
   "title": {
    "fr": "Catalogue des objets improbables pour une rivière saine",
    "en": "Catalog of Improbable Objects for a Healthy River"
   },
   "summary": {
    "fr": "Un atelier où de petites équipes imaginent et prototypent des objets dont la Dâmbovița pourrait avoir besoin, exposés dans un catalogue-musée éphémère qui utilise l'humour et le design spéculatif pour rendre concrets les problèmes de la rivière.",
    "en": "A workshop where small teams imagine and prototype objects the Dâmbovița might need, shown as a temporary catalog-museum that uses humour and speculative design to make river problems tangible."
   },
   "description": {
    "fr": "## Présentation\n\nDe petites équipes imaginent et prototypent des objets qui n'existent pas encore mais dont la Dâmbovița et sa communauté pourraient avoir besoin. À partir de consignes légèrement absurdes, ancrées dans des problèmes réels (pollution, inondations, sécheresse, perte du lien avec l'eau), chaque groupe construit un objet avec des matériaux simples, accompagné d'une « fiche produit ». Les résultats sont exposés comme un catalogue-musée éphémère des besoins de la rivière, utilisant l'humour et le design spéculatif pour rendre des problèmes abstraits tangibles et mémorables.\n\n## Public\n\nVisiteurs du festival de tous âges prêts à tenter un court exercice créatif ou de design ; aucune expérience préalable en design requise.\n\n## Déroulement\n\nAtelier d'une journée de festival ; les équipes travaillent en sessions courtes et autonomes qui aboutissent à une exposition éphémère.\n\n- Durée : sessions courtes, 1 jour\n- Taille du groupe : petites équipes\n\n## Compétences\n\nAnimation d'exercices de design spéculatif et de design-fiction ; accompagnement léger en bricolage et prototypage.\n\n## Matériel\n\nMatériaux de prototypage simples (carton, papier, fournitures de loisirs créatifs), cartes de consignes, modèles de fiches produit, espace d'exposition pour le catalogue.\n\n## Consignes\n\n- Petites équipes, animées par un responsable\n- chaque équipe réalise un objet et sa fiche produit.\n- Session courte par équipe, les résultats étant ajoutés en continu au catalogue-exposition tout au long de la journée.",
    "en": "## Presentation\n\nSmall teams imagine and prototype objects that don't exist yet but that the Dâmbovița and its community might need. Starting from slightly absurd briefs anchored in real problems (pollution, floods, drought, loss of connection to water), each group builds an object from simple materials plus a \"product sheet.\" The results are displayed as a temporary museum-catalog of the river's needs — using humor and speculative design to make abstract problems tangible and memorable.\n\n## Audience\n\nFestival visitors of all ages willing to try a short creative/design exercise; no prior design experience needed.\n\n## How it runs\n\nSingle festival-day workshop; teams work in short, self-contained sessions culminating in a temporary exhibition.\n\n## Skills\n\nFacilitation of speculative /design-fiction exercises; light craft/prototyping guidance.\n\n## Materials\n\nSimple prototyping materials (cardboard, paper, craft supplies), briefs/prompt cards, product-sheet templates, display space for the catalog.\n\n## Guidelines\n\n- Small teams, facilitated by leader\n- each team completes one object + product sheet.\n- Short session per team, results added continuously to the catalog-exhibition throughout the day."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "house-of-form",
    "narratives-storytelling",
    "arts-culture"
   ],
   "facets": [
    {
     "code": "inondation",
     "kind": "hazard"
    },
    {
     "code": "secheresse",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "reper21",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-44",
   "page": 44,
   "source_language": "en",
   "title": {
    "fr": "panO.binocular – Dâmbovița réimaginée",
    "en": "panO.binocular – Dâmbovița re.IMAGINAR 1.0"
   },
   "summary": {
    "fr": "Deux installations, des jumelles de réalité virtuelle et un portail web de réalité augmentée gratuit, permettent au public de voir la rivière réimaginée en corridor vert et bleu.",
    "en": "Two installations, a VR binocular and a free augmented-reality web portal, let the public see the river reimagined as a green-blue corridor."
   },
   "description": {
    "fr": "## Présentation\n\nDeux installations complémentaires permettent au public de voir un avenir possible pour la rivière. panO.binocular est une paire de jumelles de réalité virtuelle à travers laquelle les visiteurs découvrent le tronçon Grozăvești–Regie réimaginé en corridor vert et bleu. Portal reimaginAR est un portail de réalité augmentée en 3D, gratuit et accessible par QR code (webAR, sans installation d'application). Ensemble, elles rendent une vision urbaine abstraite immédiatement saisissable visuellement, en transformant le « et si » en quelque chose à travers lequel on peut regarder et voir.\n\n## Public\n\nGrand public de tous âges ; particulièrement efficace pour les visiteurs qui réagissent mieux à une expérience visuelle et immersive qu'à des textes ou des plans.\n\n## Déroulement\n\nInstallation fixe, active pendant toute la ou les journées du festival ; chaque interaction avec un visiteur ne dure que quelques minutes.\n\n- Durée : quelques minutes / visiteur, en continu\n\n## Compétences\n\nDéveloppement de contenus de réalité augmentée et virtuelle (AR/VR) et assistance technique sur place ; expertise en visualisation spatiale et de design urbain.\n\n## Matériel\n\nMatériel de jumelles VR, contenus AR/VR préconçus (scénario panO), signalétique QR, portail webAR compatible avec les téléphones, alimentation électrique et connexion sur place.\n\n## Consignes\n\n- Tenu par Augmented Space Agency et Space Continuum\n- les visiteurs font brièvement la queue pour les jumelles VR ou scannent seuls le QR code pour accéder au portail AR.\n- Quelques minutes par visiteur\n- l'installation fonctionne en continu pendant tout l'événement.",
    "en": "## Presentation\n\nTwo complementary installations let the public see a possible future for the river. panO.binocular is a VR binocular through which visitors view the Grozăvești–Regie segment reimagined as a green-blue corridor. Portal reimaginAR is a free, QR-accessible 3D augmented-reality portal (webAR, no app install). Together they make an abstract urban vision immediately, visually graspable — turning \"what if\" into something you can look through and see.\n\n## Audience\n\nGeneral public, all ages; especially effective for visitors who respond better to visual/immersive experience than to text or plans.\n\n## How it runs\n\nStanding installation, active for the full festival day(s); each visitor interaction takes only a couple of minutes.\n\n## Skills\n\nAR/VR content development and on-site technical support; spatial/urban-design visualization expertise.\n\n## Materials\n\nVR binocular hardware, pre-built AR/VR content (panO scenario), QR signage, phone-compatible webAR portal, power/connectivity on site.\n\n## Guidelines\n\n- Staffed by Augmented Space Agency & Space Continuum\n- visitors queue briefly for the VR binocular or scan the QR code independently for the AR portal.\n- A few minutes per visitor\n- installation runs continuously throughout the event."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "open-data-technology",
    "house-of-light",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "asa",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-45",
   "page": 45,
   "source_language": "en",
   "title": {
    "fr": "Conférence : apaiser la circulation",
    "en": "Conference: Taking the Nerves (Devils) Out of Traffic"
   },
   "summary": {
    "fr": "Une conférence qui met les décideurs face aux piétons, cyclistes et automobilistes autour d'une carte des risques routiers, pour plaider en faveur d'une mise à jour du code de la route et d'infrastructures cyclables.",
    "en": "A conference bringing decision-makers face to face with pedestrians, cyclists and drivers around a traffic risk map, to advocate for road-code updates and cycling infrastructure."
   },
   "description": {
    "fr": "## Présentation\n\nMet les décideurs (PMB, ADITPBI, ministère des Transports, Metrorex, police) face aux piétons, aux cyclistes et aux automobilistes. L'élément central est une « carte des risques routiers », construite à partir d'une table ronde consultative avec des coursiers à vélo et d'un questionnaire public plus large. L'objectif est un plaidoyer concret : mise à jour du code de la route, mise en œuvre du Réseau minimal de voies prioritaires pour vélos (MPVB) et poursuite du programme d'accès vélo-métro.\n\n## Public\n\nResponsables et institutions publiques aux côtés de piétons, de cyclistes et d'automobilistes : un format de dialogue direct entre citoyens et décideurs.\n\n## Déroulement\n\nUne table ronde ou un panel public programmé, précédé d'une collecte de données (table ronde de coursiers et questionnaire).\n\n- Durée : une séance publique, précédée d'une collecte de données\n\n## Compétences\n\nConception de campagne de plaidoyer, collecte et cartographie de données, modération de panel public, gestion des relations avec les institutions publiques.\n\n## Matériel\n\nLa carte des risques (établie à partir de la table ronde et du questionnaire), installation de présentation, sièges pour les intervenants et le public, canal de diffusion du questionnaire.\n\n## Consignes\n\n- 1 point de contact (Asociația HaicuBicla)\n- les responsables invités siègent aux côtés de représentants des usagers de la route.\n- Phase de collecte de données avant l'événement, puis une seule session publique modérée.",
    "en": "## Presentation\n\nBrings decision-makers (PMB, ADITPBI, Ministry of Transport, Metrorex, Police) face to face with pedestrians, cyclists and drivers. The centerpiece is a \"traffic risk map,\" built from an advisory round table with bicycle couriers plus a broader public questionnaire. The goal is concrete advocacy: updating the road code, implementing the Minimum Network of Bicycle Priority Lanes (MPVB), and continuing the bike-to-metro access program.\n\n## Audience\n\nPublic officials/institutions alongside pedestrians, cyclists and drivers — a direct-dialogue format between citizens and decision-makers.\n\n## How it runs\n\nA scheduled public panel/round-table session, preceded by data collection (courier round table + questionnaire).\n\n## Skills\n\nAdvocacy campaign design, data collection and mapping, public panel moderation, relationship management with public institutions.\n\n## Materials\n\nThe risk map (compiled from round table + questionnaire), presentation setup, seating for panelists and public, questionnaire distribution channel.\n\n## Guidelines\n\n- 1 point of contact (Asociația HaicuBicla)\n- invited officials sit alongside road-user representatives.\n- Data collection phase before the event, then a single moderated public session."
   },
   "audiences": [
    "collectivités",
    "grand public"
   ],
   "topics": [
    "territorial-innovation",
    "governance"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "haicubicla",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-46",
   "page": 46,
   "source_language": "en",
   "title": {
    "fr": "Reprendre la rivière – espaces latents",
    "en": "Reclaiming the River – Latent Spaces"
   },
   "summary": {
    "fr": "Un atelier qui donne aux jeunes et au public des outils pour repérer et proposer des usages de « tiers espace » pour des terrains urbains sous-utilisés, avec panneaux d'information, collage participatif et recueil de témoignages.",
    "en": "A workshop giving young people and the public tools to recognise and propose \"third-space\" uses for underused urban land, through information panels, a participatory collage and testimonials."
   },
   "description": {
    "fr": "## Présentation\n\nConçu en cocréation dans le cadre de l'UrbanUp Fellowship 2.0 et adapté pour le festival, cet atelier donne aux jeunes et au grand public des outils pour reconnaître et proposer des usages de « tiers espace » pour des terrains urbains sous-utilisés. Trois étapes : des panneaux d'information, un collage participatif sur un support visuel de la zone de Regie et un recueil de témoignages. Une phase en ligne avant l'événement rassemble des photos et des messages sur des espaces de quartier « oubliés », qui alimentent la matière du collage.",
    "en": "## Presentation\n\nCo-created within the UrbanUp Fellowship 2.0 and adapted for the festival, this workshop gives young people and the general public tools to recognize and propose \"third-space\" uses for underused urban land. Three stages: information panels, a participatory collage on a visual support of the Regie area, and testimonial collection. A pre-event online phase gathers photos and messages about \"forgotten\" neighborhood spaces, feeding the collage material."
   },
   "audiences": [
    "grand public",
    "jeunes"
   ],
   "topics": [
    "third-spaces",
    "territorial-innovation",
    "house-of-form"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "deaarhitectura",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-47",
   "page": 47,
   "source_language": "en",
   "title": {
    "fr": "La rivière t'aide plus que tu ne crois (multi-activités)",
    "en": "The River Helps You More Than You Think – Multi-activity"
   },
   "summary": {
    "fr": "Neuf activités menées par une faculté de biologie pour créer chez les étudiants un sentiment d'appartenance à la rivière : coin photo, mur de messages, aquariums, expérience sur l'oxygène dissous et ateliers pour enfants.",
    "en": "Nine activities run by a university biology faculty to build students' sense of belonging to the river: photo corner, message wall, aquariums, a dissolved-oxygen experiment and children's workshops."
   },
   "description": {
    "fr": "## Présentation\n\nNeuf activités réparties en trois thèmes, menées par la Faculté de biologie de l'Université de Bucarest (département d'écologie systémique et de durabilité), destinées principalement à la communauté étudiante de Regie, pour créer un sentiment d'appartenance à la rivière. « Les étudiants changent le courant ! » propose un coin photo thématique et un mur de messages « Pensées au bord de la rivière ». « La recherche en mode test » présente des aquariums avec de vraies plantes et des macroinvertébrés de la Dâmbovița, une expérience participative sur l'oxygène dissous et le suivi des paramètres de l'eau au ponton. « L'atelier des petits écologistes » ajoute des activités pour enfants : identifier la faune d'après les traces ou le plumage, coloriages de chaînes alimentaires et origami.\n\n## Public\n\nPrincipalement la communauté étudiante de Regie, ainsi que des familles et des enfants\n\n## Déroulement\n\nDispositif fixe à plusieurs stations, actif pendant la journée du festival ; les activités sont en accès libre.\n\n- Durée : stand en accès libre, 1 jour\n- Taille du groupe : 4 enseignants + 15 étudiants\n\n## Compétences\n\nExpertise en écologie aquatique et en biologie, médiation scientifique pour un public familial, animation d'activités de laboratoire et pour enfants.\n\n## Matériel\n\nInstallation du coin photo, mur ou panneau de messages, aquariums avec spécimens vivants, matériel de test de l'eau, coloriages, matériel d'origami, guides d'identification.\n\n## Consignes\n\n- 4 enseignants-chercheurs et 15 étudiants tiennent les stations\n- les visiteurs circulent librement entre les trois pôles thématiques.\n- Format en accès libre, actif pendant tout l'événement.",
    "en": "## Presentation\n\nNine activities across three themes, run by UB's Faculty of Biology (Department of Systemic Ecology and Sustainability), aimed mainly at the Regie student community, to build a sense of belonging to the river. \"Students Change the Flow!\" offers a themed photo corner and a \"Thoughts by the Riverbank\" message wall. \"Research in Testing Mode\" brings aquariums with real Dâmbovița plants and macroinvertebrates, a participatory dissolved-oxygen experiment, and water-parameter monitoring at the dock. \"The Little Ecologists' Workshop\" adds kids' activities: identifying fauna by tracks/plumage, food-chain coloring sheets, and origami.\n\n## Audience\n\nPrimarily the Regie student community, plus families and children\n\n## How it runs\n\nStanding multi-station setup, active for the festival day; individual activities are drop-in.\n\n## Skills\n\nAquatic ecology & biology expertise, science communication for family audiences, hands-on lab &children’s activity facilitation.\n\n## Materials\n\nPhoto-corner setup, message wall/board, aquariums with live specimens, water-testing equipment, coloring sheets, origami materials, identification guides.\n\n## Guidelines\n\n- 4 faculty members + 15 students run the stations\n- visitors move freely between the three themed clusters.\n- Drop-in format, active throughout the event."
   },
   "audiences": [
    "étudiants",
    "enfants"
   ],
   "topics": [
    "transformative-education",
    "water-soils",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "unibuc",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-48",
   "page": 48,
   "source_language": "en",
   "title": {
    "fr": "Plus que de l'eau, atelier créatif",
    "en": "More Than Water – Craft Workshop"
   },
   "summary": {
    "fr": "Deux activités sur le cycle de l'eau : un jeu de rôle pour 10 à 12 enfants et leurs parents qui incarnent les éléments du cycle, et un atelier créatif de fabrication d'identificateurs de nuages en carton recyclé.",
    "en": "Two activities on the water cycle: a role-play for 10–12 children and their parents acting out the cycle's elements, and a craft workshop building cloud identifiers from recycled cardboard."
   },
   "description": {
    "fr": "## Présentation\n\nDeux activités centrées sur le cycle de l'eau et sur les relations entre acteurs humains et non humains en son sein. D'abord, un exercice interactif de jeu de rôle de 20 à 30 minutes pour 10 à 12 enfants et leurs parents, à qui l'on attribue des rôles d'éléments du cycle de l'eau et qui jouent deux scénarios guidés par un narrateur. Ensuite, un atelier créatif où les participants fabriquent des identificateurs de types de nuages à partir de carton recyclé.\n\n## Public\n\nEnfants (10 à 12 par session) et leurs parents ; orienté vers les familles.\n\n## Déroulement\n\n20 à 30 minutes par session de jeu de rôle ; l'atelier créatif fonctionne en accès libre en parallèle.\n\n- Durée : 20–30 min (jeu de rôle) + atelier en accès libre\n- Taille du groupe : 10–12 enfants + parents\n\n## Compétences\n\nAnimation de théâtre et de jeu de rôle pour enfants, conception de contenus d'éducation à l'environnement, animation d'atelier créatif.\n\n## Matériel\n\nAccessoires de rôle et de costume pour les personnages du cycle de l'eau, script ou scénarios du narrateur, carton recyclé et outils de bricolage pour l'activité des identificateurs de nuages.\n\n## Consignes\n\n- 1 animateur-narrateur mène le jeu de rôle et guide l'activité créative.\n- 20 à 30 min par groupe de jeu de rôle\n- poste créatif ouvert en continu.\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Earthlings Collective.",
    "en": "## Presentation\n\nTwo activities centered on the water cycle and the relationships between human and non-human actors within it. First, a 20–30 minute interactive role-play exercise for 10–12 children and their parents, who are assigned roles as elements of the water cycle and act out two narrator-guided scenarios. Second, a craft workshop where participants build cloud-type identifiers from recycled cardboard.\n\n## Audience\n\nChildren (10–12 per session) and their parents; family-oriented.\n\n## How it runs\n\n20–30 minutes per role-play session; craft workshop runs as a drop-in activity alongside.\n\n## Skills\n\nDrama/role-play facilitation for children, environmental-education content design, craft-workshop facilitation.\n\n## Materials\n\nRole/costume props for the water-cycle characters, narrator script/scenarios, recycled cardboard and craft tools for the cloud-identifier activity.\n\n## Guidelines\n\n- 1 facilitator/narrator leads the role-play and guides the craft activity.\n- 20–30 min per role-play group\n- craft station open continuously.\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Earthlings Collective."
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "transformative-education",
    "house-of-story"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-49",
   "page": 49,
   "source_language": "en",
   "title": {
    "fr": "Spectacle d'improvisation",
    "en": "Improv Theatre Show"
   },
   "summary": {
    "fr": "Un spectacle d'improvisation de sketchs comiques créés sur le moment à partir des suggestions du public sur les souvenirs et les lieux liés à la Dâmbovița et à l'espace urbain voisin.",
    "en": "An improv show of comedy sketches created on the spot from audience suggestions about memories and places tied to the Dâmbovița and the surrounding urban space."
   },
   "description": {
    "fr": "## Présentation\n\nUn spectacle d'improvisation avec des sketchs comiques créés sur le moment à partir des suggestions du public. La discussion avec le public est modérée pour rester centrée sur le thème de l'événement (souvenirs liés à la Dâmbovița, espace urbain environnant, personnes ou événements associés à la rivière), et les sketchs sont mis en scène directement à partir des idées qui émergent de cette conversation.",
    "en": "## Presentation\n\nAn improv show with comedy sketches created on the spot from audience suggestions. Discussion with the audience is moderated to stay centered on the event's theme — memories tied to the Dâmbovița, the surrounding urban space, and people or events associated with the river — and sketches are staged directly from the ideas that emerge from that conversation."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "arts-culture",
    "house-of-story"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "improchilli",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-50",
   "page": 50,
   "source_language": "en",
   "title": {
    "fr": "L'histoire de la baleine",
    "en": "The Whale's Story"
   },
   "summary": {
    "fr": "Un stand de livres pour enfants avec un atelier autour d'un livre illustré sur l'amitié entre un enfant et une baleine, qui sert d'entrée pour sensibiliser les jeunes enfants à l'eau et à la pollution des océans.",
    "en": "A children's book stand with a workshop built around an illustrated book on the friendship between a child and a whale, using it to introduce young children to water and ocean pollution."
   },
   "description": {
    "fr": "## Présentation\n\nUn stand de livres pour enfants associé à un atelier construit autour de « L'histoire de la baleine », un livre magnifiquement illustré sur l'amitié entre un enfant et une baleine. Le thème central de l'atelier est l'eau et la pollution des océans, l'histoire servant de porte d'entrée pour que les plus jeunes s'intéressent au sujet.\n\n## Public\n\nEnfants et familles.\n\n## Déroulement\n\nStand et atelier fixes en accès libre pendant la journée du festival.\n\n- Durée : stand en accès libre, 1 jour\n- Taille du groupe : 1 animateur\n\n## Compétences\n\nAnimation autour de la littérature jeunesse, cadrage de l'éducation à l'environnement pour un jeune public.\n\n## Matériel\n\nExemplaires du livre pour exposition et vente, matériel d'atelier lié aux thèmes du livre (fournitures de dessin et de bricolage).\n\n## Consignes\n\n- 1 membre de l'équipe tient le stand et l'atelier.\n- Accès libre, en continu pendant l'événement.\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : ZYX Kids.",
    "en": "## Presentation\n\nA children's book stand paired with a workshop built around \"The Whale's Story\" — a beautifully illustrated book about the friendship between a child and a whale. The workshop's central theme is water and ocean pollution, using the story as an entry point for younger children to engage with the topic.\n\n## Audience\n\nChildren and families.\n\n## How it runs\n\nStanding drop-in stand/workshop for the festival day.\n\n## Skills\n\nChildren's literature facilitation, environmental-education framing for young audiences.\n\n## Materials\n\nBook copies for display/sale, workshop materials tied to the book's themes (drawing/craft supplies).\n\n## Guidelines\n\n- 1 team member runs the stand and workshop.\n- Drop-in, continuous through the event.\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: ZYX Kids."
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "house-of-story",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-51",
   "page": 51,
   "source_language": "en",
   "title": {
    "fr": "Mystères de la Dâmbovița, escape game",
    "en": "Mysteries of the Dâmbovița – Escape Room Experience"
   },
   "summary": {
    "fr": "Un escape game interactif dans une petite tente modulaire aménagée en laboratoire d'explorateurs urbains, où des équipes résolvent des énigmes inspirées de l'histoire, de la géographie et de la rivière de la ville, sans téléphone ni application.",
    "en": "An interactive escape room in a small modular tent set up as an urban explorers' lab, where teams solve puzzles inspired by the city's history, geography and river, without phones or apps."
   },
   "description": {
    "fr": "## Présentation\n\nUne expérience interactive d'escape game dans une tente modulaire d'environ 3×3 m aménagée en laboratoire d'explorateurs urbains. Les participants résolvent des énigmes inspirées de l'histoire, de la géographie et de la relation de la ville avec sa rivière, à l'aide de mécanismes physiques, d'éléments magnétiques, de lumière UV, de cartes et d'objets interactifs, sans téléphone ni application. Dure 15 à 20 minutes pour des équipes de 2 à 5 personnes, avec une capacité estimée de 60 à 80 participants par jour.\n\n## Public\n\nGrand public, équipes de 2 à 5 personnes, tous âges capables de résoudre des énigmes physiques.\n\n## Déroulement\n\n15 à 20 minutes par équipe ; capacité d'environ 60 à 80 participants par jour.\n\n- Durée : 15–20 min\n- Taille du groupe : équipes de 2–5 (60–80 pers. / jour)\n\n## Compétences\n\nconception d'énigmes, fabrication d'accessoires physiques, gestion du déroulement des sessions (chronométrage, remises à zéro, gestion de la file d'attente).\n\n## Matériel\n\nTente modulaire (environ 3×3 m), mécanismes d'énigmes physiques, éléments magnétiques, éclairage UV, cartes imprimées et accessoires interactifs, minuteur.\n\n## Consignes\n\n- Une équipe de 2 personnes gère l'entrée, le chronométrage et la remise à zéro des énigmes entre les groupes.\n- Sessions de 15 à 20 min, enchaînées tout au long de la journée.",
    "en": "## Presentation\n\nAn interactive escape-room experience in a ~3×3 m modular tent set up as an urban explorers' lab. Participants solve puzzles inspired by the city's history, geography and relationship with its river, using physical mechanisms, magnetic elements, UV light, maps and interactive objects — no phones or apps. Runs 15–20 minutes for teams of 2–5, with an estimated capacity of 60–80 participants per day.\n\n## Audience\n\nGeneral public, teams of 2–5 people, all ages capable of solving physical puzzles.\n\n## How it runs\n\n15–20 minutes per team; ~60–80 participants/day capacity.\n\n- Duration: 15–20 min\n\n## Skills\n\npuzzle design, physical prop building, session-flow management (timing, resets, queue handling).\n\n## Materials\n\nModular tent (~3×3 m), physical puzzle mechanisms, magnetic elements, UV lighting, printed maps and interactive props, timer.\n\n## Guidelines\n\n- 2-member team manages entry, timing and puzzle resets between groups.\n- 15–20 min sessions, run back-to-back throughout the day."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "house-of-story",
    "arts-culture"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-52",
   "page": 52,
   "source_language": "en",
   "title": {
    "fr": "Dâmbovița Beta Lab",
    "en": "Dâmbovița Beta Lab"
   },
   "summary": {
    "fr": "Une installation ludique qui traite la ville comme un projet en test permanent : les visiteurs signalent les « bugs » de la berge sur un tableau et construisent leur propre « correctif » dans une maquette modulaire, compilés dans un journal des modifications public.",
    "en": "A playful installation treating the city as a project in permanent testing: visitors flag riverbank \"bugs\" on a board and build their own \"patch\" in a modular model, compiled into a public changelog."
   },
   "description": {
    "fr": "## Présentation\n\nTraite la ville comme un projet en mode test permanent, organisé en deux zones. La « Station de rapport de bugs » est un tableau inspiré des plateformes de suivi de bugs logiciels, où les visiteurs signalent les « bugs » de la berge : manque d'ombre, accès difficile à l'eau, trop peu de places assises, problèmes d'accessibilité ou de biodiversité. « Build the Patch » est une maquette modulaire où le public construit sa propre « mise à jour » de la rivière. Tout au long de la journée, l'équipe lance des défis sous forme de « notes de version » (« La température a augmenté de 5 °C », « Le budget a été divisé par deux »), et les contributions sont compilées à la fin dans un journal des modifications public.\n\n## Public\n\nGrand public prêt à s'engager de façon ludique avec les métaphores du civic tech et du logiciel pour résoudre des problèmes urbains.\n\n## Déroulement\n\nInstallation fixe pendant toute la journée du festival, avec des défis périodiques sous forme de « notes de version » tout au long de la journée ; les résultats sont compilés dans un journal des modifications en fin de journée.\n\n- Durée : journée en accès libre\n- Taille du groupe : 3 coordinateurs + ~20 bénévoles\n\n## Compétences\n\nAnimation de civic tech et de ludification, culture du design urbain, coordination d'une grande équipe de bénévoles, rédaction de synthèse pour le journal des modifications.\n\n## Matériel\n\nTableau de rapport de bugs, notes adhésives, maquette modulaire de « correctifs » de la berge, signalétique des notes de version, modèle de compilation du journal des modifications.\n\n## Consignes\n\n- 3 coordinateurs et environ 20 bénévoles tiennent les deux zones et lancent les défis de notes de version.\n- Accès libre tout au long de la journée\n- synthèse du journal des modifications à la fin.",
    "en": "## Presentation\n\nTreats the city as a project permanently in testing mode, organized in two zones. The \"Bug Report Station\" is a board inspired by software bug-tracking platforms, where visitors flag the riverbank's \"bugs\" — lack of shade, difficult water access, too few seating spots, accessibility or biodiversity problems. \"Build the Patch\" is a modular model where the public builds its own \"update\" to the river. Throughout the day the team issues challenge \"patch notes\" (\"Temperature rose by 5°C,\" \"Budget was cut in half\"), and contributions are compiled at the end into a public changelog.\n\n## Audience\n\nGeneral public willing to engage playfully with civic-tech/software metaphors for urban problem-solving.\n\n## How it runs\n\nStanding installation for the full festival day, with periodic \"patch note\" challenges issued throughout; results compiled into a changelog at day's end.\n\n## Skills\n\nCivic-tech/gamified facilitation, urban-design literacy, large-volunteer-team coordination, synthesis writing for the changelog.\n\n## Materials\n\nBug-report board, sticky notes, modular \"patch\" model of the riverbank, patch-note signage, changelog compilation template.\n\n## Guidelines\n\n- 3 coordinators + ~20 volunteers staff both zones and issue patch-note challenges.\n- Drop-in throughout the day\n- changelog synthesis at the end."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "territorial-innovation",
    "house-of-form"
   ],
   "facets": [
    {
     "code": "canicule",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": "hubul",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-53",
   "page": 53,
   "source_language": "en",
   "title": {
    "fr": "Albia 1.n (lit de rivière en argile)",
    "en": "Albia 1.n (Clay Riverbed)"
   },
   "summary": {
    "fr": "Un exercice symbolique sur une berge en pente où le public façonne un lit de rivière en argile et observe, quand on verse de l'eau de la rivière dessus, ce qui s'érode et ce qui tient.",
    "en": "A symbolic exercise on a sloped riverbank where the public shapes a riverbed from clay and observes, as river water is poured over it, what erodes and what holds."
   },
   "description": {
    "fr": "## Présentation\n\nUn exercice symbolique qui dissout les frontières entre rivière, terre et humains, installé sur un tronçon de berge en pente (4 à 5 m). Le public façonne un lit de rivière en argile, et toutes les 2 à 3 heures de l'eau de la Dâmbovița est versée sur la structure pour observer ce qui s'érode et ce qui tient. Des formes favorisant des micro-habitats (structures de type nids d'hirondelles et hôtels à insectes) sont également explorées et, à la fin, le public vote pour choisir les pièces ou structures qui seront cuites et exposées.\n\n## Public\n\nGrand public prêt à mettre les mains dans l'argile et la boue ; une activité lente et contemplative.\n\n## Déroulement\n\nSe déroule pendant toute la journée du festival, avec de l'eau versée sur la structure toutes les 2 à 3 heures ; vote et sélection à la fin.\n\n- Durée : journée entière, arrosage toutes les 2–3 h\n- Taille du groupe : 1 artiste + 1–2 bénévoles\n\n## Compétences\n\nPratique de la sculpture et du land art, animation de rituels et de performances, connaissances en céramique et en cuisson pour la pièce finale\n\n## Matériel\n\nArgile, eau (puisée dans la rivière), accès à la berge sur un tronçon en pente, four ou installation de cuisson pour les pièces sélectionnées (après l'événement), dispositif de vote.\n\n## Consignes\n\n- 1 artiste principal et 1 à 2 étudiants bénévoles guident la sculpture et gèrent les versements d'eau périodiques.\n- Sculpture en accès libre en continu\n- eau versée toutes les 2 à 3 heures\n- vote de clôture à la fin.\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Fae Insurgence.",
    "en": "## Presentation\n\nA symbolic exercise dissolving the boundaries between river, land and people, staged on a sloped riverbank section (4–5 m). The public shapes a riverbed from clay, and every 2–3 hours Dâmbovița water is poured over the structure to observe what erodes and what holds. Forms supporting micro-habitats — swallow-nest-type structures and insect hotels — are also explored, and at the end the public votes on which pieces/structures will be fired and exhibited.\n\n## Audience\n\nGeneral public willing to get hands-on with clay/mud; a slow, contemplative activity.\n\n## How it runs\n\nRuns across the full festival day, with water poured over the structure every 2–3 hours; voting and selection at the end.\n\n## Skills\n\nSculptural/land-art practice, ritual/performance facilitation, ceramics/firing knowledge for the final piece\n\n## Materials\n\nClay, water (drawn from the river), riverbank access on a sloped section, kiln/firing setup for selected pieces (post-event), voting mechanism.\n\n## Guidelines\n\n- 1 lead artist + 1–2 student volunteers guide the sculpting and manage the periodic water pours.\n- Continuous drop-in sculpting\n- water applied every 2–3 hours\n- closing vote at the end.\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Fae Insurgence."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "house-of-ritual",
    "arts-culture",
    "water-soils"
   ],
   "facets": [
    {
     "code": "erosion",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-54",
   "page": 54,
   "source_language": "en",
   "title": {
    "fr": "Water Painting Lab : et si tu redessinais la Dâmbovița ?",
    "en": "Water Painting Lab – \"What Would the Dâmbovița Look Like If You Could Redraw It?\""
   },
   "summary": {
    "fr": "Un atelier participatif de peinture à la bombe sur l'eau et la nature urbaine, où chacun crée sa propre « Dâmbovița version 1.1 » avec des textures naturelles et des pochoirs, et repart avec son œuvre.",
    "en": "A participatory spray-paint workshop on water and urban nature, where each person creates their own \"Dâmbovița version 1.1\" using natural textures and stencils, and takes the artwork home."
   },
   "description": {
    "fr": "## Présentation\n\nUn atelier participatif de peinture à la bombe inspiré de la technique de « peinture spatiale », adaptée aux thèmes de l'eau et de la nature urbaine. Avant de peindre, chaque participant explore le site et ramasse des éléments naturels tombés (feuilles, brindilles, fleurs) utilisés pour donner de la texture sur du carton duplex, avec de la peinture en bombe et des pochoirs de poissons, de plantes aquatiques et de vagues. Il n'y a pas de résultat « correct » : chacun crée sa propre interprétation d'une « Dâmbovița version 1.1 » et repart avec l'œuvre.\n\n## Public\n\nGrand public de tous âges et de tous niveaux ; aucune expérience artistique requise.\n\n## Déroulement\n\nSessions d'atelier en accès libre tout au long de la journée du festival, une œuvre par participant.\n\n- Durée : sessions courtes sur la journée\n- Taille du groupe : 4 artistes muralistes\n\n## Compétences\n\nTechnique et animation de peinture murale et de street art à la bombe, gestion du matériel et de la sécurité pour la peinture à la bombe avec le public.\n\n## Matériel\n\nPeinture en bombe, pochoirs (poissons, plantes, vagues), carton duplex, matériaux naturels collectés sur place, équipement de protection (gants, masques, protection du sol).\n\n## Consignes\n\n- Une équipe de 4 artistes visuels et muralistes guide la collecte de matériaux et la technique de peinture.\n- Courtes sessions par participant, tout au long de la journée.",
    "en": "## Presentation\n\nA participatory spray-paint workshop inspired by the \"space painting\" technique, adapted to water and urban-nature themes. Before painting, each participant explores the site and collects fallen natural elements — leaves, twigs, flowers — used for texture on duplex cardboard, alongside spray paint and stencils of fish, aquatic plants and waves. There's no \"correct\" outcome: each person creates their own interpretation of a \"Dâmbovița version 1.1\" and takes the artwork home.\n\n## Audience\n\nGeneral public of all ages and skill levels; no art experience required.\n\n## How it runs\n\nDrop-in workshop sessions throughout the festival day, one artwork per participant.\n\n## Skills\n\nMural/spray-art technique and facilitation, materials/safety management for spray painting with the public.\n\n## Materials\n\nSpray paint, stencils (fish, plants, waves), duplex cardboard, natural materials collected on-site, protective gear (gloves, masks, ground covering).\n\n## Guidelines\n\n- 4-member visual-artist/muralist team guides material collection and painting technique.\n- Short per-participant sessions, running through the day."
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "arts-culture",
    "house-of-light"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://dambovitaapadulce.ro/dambovita-delivery/",
     "title": "dambovitaapadulce.ro/dambovita-delivery"
    }
   ],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-55",
   "page": 55,
   "source_language": "en",
   "title": {
    "fr": "Atelier de co-création du masterplan de la rivière",
    "en": "River Masterplan Co-creation Workshop"
   },
   "summary": {
    "fr": "Un atelier d'une journée où des spécialistes de l'urbanisme, de l'architecture, de l'ingénierie, de la sociologie et de l'écologie et des représentants publics définissent, en World Café, la vision et les principes du futur masterplan de la Dâmbovița.",
    "en": "A one-day workshop where urbanism, architecture, engineering, sociology and ecology specialists and public officials define, in a World Café, the vision and principles of the Dâmbovița's future masterplan."
   },
   "description": {
    "fr": "## Présentation\n\nRéunit des spécialistes de l'urbanisme, de l'architecture, de l'ingénierie, de la sociologie et de l'écologie, ainsi que des représentants de l'administration publique, pour définir collectivement la vision et les principes directeurs du futur masterplan de la Dâmbovița. La journée s'ouvre par de courtes présentations de contexte (Dâmbovița 2035, Reclaiming the River, la Carte affective, la consultation publique de 2026, les contraintes techniques), suivies d'une session de World Café : les participants travaillent à 8 tables thématiques (une par tronçon de rivière) en trois tours successifs : Diagnostic (cartographie participative), Vision (une déclaration à 10-20 ans, exprimée sur la carte) et Principes et actions prioritaires (avec des estimations budgétaires approximatives). Les résultats sont numérisés et compilés dans un document de synthèse qui alimente directement le masterplan stratégique de la rivière.\n\n## Public\n\nProfessionnels et spécialistes (urbanistes, architectes, ingénieurs, sociologues, écologues) et représentants de l'administration publique.\n\n## Déroulement\n\nAtelier d'une journée, pendant le Sommet des capitales européennes de l'architecture, de l'urbanisme et de l'administration (BNR, avec le soutien de l'OAR Bucarest) ; document de synthèse publié le 15 avril 2026.\n\n- Durée : 1 jour\n- Taille du groupe : 8 tables d'équipes pluridisciplinaires\n\n## Compétences\n\nAnimation de type World Café, culture de l'urbanisme, rédaction de synthèse pour compiler les résultats dans un document stratégique.\n\n## Matériel\n\nPlan aérien ou Google Maps du tronçon de rivière, papier calque, notes adhésives de couleur, marqueurs, un responsable de table par groupe.\n\n## Consignes\n\n- 8 tables avec 8 équipes pluridisciplinaires + 8 responsables\n- de courts exposés d'experts ouvrent la journée avant le début du travail en sous-groupes.\n- Format d'une journée complète : présentations d'ouverture, puis 3 tours successifs par table (diagnostic, vision, principes et actions)",
    "en": "## Presentation\n\nBrings together specialists in urbanism, architecture, engineering, sociology and ecology, alongside public-administration representatives, to collectively define the vision and guiding principles for the future masterplan of the Dâmbovița. The day opens with short context presentations (Dâmbovița 2035, Reclaiming the River, the Affective Map, the 2026 public consultation, technical constraints), followed by a World Café session: participants work at 8 thematic tables — one per river segment — through three successive rounds: Diagnostic (participatory mapping), Vision (a 10–20 year statement, expressed on the map), and Principles & Priority Actions (with rough budget estimates). Results are digitized and compiled into a synthesis document that feeds directly into the river's strategic masterplan.\n\n## Audience\n\nProfessionals and specialists — urbanists, architects, engineers, sociologists, ecologists — and public-administration representatives.\n\n## How it runs\n\nSingle-day workshop, during the Summit of European Capitals for Architecture, Urbanism and Administration (BNR, with OAR București support); synthesis document published 15 April 2026.\n\n## Skills\n\nWorld Café-style facilitation, urban-planning literacy, synthesis writing to compile results into a strategic document.\n\n## Materials\n\nAerial/Google-Maps plan/river segment, tracing paper, colored sticky notes, markers, a table leader per group.\n\n## Guidelines\n\n- 8 tables with 8 multidicplinary teams + 8 leaders\n- short expert talks open the day before breakout work begins.\n- Full-day format: opening presentations, then 3 successive rounds per table (diagnostic → vision → principles/actions)"
   },
   "audiences": [
    "experts / techniciens",
    "collectivités"
   ],
   "topics": [
    "territorial-innovation",
    "governance",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.youtube.com/watch?v=SZOUj68r0GQ",
     "title": "youtube.com/watch?v=SZOUj68r0GQ"
    }
   ],
   "publisher": "oar",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-56",
   "page": 56,
   "source_language": "en",
   "title": {
    "fr": "Inventaire des arbres des berges",
    "en": "Tree Inventory of the Riverbanks"
   },
   "summary": {
    "fr": "Un effort structuré pour recenser, mesurer et évaluer chaque arbre du tronçon urbain de la Dâmbovița, afin de constituer un inventaire public et un Registre vert pour la gestion à long terme du patrimoine arboré de la rivière.",
    "en": "A structured effort to catalogue, measure and assess every tree along the urban stretch of the Dâmbovița, building a public inventory and a Green Registry for long-term management of the river's tree heritage."
   },
   "description": {
    "fr": "## Présentation\n\nUn effort structuré pour recenser, mesurer et évaluer chaque arbre du tronçon urbain de la Dâmbovița selon une méthodologie commune. Chaque arbre est localisé par GPS/SIG, mesuré de façon dendrométrique et évalué pour son état de santé et son risque, avec des recommandations de gestion associées, via une application numérique de type TreePlotter. Les données obtenues alimentent un inventaire public, accessible à l'administration comme aux citoyens, qui devient le fondement d'un Registre vert (Registru Verde) dédié aux berges et d'un plan de gestion à long terme du patrimoine arboré de la rivière. Au-delà du simple décompte des arbres, l'inventaire est la base de preuves de toute future intervention sur les berges : il montre quelle végétation mature mérite d'être protégée et intégrée aux projets de régénération, où des espèces indigènes devraient être ajoutées et comment préserver, et pas seulement reconstruire, l'ombre et la fraîcheur que les arbres existants apportent déjà à la ville.\n\n## Public\n\nL'administration publique (Primăria Municipiului București) comme propriétaire des données et décideur, des spécialistes du paysage et de la dendrologie qui réalisent le travail de terrain, et les citoyens comme utilisateurs finaux du registre public.\n\n## Déroulement\n\nPrévu en 2026, dans le cadre du programme Dâmbovița Apă Dulce\n\n- Durée : pluriannuel (prévu en 2026)\n\n## Compétences\n\nExpertise en dendrologie et en architecture du paysage (évaluation de la santé et du risque des arbres, identification des espèces), collecte et gestion de données SIG, rédaction de rapports techniques (études, expertises, plan de gestion), coordination entre l'administration publique, le financeur et l'association spécialisée.\n\n## Matériel\n\nApplication numérique d'inventaire de type TreePlotter\n\n## Consignes\n\n- Partenariat avec la mairie et des experts techniques, financé par la Fondation communautaire de Bucarest.\n- Processus en plusieurs phases : inventaire de terrain et collecte de données, puis études et expertises spécialisées, aboutissant à un plan de gestion du patrimoine arboré.\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Association roumaine du paysage.",
    "en": "## Presentation\n\nA structured effort to catalogue, measure and assess every tree along the urban stretch of the Dâmbovița, using a common methodology. Each tree is GPS/GIS-located, measured dendrometrically, and assessed for health status and risk, with management recommendations attached, via a TreePlotter-type digital application. The resulting data feeds a public inventory — accessible to both the administration and citizens — which becomes the foundation of a dedicated Green Registry (Registru Verde) for the riverbanks and of a long-term management plan for the river's tree heritage. Beyond counting trees, the inventory is the evidence base for every future riverbank intervention: it shows which mature vegetation deserves protection and integration into regeneration projects, where native species should be added, and how to preserve — not just rebuild — the shade and cooling that existing trees already give the city.\n\n## Audience\n\nPublic administration (Primăria Municipiului București) as data owner and decision-maker, landscape and dendrology specialists carrying out the field work, and citizens as end-users of the public registry.\n\n## How it runs\n\nPlanned for 2026, as part of the Dâmbovița Apă Dulce program\n\n## Skills\n\nDendrology and landscape-architecture expertise (tree health/risk assessment, species identification), GIS data collection and management, technical report writing (studies, expertise, management plan), coordination across public administration, funder and specialist association.\n\n## Materials\n\nTreePlotter-type digital inventory application\n\n## Guidelines\n\n- Partnership with City Hall & technical experts, funded by Bucarest Community Foundation.\n- Multi-phase process: field inventory and data collection, followed by specialized studies and expertise, culminating in a management plan for the tree heritage.\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Association roumaine du paysage."
   },
   "audiences": [
    "collectivités",
    "experts / techniciens"
   ],
   "topics": [
    "land-regeneration",
    "metrics",
    "open-data-technology"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "canicule",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-57",
   "page": 57,
   "source_language": "en",
   "title": {
    "fr": "Atelier Mission Dâmbovița",
    "en": "Mission: Dâmbovița Workshop"
   },
   "summary": {
    "fr": "L'atelier fondateur du processus d'impact collectif Dâmbovița, qui utilise la méthode World Café pour relier les parties prenantes, consulter sur une vision partagée et lancer des groupes de travail durables autour de la rivière.",
    "en": "The founding workshop of the Dâmbovița Collective Impact process, using the World Café method to connect stakeholders, consult on a shared vision and seed long-term working groups around the river."
   },
   "description": {
    "fr": "## Présentation\n\nL'atelier fondateur du processus d'impact collectif Dâmbovița, qui utilise la méthode World Café (Art of Hosting and Harvesting Meaningful Conversations) pour relier les parties prenantes clés, consulter sur une vision partagée, faire émerger un terrain d'entente pour l'action collective et lancer des groupes de travail à long terme autour de la rivière. Structuré en trois tours : T1 – Vision (perspectives personnelles et organisationnelles des participants sur l'avenir de la rivière), T2 – Zones et thèmes (cartographie de 6 zones géographiques et de 6 thèmes transversaux : activation de l'eau, biodiversité, recherche, communautés, gestion des déchets, interventions urbaines), T3 – Axes stratégiques (hiérarchisation des lignes d'action collective). Ses résultats ont directement alimenté le Manifeste DAD, une base de données des parties prenantes et le calendrier 2025 du programme, faisant de cet atelier le point d'origine de toute l'initiative Dâmbovița Apă Dulce.\n\n## Public\n\nÉcosystème mixte de parties prenantes : administration publique, architectes, professionnels du développement durable et de la culture, opérateurs d'écotourisme et institutions (PMB, mairie du secteur 6, Université Politehnica, ministère de l'Environnement).\n\n## Déroulement\n\nAtelier d'une journée\n\n- Durée : 3–4 h\n- Taille du groupe : 1 animateur + 6 hôtes de table\n\n## Compétences\n\nAnimation World Café et Art of Hosting, coordination d'un processus d'impact collectif, cartographie des parties prenantes, synthèse et rédaction de rapport pour transformer la discussion en document de vision partagée.\n\n## Matériel\n\n- Disposition de tables de type World Café\n- consignes d'animation pour chaque tour\n- outils de prise de notes pour recueillir les contributions de chaque table\n- un modèle de synthèse pour compiler les résultats dans un rapport final.\n\n## Consignes\n\n- 1 animateur principal, 6 responsables de table\n- 3 à 4 heures, 3 tours successifs (vision, zones et thèmes, axes stratégiques)",
    "en": "## Presentation\n\nThe founding workshop of the Dâmbovița Collective Impact process, using the World Café method (Art of Hosting and Harvesting Meaningful Conversations) to connect key stakeholders, consult on a shared vision, surface common ground for collective action, and seed long-term working groups around the river. Structured in three rounds: R1 – Vision (participants' personal and organizational perspectives on the river's future), R2 – Zones & Themes (mapping 6 geographic zones and 6 cross-cutting themes: water activation, biodiversity, research, communities, waste management, urban interventions), R3 – Strategic Areas (prioritizing collective lines of action). Its outputs fed directly into the DAD Manifesto, a stakeholder database and the program's 2025 calendar — making this workshop the origin point of the whole Dâmbovița Apă Dulce initiative.\n\n## Audience\n\nmixed stakeholder ecosystem — public administration, architects, sustainable-development and culture professionals, ecotourism operators, and institutions (PMB, Sector 6 city hall, Universitatea Politehnică, Ministry of Environment).\n\n## How it runs\n\nSingle-day workshop\n\n- Duration: 3–4 h\n\n## Skills\n\nWorld Café / Art of Hosting facilitation, Collective Impact process coordination, stakeholder mapping, synthesis and report writing to turn discussion into a shared vision document.\n\n## Materials\n\n- World Café-style table setup\n- facilitation prompts per round\n- note-taking tools to capture each table's contributions\n- a synthesis template for compiling results into a final report.\n\n## Guidelines\n\n- 1 main facilitator, 6 table leaders\n- 3–4 hours, 3 successive rounds (vision → zones/ themes → strategic areas)"
   },
   "audiences": [
    "collectivités",
    "associations",
    "experts / techniciens"
   ],
   "topics": [
    "governance",
    "hosting-facilitation",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nodmakerspace.ro/Concluziile-si-rezultatele-atelierului-Misiune-Dambovita.pdf",
     "title": "nodmakerspace.ro/Concluziile-si-rezultatele-atelierului-Misiune-Dambovita.pdf"
    }
   ],
   "publisher": "bcf",
   "uses": [
    "dad"
   ]
  },
  {
   "id": "agora-58",
   "page": 58,
   "source_language": "en",
   "title": {
    "fr": "Guide pratique : gouvernance partagée des lieux culturels",
    "en": "Practical Guide: Shared Governance of Creative Hubs"
   },
   "summary": {
    "fr": "Un guide de référence pour les professionnels qui créent, gèrent et transforment des espaces culturels et créatifs, avec des bonnes pratiques issues des ateliers Co-Gov et des outils directement utilisables.",
    "en": "A reference guide supporting professionals who create, manage and transform cultural and creative spaces, with good practices drawn from the Co-Gov workshops and ready-to-use tools."
   },
   "description": {
    "fr": "## Présentation\n\nUn guide conçu comme un outil de référence pour accompagner les professionnels impliqués dans la création, la gestion et la transformation d'espaces culturels et créatifs, en particulier en milieu urbain en reconversion. Il propose des bonnes pratiques adaptées aux défis identifiés collectivement lors des ateliers Co-Gov, avec pour objectifs de : renforcer les compétences des coordinateurs, fondateurs et autres parties prenantes du lieu ; présenter des modèles éprouvés de transformation urbaine, de pérennité économique et de gouvernance participative ; nourrir la pratique des lieux culturels avec des expériences documentées et des outils directement utilisables\n\n## Public\n\nCoordinateurs de tiers-lieux culturels, de centres culturels et sociaux, de fablabs, d'incubateurs et d'espaces de cocréation. Professionnels de l'urbanisme, décideurs politiques, équipes techniques des collectivités locales. Associations, collectifs citoyens, militants locaux engagés dans la régénération urbaine. Réseaux transnationaux et communautés de pratique.\n\n## Déroulement\n\n- Durée : processus d'un an\n- Taille du groupe : 45+ experts\n\n## Compétences\n\nConception et animation de recherche participative, coordination de partenariats entre pays, rédaction et synthèse de politiques publiques, traduction (RO/EN/FR), organisation de visites d'étude et d'entretiens avec des experts, et compétences pour favoriser le dialogue entre l'administration publique, les opérateurs culturels, le secteur privé et les groupes citoyens.\n\n## Matériel\n\nMatériel d'ateliers et de cocréation, questionnaires, logistique des visites d'étude, le guide publié (PDF RO/EN/FR).\n\n## Consignes\n\n- Codirigé par Nod et La Friche la Belle-de-Mai\n- plus de 45 experts, responsables publics, opérateurs culturels et initiatives citoyennes de Roumanie et de France\n- Un processus d'un an : ateliers, entretiens et une visite d'étude",
    "en": "## Presentation\n\nA guide designed as a reference tool to support professionals involved in creating, managing and transforming cultural and creative spaces, particularly in urban areas undergoing conversion. It offers good practices adapted to the challenges identified collectively during the Co-Gov workshops, aiming to: Strengthen the skills of coordinators, founders and other stakeholders of the space. Present proven models of urban transformation, economic sustainability and participatory governance. Feed the practice of cultural hubs with documented experience and directly usable tools\n\n## Audience\n\nCoordinators of cultural third-places, cultural/social centers, fablabs, incubators, co-creation spaces. Urban-planning professionals, policymakers, technical teams of local authorities. Associations, citizen collectives, local activists engaged in urban regeneration. Transnational networks and communities of practice.\n\n## Skills\n\nParticipatory research design and facilitation, cross-country partnership coordination, policy writing and synthesis, translation (RO/EN/FR), organizing study visits and expert interviews, and skills in mediating dialogue between public administration, cultural operators, the private sector and civic groups.\n\n## Materials\n\nWorkshop and co-creation materials, questionnaires, study-visit logistics, the published guide (RO/EN/FR PDF).\n\n## Guidelines\n\n- Co-led by Nod & La Friche la Belle-de-Mai\n- 45+ experts, public officials, cultural operators & civic initiatives from RO&FR\n- One-year process: workshops, interviews &a study visit"
   },
   "audiences": [
    "tiers-lieux",
    "collectivités",
    "associations"
   ],
   "topics": [
    "governance",
    "third-spaces",
    "arts-culture"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nodmakerspace.ro/en/guide-to-good-practices-shared-governance-of-cultural-hubs/",
     "title": "nodmakerspace.ro/en/guide-to-good-practices-shared-governance-of-cultural-hubs"
    }
   ],
   "publisher": "nod",
   "uses": [
    "friche"
   ]
  },
  {
   "id": "agora-60",
   "page": 60,
   "source_language": "en",
   "title": {
    "fr": "Fresque du Sol – version jeunes",
    "en": "The Soil Mural for Young People"
   },
   "summary": {
    "fr": "Un jeu collaboratif de 39 cartes pour que les élèves comprennent le fonctionnement du sol, ses services écosystémiques et les menaces qui pèsent sur lui, avec un jeu de rôle final sur les gestes individuels de protection des sols.",
    "en": "A collaborative 39-card game for school students to understand how soil works, its ecosystem services and the threats it faces, ending with a role-play on individual actions to protect soils."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu collaboratif de 39 cartes pour comprendre comment fonctionne le sol, ses services écosystémiques et les menaces auxquelles il fait face. L'atelier se termine par une phase de jeu de rôle qui encourage les enfants à réfléchir aux actions individuelles pour protéger les sols. Apprendre comment fonctionne le sol Comprendre les grands enjeux\n\n## Public\n\nÉlèves\n\n## Déroulement\n\n- Durée : 1 h\n- Taille du groupe : 5–6\n\n## Compétences\n\nDécouvrir les services écosystémiques Découvrir l'écologie\n\n## Matériel\n\n- Une Fresque du Sol imprimée en A1, 4 A3 ou 8 A4\n- Un jeu de cartes imprimé et découpé\n- Ciseaux, ruban adhésif et colle\n- Marqueurs de couleur\n\n## Consignes\n\n- 5 à 6 personnes\n- 1 heure\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Fresque du Sol.",
    "en": "## Presentation\n\nA collaborative 39-card game to understand how soil works, its ecosystem services, and the threats it faces. The workshop ends with a role-playing phase that encourages children to think about individual actions to protect soils. Learn how soil works Understand the major issues\n\n## Audience\n\nSchool students\n\n## How it runs\n\n- Duration: 1 h\n- Group size: 5–6\n\n## Skills\n\nDiscover ecosystem services Discover ecology\n\n## Materials\n\n- A Soil Mural printed in A1, 4xA3, or 8xA4\n- A printed and cut-out card game\n- Scissors, tape and glue\n- Colored markers\n\n## Guidelines\n\n- 5–6 people\n- 1 hour\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Fresque du Sol."
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "water-soils",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "erosion",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresquedusol.com",
     "title": "fresquedusol.com"
    }
   ],
   "publisher": null,
   "uses": [
    "talus"
   ]
  },
  {
   "id": "agora-61",
   "page": 61,
   "source_language": "en",
   "title": {
    "fr": "Le théâtre des abeilles",
    "en": "The Bee Theatre"
   },
   "summary": {
    "fr": "Un jeu de rôle qui place les enfants dans une ruche, chacun jouant le rôle d'une abeille (reine, butineuse, bâtisseuse, nourrice…), pour découvrir le fonctionnement d'une ruche, l'esprit d'équipe et la pollinisation.",
    "en": "A role-playing game that places children inside a beehive, each taking a bee's role (queen, forager, builder, nurse...), to learn how a hive works, team spirit and pollination."
   },
   "description": {
    "fr": "## Présentation\n\nLe jeu de rôle de la ruche place les enfants à l'intérieur d'une ruche. Chaque enfant joue une abeille ayant une fonction précise dans la ruche : la reine, les butineuses, les bâtisseuses, les nourrices, les ventileuses, les nettoyeuses et les gardiennes. Chaque abeille a un rôle à jouer, comme dans une pièce de théâtre. Apprendre comment fonctionne une ruche Comprendre l'esprit d'équipe Comprendre la pollinisation Découvrir la vie dans une ruche et la pollinisation.\n\n## Public\n\nÉlèves\n\n## Déroulement\n\n- Durée : 45 min\n- Taille du groupe : 7 minimum\n\n## Matériel\n\nTissus, épées, chaussettes et une caisse à bouteilles, éventails, un sac, alvéoles de miel en puzzle\n\n## Consignes\n\n- 7 personnes minimum\n- 45 minutes",
    "en": "## Presentation\n\nThe beehive role-playing game places children inside a hive. Each child takes on the role of a bee with a specific function in the hive: the queen, foragers, builders, nurses, ventilators, cleaners, and guards. Each bee has a role to play, like in a theatre production. Learn how a beehive works Understand team spirit Understand pollination Discover life in a beehive and pollination.\n\n## Audience\n\nSchool students\n\n## How it runs\n\n- Duration: 45 min\n\n## Materials\n\nCloths, swords, socks and a bottle crate, fans, a bag, puzzle honeycomb cells\n\n## Guidelines\n\n- 7 people minimum\n- 45 minutes"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "house-of-nature",
    "house-of-story"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "talus",
   "uses": []
  },
  {
   "id": "agora-62",
   "page": 62,
   "source_language": "en",
   "title": {
    "fr": "Le jeu des 8 familles de légumes",
    "en": "The 8 Vegetable Families Game"
   },
   "summary": {
    "fr": "Un jeu de mémoire de 35 cartes pour apprendre les principales familles de plantes (brassicacées, astéracées…) et les fruits et légumes qu'elles produisent.",
    "en": "A memory card game of 35 cards for learning the main plant families (Brassicaceae, Asteraceae...) and the fruits and vegetables they produce."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu de cartes de mémoire pour connaître les principales familles de plantes (brassicacées, astéracées, etc.) et les fruits et légumes qu'elles produisent. Le jeu comprend 35 cartes, avec 5 plantes ou légumes par famille. Apprendre à connaître les légumes et les plantes du jardin\n\n## Public\n\nÉlèves\n\n## Déroulement\n\n- Durée : 20 min\n- Taille du groupe : 1–2\n\n## Compétences\n\nDécouvrir les principales familles de plantes et ce qu'elles produisent au potager\n\n## Matériel\n\nJeu de cartes de mémoire\n\n## Consignes\n\n- 20 minutes\n- 1 à 2 personnes",
    "en": "## Presentation\n\nA memory card game for learning about the main plant families (Brassicaceae, Asteraceae, etc.) and the fruits and vegetables they produce. The game consists of 35 cards, with 5 plants or vegetables per family. Learn about vegetables and garden plants\n\n## Audience\n\nSchool students\n\n## How it runs\n\n- Duration: 20 min\n- Group size: 1–2\n\n## Skills\n\nDiscover the main plant families and what they produce in the vegetable garden\n\n## Materials\n\nMemory card game\n\n## Guidelines\n\n- 20 minutes\n- 1–2 people"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "new-agriculture",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "talus",
   "uses": []
  },
  {
   "id": "agora-63",
   "page": 63,
   "source_language": "en",
   "title": {
    "fr": "Tiers-Lab Express",
    "en": "Tiers-Lab Express"
   },
   "summary": {
    "fr": "Un jeu mobile de cohésion d'équipe joué via une application dans le jardin du Tiers-Lab, où des groupes résolvent des énigmes et répondent à des questions sur un parcours consacré à la transition écologique et sociale.",
    "en": "A mobile team-building game played via an app in the Tiers-Lab garden, where groups solve puzzles and answer questions along a course on ecological and social transition."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu mobile et flexible, joué via une application et dans le jardin du Tiers-Lab : une expérience immersive de cohésion d'équipe. Les participants sont répartis en groupes et doivent résoudre des énigmes et répondre à des questions en suivant un parcours dans le jardin. L'équipe qui donne le plus de bonnes réponses gagne. Résoudre des énigmes dans une ambiance joyeuse et conviviale\n\n## Public\n\nAdultes, jeunes, professionnels, élèves.\n\n## Déroulement\n\n- Durée : 1 h 30\n- Taille du groupe : 4–25\n\n## Compétences\n\nSe familiariser avec des sujets clés liés à la transition écologique et sociale (économie circulaire, gestion de l'eau, construction écologique, etc.) et avec les principales statistiques sur le changement climatique (par exemple, l'empreinte carbone moyenne d'un Français).\n\n## Matériel\n\nUn téléphone (avec connexion internet) par groupe\n\n## Consignes\n\n- 4 à 25 personnes\n- 1 h 30",
    "en": "## Presentation\n\nA flexible, mobile game played via an app and in the Tiers-Lab garden—an immersive team-building experience. Participants are divided into groups and must solve puzzles and answer questions as they follow a course through the garden. The team with the most correct answers wins. Solve puzzles in a cheerful and friendly atmosphere\n\n## Audience\n\nAdults, young people, professionals, school students.\n\n## How it runs\n\n- Duration: 1 h 30\n- Group size: 4–25\n\n## Skills\n\nLearn about key topics related to the ecological and social transition (circular economy, water management, green building, etc.), and become familiar with the main statistics on climate change (for example, the average carbon footprint of a French person).\n\n## Materials\n\nOne phone (with an internet connection) per group\n\n## Guidelines\n\n- 4–25 people\n- 1h30"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "entreprises"
   ],
   "topics": [
    "third-spaces",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-64",
   "page": 64,
   "source_language": "en",
   "title": {
    "fr": "Visite pédagogique",
    "en": "Educational Visit"
   },
   "summary": {
    "fr": "Une visite guidée des jardins et des installations, éventuellement sur un thème précis, qui présente l'histoire du site, sa philosophie, les personnes et entreprises résidentes et ses innovations écologiques et bioclimatiques.",
    "en": "A guided tour of the gardens and facilities, optionally on a specific theme, presenting the site's history, its philosophy, its resident people and companies, and its eco-friendly and bioclimatic innovations."
   },
   "description": {
    "fr": "## Présentation\n\nVisite des jardins et des installations (avec possibilité de se concentrer sur un thème précis) - Découvrir l'histoire du site et la philosophie du projet - Rencontrer les personnes et les entreprises résidentes qui font vivre l'écosystème - Découvrir des innovations écologiques et bioclimatiques\n\n## Public\n\nAdultes, jeunes, professionnels, élèves.\n\n## Déroulement\n\n- Durée : 45 min–1 h\n- Taille du groupe : 15–30\n\n## Compétences\n\nConnaissance de l'histoire du site, des personnes qui l'animent et des innovations mises en œuvre.\n\n## Matériel\n\nAucun matériel\n\n## Consignes\n\n- 15 à 30 personnes\n- 45 minutes à 1 heure",
    "en": "## Presentation\n\nTour of the gardens and facilities (with the option to focus on a specific theme) -Learn about the history of the site and the project’s philosophy -Meet the people and resident companies that bring the ecosystem to life -Discover eco-friendly and bioclimatic innovations\n\n## Audience\n\nAdults, young people, professionals, school students.\n\n## How it runs\n\n- Duration: 45 min–1 h\n- Group size: 15–30\n\n## Skills\n\nKnowledge of the site's history, the people who bring it to life, and the innovations implemented.\n\n## Materials\n\nNo materials\n\n## Guidelines\n\n- 15–30 people\n- 45 minutes to 1 hour"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "entreprises"
   ],
   "topics": [
    "third-spaces",
    "low-tech"
   ],
   "facets": [
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-65",
   "page": 65,
   "source_language": "en",
   "title": {
    "fr": "Quiz de la transition",
    "en": "Transition Quiz"
   },
   "summary": {
    "fr": "Un quiz Kahoot sur les principaux ordres de grandeur des gestes écologiques, des émissions de gaz à effet de serre et de la consommation de ressources naturelles, pour les présenter de façon ludique.",
    "en": "A Kahoot quiz on the main orders of magnitude of eco-friendly actions, greenhouse-gas emissions and natural resource consumption, introducing them in a fun way."
   },
   "description": {
    "fr": "## Présentation\n\nQuiz Kahoot sur les principaux ordres de grandeur liés aux actions écologiques, aux émissions de gaz à effet de serre (GES) et à la consommation de ressources naturelles. Présenter, de façon ludique, les principaux ordres de grandeur à connaître quand on parle de réduction des émissions de GES.\n\n## Public\n\nAdultes, jeunes, professionnels, associations.\n\n## Déroulement\n\n- Durée : 1–2 h\n- Taille du groupe : sans maximum\n\n## Compétences\n\nConnaissance de chiffres utiles et de l'origine de certaines notions (par exemple la croissance verte).\n\n## Matériel\n\n- Un téléphone (avec connexion internet) par groupe\n- Un système de présentation (télévision, projecteur, ordinateur)\n\n## Consignes\n\n- Pas de maximum\n- 1 h à 2 h",
    "en": "## Presentation\n\nKahoot quiz on the main orders of magnitude related to eco-friendly actions, GHG emissions and the consumption of natural resources. Introduce, in a fun way, the main orders of magnitude to know when discussing the reduction of GHG emissions.\n\n## Audience\n\nAdults, young people, professionals, associations.\n\n## How it runs\n\n- Duration: 1–2 h\n\n## Skills\n\nKnowledge of useful figures and the origin of certain concepts (e.g. green growth).\n\n## Materials\n\n- One phone (with an internet connection) per group\n- A presentation system (TV, projector, computer)\n\n## Guidelines\n\n- No maximum\n- 1h to 2h"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "associations"
   ],
   "topics": [
    "transformative-education",
    "metrics"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://create.kahoot.it/details/a289798c-fa2f-4889-b3c0-04491802ae2b",
     "title": "create.kahoot.it/details/a289798c-fa2f-4889-b3c0-04491802ae2b"
    }
   ],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-66",
   "page": 66,
   "source_language": "en",
   "title": {
    "fr": "Conférence sur la robustesse",
    "en": "Robustness Conference"
   },
   "summary": {
    "fr": "Une conférence participative sur la robustesse des organisations : comprendre la notion, repérer les faiblesses et les dépendances de l'écosystème et imaginer des scénarios d'adaptation au changement climatique.",
    "en": "A participatory conference on organizational robustness: understanding the concept, identifying ecosystem weaknesses and dependencies, and imagining adaptation scenarios to climate change."
   },
   "description": {
    "fr": "## Présentation\n\nConférence participative sur le thème de la robustesse organisationnelle. Acquérir des connaissances sur la notion de robustesse. Repérer les faiblesses et les dépendances de l'écosystème. Recenser les fluctuations et les impacts du changement climatique, et imaginer des scénarios d'adaptation\n\n## Public\n\nEntrepreneurs, professionnels, dirigeants d'entreprise.\n\n## Déroulement\n\n- Durée : 2–3 h\n- Taille du groupe : 10–30\n\n## Compétences\n\nUn esprit ouvert et une nouvelle façon d'envisager la performance des organisations\n\n## Matériel\n\n- Chaises\n- Système de présentation (tableau ou projecteur)\n- Microphone\n\n## Consignes\n\n- 10 à 30 personnes\n- 2 h à 3 h",
    "en": "## Presentation\n\nParticipatory conference on the theme of organizational robustness Gain knowledge of the concept of robustness Identify ecosystem weaknesses and dependencies List climate change fluctuations and impacts, and imagine adaptation scenarios\n\n## Audience\n\nEntrepreneurs, professionals, business leaders.\n\n## How it runs\n\n- Duration: 2–3 h\n- Group size: 10–30\n\n## Skills\n\nAn open mind and a new way of considering organizational performance\n\n## Materials\n\n- Chairs\n- Presentation system (board or projector)\n- Microphone\n\n## Guidelines\n\n- 10–30 people\n- 2h to 3h"
   },
   "audiences": [
    "entreprises"
   ],
   "topics": [
    "adaptability",
    "csr",
    "complex-systems"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.youtube.com/watch?v=Ql2_sO30ITY",
     "title": "youtube.com/watch?v=Ql2_sO30ITY"
    }
   ],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-67",
   "page": 67,
   "source_language": "en",
   "title": {
    "fr": "Stress test de robustesse",
    "en": "Robustness Stress Test"
   },
   "summary": {
    "fr": "Un atelier de réflexion fondé sur des scénarios de risques humains, politiques et financiers pour repérer les vulnérabilités et les ressources du modèle économique d'une organisation.",
    "en": "A reflection workshop based on human, political and financial risk scenarios to identify the vulnerabilities and resources in an organization's business model."
   },
   "description": {
    "fr": "## Présentation\n\nAtelier de réflexion fondé sur des scénarios de risques pouvant affecter une entreprise ou une organisation. Trois types de risques sont envisagés : le choc humain, le choc politique et le choc financier. Découvrir la méthode du stress test de robustesse et repérer les vulnérabilités et les ressources du modèle économique d'une organisation.\n\n## Public\n\nEntrepreneurs, professionnels, dirigeants d'entreprise.\n\n## Déroulement\n\n- Durée : 1 h\n- Taille du groupe : 15 (3 tables de 5)\n\n## Compétences\n\nRepérer les principaux risques auxquels l'organisation est exposée, ses vulnérabilités, ainsi que ses capacités d'adaptation et ses ressources face aux crises.\n\n## Matériel\n\n- 3 tables de 5 personnes\n- Notes adhésives rouges (vulnérabilités)\n- Notes adhésives vertes (ressources)\n- 1 tableau à feuilles par table\n\n## Consignes\n\n- 15 personnes\n- 1 heure",
    "en": "## Presentation\n\nReflection workshop based on risk scenarios that could affect a company / organization. 3 types of risks are considered: human shock, political shock and financial shock. Discover the robustness stress-test method and identify the vulnerabilities and resources of an organization's business model.\n\n## Audience\n\nEntrepreneurs, professionals, business leaders.\n\n## How it runs\n\n- Duration: 1 h\n\n## Skills\n\nIdentify the main risks faced by the organization, its vulnerabilities, and its adaptive capacities and resources in the face of crises.\n\n## Materials\n\n- 3 tables of 5 people\n- Red sticky notes (vulnerabilities)\n- Green sticky notes (resources)\n- 1 flip chart per table\n\n## Guidelines\n\n- 15 people\n- 1 hour"
   },
   "audiences": [
    "entreprises"
   ],
   "topics": [
    "adaptability",
    "csr"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-68",
   "page": 68,
   "source_language": "en",
   "title": {
    "fr": "Conférence participative",
    "en": "Participatory Conference"
   },
   "summary": {
    "fr": "Une conférence qui associe expertise et intelligence collective : un expert partage son point de vue sur des enjeux d'actualité, puis les participants échangent, explorent des pistes de réflexion et produisent des avancées collectives.",
    "en": "A conference combining expert input and collective intelligence: an expert shares their view on current issues, then participants discuss, explore avenues for reflection and create collective breakthroughs."
   },
   "description": {
    "fr": "## Présentation\n\nConférence associant expertise et intelligence collective (avec possibilité de se concentrer sur un sujet précis). Accueillir un expert qui partage son point de vue sur les enjeux actuels, engager les participants dans la discussion, élaborer des pistes de réflexion et créer des avancées collectives\n\n## Public\n\nAdultes et professionnels.\n\n## Déroulement\n\n- Durée : 1–2 h\n- Taille du groupe : jusqu'à 1 000\n\n## Compétences\n\nEsprit critique, connaissance du sujet de la conférence, ouverture d'esprit et capacité à prendre du recul sur des enjeux complexes.\n\n## Matériel\n\n- Beaucoup de chaises\n- Système de présentation (tableau ou projecteur)\n- Microphone\n\n## Consignes\n\n- Jusqu'à 1 000 personnes\n- 1 h à 2 h",
    "en": "## Presentation\n\nConference combining expertise and collective intelligence (with the option to focus on a specific topic) Welcome an expert who shares their perspective on current issues and engage participants in discussion, develop avenues for reflection and create collective breakthroughs\n\n## Audience\n\nAdults and professionals.\n\n## How it runs\n\n- Duration: 1–2 h\n\n## Skills\n\nCritical thinking, knowledge of the conference topic, open-mindedness and the ability to step back from complex issues.\n\n## Materials\n\n- Many chairs\n- Presentation system (board or projector)\n- Microphone\n\n## Guidelines\n\n- Up to 1,000 people\n- 1h to 2h"
   },
   "audiences": [
    "grand public",
    "entreprises"
   ],
   "topics": [
    "new-gatherings",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-69",
   "page": 69,
   "source_language": "en",
   "title": {
    "fr": "Carboniq",
    "en": "Carboniq Game"
   },
   "summary": {
    "fr": "Un jeu stratégique de bluff qui sensibilise à l'environnement par la dynamique d'équipe et apporte des informations scientifiques pour aider les joueurs à comprendre et à gérer leur empreinte carbone.",
    "en": "A strategic bluffing game that raises environmental awareness through team dynamics and provides scientific information to help players understand and manage their carbon footprint."
   },
   "description": {
    "fr": "## Présentation\n\nJeu stratégique de bluff qui sensibilise de façon ludique à l'environnement grâce à la dynamique d'équipe. Il apporte des informations scientifiques pour aider les joueurs à mieux comprendre leur empreinte carbone et à mieux la gérer, tout en s'amusant.\n\n## Public\n\nAdultes, jeunes, entreprises et professionnels.\n\n## Déroulement\n\nLe jeu se déroule en 3 phases : PHASE 1 : construire l'année la moins impactante possible sur le plan carbone. PHASE 2 : réduire son impact carbone en estimant le plus justement possible les cartes en jeu. PHASE 3 : l'heure du bilan : chaque joueur retourne la carte du dessus de chaque pile de son année et additionne les nuages. Le joueur ayant le plus faible impact carbone gagne.\n\n- Durée : 30 min–2 h\n- Taille du groupe : 16 maximum\n\n## Compétences\n\nExpérience préalable du jeu, capacité à donner des consignes, à gérer le temps et à gérer un groupe de joueurs.\n\n## Matériel\n\nLe jeu Carboniq\n\n## Consignes\n\n- 16 participants maximum\n- 30 minutes à 2 heures",
    "en": "## Presentation\n\nStrategic bluffing game that raises environmental awareness in a fun way through team dynamics. It provides scientific information to help players better understand their carbon footprint — and manage it more effectively, while having fun.\n\n## Audience\n\nAdults, young people, companies and professionals.\n\n## How it runs\n\nThe game unfolds in 3 phases: PHASE 1 — Build the least impactful carbon year possible. PHASE 2 — Reduce your carbon impact by estimating the cards in play as accurately as possible. PHASE 3 — Time for the bilan: Each player turns over the top card of each pile in their year and adds up the clouds. The player with the lowest carbon impact wins.\n\n- Duration: 30 min–2 h\n\n## Skills\n\nPrior experience with the game, giving instructions, managing timing, and managing a group of players.\n\n## Materials\n\nThe Carboniq game\n\n## Guidelines\n\n- 16 participants max\n- 30 minutes to 2 hours"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "entreprises"
   ],
   "topics": [
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.eclap.fr",
     "title": "eclap.fr"
    }
   ],
   "publisher": "eclap",
   "uses": []
  },
  {
   "id": "agora-70",
   "page": 70,
   "source_language": "en",
   "title": {
    "fr": "Cap sur les transitions : climat et biodiversité",
    "en": "Heading into the Transitions: Climate and Biodiversity"
   },
   "summary": {
    "fr": "Une séance qui donne un panorama des enjeux de transition et du positionnement du Tiers-Lab, et aide à comprendre l'impact du climat et de la biodiversité sur nos modes de vie et de travail, et celui du vivant sur les organisations.",
    "en": "A session giving an overview of transition issues and of Tiers-Lab's positioning, and helping participants understand how climate and biodiversity affect ways of living and working, and how living systems affect organizations."
   },
   "description": {
    "fr": "## Présentation\n\n>Panorama des enjeux liés aux transitions >Positionnement stratégique et priorités de R&D du Tiers-Lab >Introduction à la RSE et à ses indicateurs >Présentation des formations du Tiers-Lab sur la RSE et la robustesse >Prendre du recul et comprendre les enjeux liés à l'impact du climat et de la biodiversité sur nos modes de vie et de travail. >Prendre le temps de discuter du vivant et de notre capital naturel, et de la façon dont ils influencent nos organisations ou nos projets.\n\n## Déroulement\n\n- Durée : 30 min–2 h\n- Taille du groupe : 40 maximum\n\n## Compétences\n\n-Connaissance de l'empreinte carbone et de sa mesure, de la répartition des émissions (à l'échelle des pays et selon la richesse des individus) -Connaissance des limites planétaires, de l'économie du donut, de la biodiversité, des services écosystémiques et de la double matérialité.\n\n## Matériel\n\n- Beaucoup de chaises\n- Système de présentation (tableau ou projecteur)\n- Microphone (si besoin)\n\n## Consignes\n\n- 40 participants maximum\n- 30 minutes à 2 heures",
    "en": "## Presentation\n\n>Overview of transition-related issues >Tiers-Lab’s strategic positioning and R&D priorities >Introduction to CSR and its indicators >Overview of Tiers-Lab’s training services on CSR and robustness >Gain perspective on and understand the issues related to the impact of climate and biodiversity on our ways of living and working. >Take time to discuss living systems and our natural capital, and how they impact our organizations or projects.\n\n## How it runs\n\n- Duration: 30 min–2 h\n\n## Skills\n\n-Knowledge of the carbon footprint and how it is measured, the distribution of emissions (at country level and according to individuals’ wealth) -Knowledge of planetary boundaries, doughnut economics, biodiversity, ecosystem services, and double materiality.\n\n## Materials\n\n- Many chairs\n- Presentation system (board or projector)\n- Microphone (if needed)\n\n## Guidelines\n\n- 40 participants max\n- 30 minutes to 2 hours"
   },
   "audiences": [
    "entreprises",
    "grand public"
   ],
   "topics": [
    "csr",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-71",
   "page": 71,
   "source_language": "en",
   "title": {
    "fr": "Journée d'étude RSE",
    "en": "CSR Study Day"
   },
   "summary": {
    "fr": "Journée d'étude sur la responsabilité sociétale des entreprises (RSE) qui donne aux professionnels une première feuille de route concrète et de nouvelles perspectives sur les pratiques collectives.",
    "en": "A study day on corporate social responsibility (CSR) that gives professionals an initial, concrete roadmap and new perspectives on collective practices."
   },
   "description": {
    "fr": "## Présentation\n\nRepartir avec une première feuille de route concrète, qui ouvre de nouvelles perspectives sur les pratiques professionnelles et collectives.\n\n## Public\n\nAdultes, entreprises et professionnels.\n\n## Déroulement\n\n- Durée : ½ journée à 3 jours\n- Taille du groupe : 4–30\n\n## Compétences\n\n-Introduction au concept, aux fondements théoriques et scientifiques, au contexte juridique et aux aspects méthodologiques -Clarifier les prochaines étapes de la démarche RSE\n\n## Matériel\n\n- De nombreuses chaises\n- Un système de présentation (tableau ou vidéoprojecteur)\n- Un micro (si besoin)\n\n## Consignes\n\n- 4 à 30 participants\n- Une demi-journée à 3 jours",
    "en": "## Presentation\n\nTo come away with an initial, concrete roadmap, opening up new perspectives on professional and collective practices.\n\n## Audience\n\nAdults, companies and professionals.\n\n## How it runs\n\n- Group size: 4–30\n\n## Skills\n\n-Introduction to the concept, theoretical and scientific foundations, legal context, and methodological aspects -Clarify the next steps in the CSR process\n\n## Materials\n\n- Many chairs\n- Presentation system (board or projector)\n- Microphone (if needed)\n\n## Guidelines\n\n- 4–30 participants\n- Half a day to 3 days"
   },
   "audiences": [
    "entreprises"
   ],
   "topics": [
    "csr",
    "leadership"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-72",
   "page": 72,
   "source_language": "en",
   "title": {
    "fr": "Signalétique de sensibilisation",
    "en": "Awareness Signage"
   },
   "summary": {
    "fr": "Autocollants, panneaux et affiches répartis sur un site pour informer les usagers de ses pratiques écologiques et encourager des comportements plus respectueux de l'environnement.",
    "en": "Stickers, signs and posters placed around a site to inform users of its eco-friendly practices and encourage greener behaviors."
   },
   "description": {
    "fr": "## Présentation\n\nDes autocollants disséminés dans les bâtiments et les salles, ainsi que des panneaux et des affiches. Ils informent les usagers du site de ses pratiques écologiques et les encouragent à adopter des comportements respectueux de l'environnement (toilettes sèches, tri des déchets, économies d'électricité, etc.).\n\n## Public\n\nTous les usagers du site.\n\n## Déroulement\n\n- Durée : permanent\n- Taille du groupe : tous les usagers du site\n\n## Compétences\n\nUne information rapide et simple. Exemple : « Le lave-vaisselle consomme moins d'eau que le lavage à la main. »\n\n## Matériel\n\n- Les autocollants\n- Des panneaux\n- Des tableaux\n\n## Consignes\n\n- Tous les usagers du site\n- Permanent",
    "en": "## Presentation\n\nStickers scattered throughout the buildings and rooms, plus signs and posters. Inform site users about the site’s eco-friendly practices and encourage eco-friendly behaviors (dry toilets, waste sorting, conserving electricity, etc.).\n\n## Audience\n\nAll site users.\n\n## Skills\n\nQuick and simple information. Example: “The dishwasher uses less water than washing by hand.”\n\n## Materials\n\n- The stickers\n- Signs\n- Boards\n\n## Guidelines\n\n- All site users\n- Permanent"
   },
   "audiences": [
    "tiers-lieux",
    "grand public"
   ],
   "topics": [
    "third-spaces",
    "low-tech"
   ],
   "facets": [
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-73",
   "page": 73,
   "source_language": "en",
   "title": {
    "fr": "Calculer son empreinte carbone",
    "en": "Calculate Your Carbon Footprint"
   },
   "summary": {
    "fr": "Un calculateur en ligne qui estime votre empreinte carbone et eau en une dizaine de minutes et montre quelles habitudes changer pour réduire votre impact.",
    "en": "An online calculator that estimates your carbon and water footprint in about 10 minutes and shows which habits to change to reduce your impact."
   },
   "description": {
    "fr": "## Présentation\n\nIl suffit de 10 minutes pour calculer son empreinte carbone et son empreinte eau. L'empreinte carbone représente la quantité de gaz à effet de serre émise par les activités humaines. Le calculateur d'empreinte carbone aide à repérer les habitudes qui contribuent le plus au changement climatique et à choisir les actions les plus efficaces pour réduire son impact. Cet outil aide à prendre conscience des activités humaines qui influencent le changement climatique et encourage à modifier ces habitudes de vie.\n\n## Public\n\nTous les usagers du site.\n\n## Déroulement\n\n- Durée : 10 min\n- Taille du groupe : individuel\n\n## Compétences\n\nAucune compétence requise.\n\n## Matériel\n\n- Un ordinateur\n- Une connexion internet\n- Le site web\n\n## Consignes\n\n- Tous les usagers du site\n- Permanent",
    "en": "## Presentation\n\nIt takes just 10 minutes to calculate your carbon and water footprint A carbon footprint represents the amount of greenhouse gases emitted by human activities. The carbon footprint calculator helps identify the habits that contribute most to climate change and choose the most effective actions to reduce your impact. This tool helps raise awareness of which human activities influence climate change and encourages you to change those lifestyle habits.\n\n## Audience\n\nAll site users.\n\n## How it runs\n\n- Duration: 10 min\n\n## Skills\n\nNo skills required.\n\n## Materials\n\n- A computer\n- Internet connexion\n- The website\n\n## Guidelines\n\n- All site users\n- Permanent"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "metrics",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://nosgestesclimat.fr",
     "title": "nosgestesclimat.fr"
    }
   ],
   "publisher": null,
   "uses": [
    "tierslab"
   ]
  },
  {
   "id": "agora-74",
   "page": 74,
   "source_language": "en",
   "title": {
    "fr": "Atelier 2tonnes",
    "en": "2tonnes Workshop"
   },
   "summary": {
    "fr": "Atelier de trois heures où les participants simulent leur empreinte carbone jusqu'en 2050 et choisissent des actions individuelles et collectives pour atteindre deux tonnes par personne et par an.",
    "en": "A three-hour workshop where participants simulate their carbon footprint through 2050 and choose individual and collective actions to reach two tonnes per person per year."
   },
   "description": {
    "fr": "## Présentation\n\nComprendre les leviers de la décarbonation, simuler la transition jusqu'en 2050 et élaborer collectivement des actions individuelles et systémiques ambitieuses et concrètes.\n\n## Public\n\nAdultes, étudiants, salariés, citoyens, décideurs.\n\n## Déroulement\n\nPendant trois heures, les participants simulent l'évolution de leur empreinte carbone jusqu'en 2050. À chaque tour, ils choisissent des actions individuelles et collectives, observent leurs effets grâce à un outil numérique, débattent des priorités et ajustent leur stratégie pour atteindre l'objectif moyen de deux tonnes par personne et par an.\n\n- Durée : 3 h\n- Taille du groupe : sans limite\n\n## Compétences\n\nAnimation, gestion du scénario, maîtrise du numérique, écoute active, gestion du temps et modération des discussions.\n\n## Matériel\n\n- Un ordinateur pour l'animation\n- Un vidéoprojecteur ou un grand écran\n- Le matériel fourni par 2tonnes\n\n## Consignes\n\n- Pas de limite\n- 3 h",
    "en": "## Presentation\n\nUnderstand the drivers of decarbonization, simulate the transition through 2050, and collectively develop ambitious, concrete individual and systemic actions.\n\n## Audience\n\nAdults, students, employees, citizens, decision-makers.\n\n## How it runs\n\nFor three hours, participants simulate the evolution of their carbon footprint through 2050. In each round, they choose individual and collective actions, observe their effects using a digital tool, debate priorities, and adjust their strategy to meet the average target of two metric tons per person per year.\n\n- Duration: 3 h\n\n## Skills\n\nFacilitation, script management, digital proficiency, active listening, time management, and moderating discussions.\n\n## Materials\n\n- A computer for animation\n- A video projector or large screen\n- Equipment provided by 2tonnes\n\n## Guidelines\n\n- No limit\n- 3h"
   },
   "audiences": [
    "grand public",
    "étudiants",
    "entreprises",
    "collectivités"
   ],
   "topics": [
    "transformative-education",
    "complex-systems"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresqueduclimat.org",
     "title": "fresqueduclimat.org"
    },
    {
     "url": "https://www.2tonnes.org/",
     "title": "2tonnes.org"
    }
   ],
   "publisher": "2tonnes",
   "uses": []
  },
  {
   "id": "agora-75",
   "page": 75,
   "source_language": "en",
   "title": {
    "fr": "Fresque de l'Alimentation",
    "en": "Food Mural"
   },
   "summary": {
    "fr": "Atelier collaboratif de type « fresque » avec des cartes, pour comprendre les enjeux de l'alimentation et s'engager vers une consommation plus durable.",
    "en": "A collaborative card-based workshop (\"mural\") to understand food-related issues and commit to more sustainable consumption."
   },
   "description": {
    "fr": "## Présentation\n\nComprendre les enjeux liés à l'alimentation pour consommer de façon plus durable. Atelier collaboratif de type « fresque ».\n\n## Public\n\nParticuliers, entreprises, acteurs du secteur public, associations et collectivités.\n\n## Déroulement\n\nBrise-glace, constats (cartes sur notre consommation), leviers d'action, puis engagements individuels ou collectifs.\n\n- Durée : 2 h 30–3 h\n- Taille du groupe : 6–8 (présentiel ou distanciel)\n\n## Compétences\n\nAnimateur formé (plus de 300 animateurs en France)\n\n## Matériel\n\nLe jeu de cartes officiel, une grande table, des feutres\n\n## Consignes\n\n- En présentiel ou à distance, 6 à 8 personnes\n- Environ 2 h 30 à 3 h, dès 18 ans",
    "en": "## Presentation\n\nUnderstand food-related issues for more sustainable consumption. Collaborative “mural” workshop\n\n## Audience\n\nIndividuals, businesses, public sector entities, nonprofit organizations, and local governments.\n\n## How it runs\n\nIcebreaker, findings (cards about our consumption), action levers, then individual or collective commitments.\n\n- Duration: 2 h 30–3 h\n\n## Skills\n\nTrained facilitator (300+ facilitators in France)\n\n## Materials\n\nOfficial card game, large table, markers\n\n## Guidelines\n\n- In-person/remote, 6–8 people\n- About 2h 30m to 3h, ages 18+"
   },
   "audiences": [
    "grand public",
    "entreprises",
    "collectivités",
    "associations"
   ],
   "topics": [
    "new-agriculture",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresquealimentation.org",
     "title": "fresquealimentation.org"
    }
   ],
   "publisher": "fresquealim",
   "uses": []
  },
  {
   "id": "agora-77",
   "page": 77,
   "source_language": "en",
   "title": {
    "fr": "Fresque du Numérique",
    "en": "Digital Mural"
   },
   "summary": {
    "fr": "Atelier avec des cartes qui sensibilise aux impacts environnementaux du numérique et aux moyens de réduire notre empreinte numérique.",
    "en": "A card-based workshop that raises awareness of the environmental impacts of digital technology and ways to reduce our digital footprint."
   },
   "description": {
    "fr": "## Présentation\n\nSensibiliser aux impacts environnementaux du numérique et aux moyens de réduire notre empreinte numérique.\n\n## Public\n\nEntreprises, administrations, établissements scolaires et professionnels de l'informatique.\n\n## Déroulement\n\nExploration et mise en relation des cartes, créativité, présentation, puis cartes « Action ».\n\n- Durée : 3 h (2 h en version junior)\n- Taille du groupe : 4–8 (présentiel ou distanciel)\n\n## Compétences\n\nAnimateur formé et certifié.\n\n## Matériel\n\nLe jeu de cartes officiel\n\n## Consignes\n\n- En présentiel ou à distance, 4 à 8 personnes\n- Environ 3 h (2 h pour la version junior)",
    "en": "## Presentation\n\nRaise awareness about the environmental impacts of digital technology and ways to reduce our digital footprint.\n\n## Audience\n\nBusinesses, government agencies, schools, and IT professionals.\n\n## How it runs\n\nExploring and connecting the cards, creativity, presentation, and then “Action” cards.\n\n## Skills\n\nTrained and certified facilitator.\n\n## Materials\n\nOfficial card game\n\n## Guidelines\n\n- In-person/remote, 4–8 people\n- About 3h (2h for the junior version)"
   },
   "audiences": [
    "entreprises",
    "collectivités",
    "étudiants",
    "experts / techniciens"
   ],
   "topics": [
    "ai",
    "open-data-technology",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresquedunumerique.org",
     "title": "fresquedunumerique.org"
    }
   ],
   "publisher": "fresque-numerique",
   "uses": []
  },
  {
   "id": "agora-78",
   "page": 78,
   "source_language": "en",
   "title": {
    "fr": "Fresque Océane",
    "en": "Ocean Mural"
   },
   "summary": {
    "fr": "Atelier avec des cartes qui construit une vision systémique de l'océan et débouche sur des actions liées aux Objectifs de développement durable (ODD).",
    "en": "A card-based workshop that builds a systemic view of the ocean and leads to actions connected to the Sustainable Development Goals (SDGs)."
   },
   "description": {
    "fr": "## Présentation\n\nConstruire une vision systémique de l'océan pour repérer des actions liées aux ODD.\n\n## Public\n\nEntreprises, collectivités, établissements scolaires et organisations.\n\n## Déroulement\n\nExploration de 6 thèmes à l'aide de 100 cartes, repérage des liens systémiques, puis actions individuelles et collectives.\n\n- Durée : 2 h–3 h 30\n- Taille du groupe : 6–20\n\n## Compétences\n\nAnimateur certifié par l'association.\n\n## Matériel\n\nLe jeu officiel de 100 cartes.\n\n## Consignes\n\n- En présentiel, 6 à 20 personnes\n- 2 h à 3 h 30 (version junior disponible)",
    "en": "## Presentation\n\nBuild a systemic view of the ocean to identify actions connected to the SDGs.\n\n## Audience\n\nBusinesses, local governments, schools, and organizations.\n\n## How it runs\n\nExploration of 6 themes through 100 cards, identifying systemic connections, followed by individual and collective actions.\n\n- Duration: 2 h–3 h 30\n- Group size: 6–20\n\n## Skills\n\nFacilitator certified by the association.\n\n## Materials\n\nOfficial 100-card game.\n\n## Guidelines\n\n- In-person, 6–20 people\n- 2h to 3h 30m (junior version available)"
   },
   "audiences": [
    "entreprises",
    "collectivités",
    "étudiants"
   ],
   "topics": [
    "water-soils",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "submersion",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresqueoceane.org",
     "title": "fresqueoceane.org"
    }
   ],
   "publisher": "fresque-oceane",
   "uses": []
  },
  {
   "id": "agora-79",
   "page": 79,
   "source_language": "en",
   "title": {
    "fr": "Ma Petite Planète",
    "en": "Ma Petite Planète"
   },
   "summary": {
    "fr": "Jeu d'équipe sur trois semaines, via une application, avec des défis pratiques pour adopter des habitudes écologiques au quotidien sans culpabiliser.",
    "en": "A team game played over three weeks through an app, with practical challenges that build everyday eco-friendly habits without guilt."
   },
   "description": {
    "fr": "## Présentation\n\nSensibiliser aux gestes écologiques du quotidien grâce à des défis d'équipe concrets, sans culpabiliser.\n\n## Public\n\nFamilles, classes, communautés, entreprises.\n\n## Déroulement\n\nInscription à la ligue, défis dont les preuves sont publiées sur l'application, classements, puis bilan à la fin de la session.\n\n- Durée : 3 semaines\n- Taille du groupe : équipes de 6–24\n\n## Compétences\n\nUn animateur par équipe aide à mener le jeu.\n\n## Matériel\n\nL'application « Ma Petite Planète ».\n\n## Consignes\n\n- Sessions de 3 semaines\n- Équipes de 6 à 24 joueurs",
    "en": "## Presentation\n\nRaise awareness of everyday eco-friendly habits through practical team challenges, without making people feel guilty.\n\n## Audience\n\nFamilies, school classes, communities, businesses.\n\n## How it runs\n\nLeague registration, challenges with proof posted on the app, rankings, and a summary at the end of the session.\n\n## Skills\n\nOne facilitator per team helps run the game.\n\n## Materials\n\n“Ma Petite Planète” app.\n\n## Guidelines\n\n- 3-week sessions\n- Teams of 6–24 players"
   },
   "audiences": [
    "grand public",
    "entreprises",
    "enfants"
   ],
   "topics": [
    "transformative-education",
    "new-gatherings"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://mapetiteplanete.org",
     "title": "mapetiteplanete.org"
    }
   ],
   "publisher": "mpp",
   "uses": []
  },
  {
   "id": "agora-80",
   "page": 80,
   "source_language": "en",
   "title": {
    "fr": "Disco Soupe",
    "en": "Disco Soupe"
   },
   "summary": {
    "fr": "Événement public où l'on cuisine ensemble, en musique, des aliments invendus pour sensibiliser au gaspillage alimentaire.",
    "en": "A public event where people cook unsold food together to music, raising awareness of food waste."
   },
   "description": {
    "fr": "## Présentation\n\nSensibiliser au gaspillage alimentaire en cuisinant ensemble des invendus, en musique.\n\n## Public\n\nGrand public, établissements scolaires, organisations et collectivités.\n\n## Déroulement\n\nCollecte des invendus, préparation en groupe en musique, distribution gratuite et échanges.\n\n- Durée : ponctuel (préparation en amont)\n\n## Compétences\n\nCoordination logistique, animation d'intelligence collective\n\n## Matériel\n\nFruits et légumes sauvés du gaspillage, ustensiles, sonorisation\n\n## Consignes\n\n- Événement ponctuel, lieu public\n- Préparation en amont (surplus alimentaires)",
    "en": "## Presentation\n\nRaise awareness about food waste by cooking unsold food together, accompanied by music.\n\n## Audience\n\nGeneral public, schools, organizations, and local governments.\n\n## How it runs\n\nCollection of unsold items, group preparation set to music, free distribution, and exchange.\n\n## Skills\n\nLogistics coordination, facilitation of collective intelligence\n\n## Materials\n\nRescued fruit and vegetables, utensils, sound system\n\n## Guidelines\n\n- One-off event, public venue\n- Advance preparation (surplus food)"
   },
   "audiences": [
    "grand public",
    "collectivités"
   ],
   "topics": [
    "new-gatherings",
    "new-agriculture"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "discosoupe",
   "uses": [
    "tierslab"
   ]
  },
  {
   "id": "agora-81",
   "page": 81,
   "source_language": "en",
   "title": {
    "fr": "Nettoyons la nature !",
    "en": "Let's Clean Up Nature!"
   },
   "summary": {
    "fr": "Opération de ramassage de déchets qui mobilise les citoyens et sensibilise à l'ampleur du problème.",
    "en": "A litter-picking event that mobilizes citizens to collect waste and raises awareness of the scale of the problem."
   },
   "description": {
    "fr": "## Présentation\n\nMobiliser les citoyens pour ramasser les déchets et sensibiliser à l'ampleur du problème.\n\n## Public\n\nCitoyens, établissements scolaires, organisations et entreprises.\n\n## Déroulement\n\nAccueil et consignes, parcours de collecte des déchets, retour et pesée des déchets, puis moment convivial.\n\n- Durée : ½ journée\n- Taille du groupe : groupe\n\n## Compétences\n\nUn coordinateur logistique local.\n\n## Matériel\n\nGants, sacs de tri, pinces de ramassage.\n\n## Consignes\n\n- Événement annuel ou ponctuel\n- Durée : une demi-journée",
    "en": "## Presentation\n\nMobilize citizens to pick up litter and raise awareness about the extent of the problem.\n\n## Audience\n\nCitizens, schools, organizations, and businesses.\n\n## How it runs\n\nWelcome and instructions, waste collection routes, return and weighing of waste, and a chance to socialize.\n\n## Skills\n\nA local logistics coordinator.\n\n## Materials\n\nGloves, sorting bags, litter pickers.\n\n## Guidelines\n\n- Annual or one-off event\n- Duration: half a day"
   },
   "audiences": [
    "grand public",
    "entreprises"
   ],
   "topics": [
    "new-gatherings",
    "land-regeneration"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://worldcleanupday.fr",
     "title": "worldcleanupday.fr"
    }
   ],
   "publisher": "wcd",
   "uses": [
    "tierslab"
   ]
  },
  {
   "id": "agora-82",
   "page": 82,
   "source_language": "en",
   "title": {
    "fr": "Foyers à alimentation positive / à énergie positive",
    "en": "Positive Food / Energy Households"
   },
   "summary": {
    "fr": "Défi par équipes sur plusieurs mois où les foyers mangent bio et local ou réduisent leur consommation d'énergie sans augmenter leur budget.",
    "en": "A months-long team challenge in which households eat organic and local food or cut their energy use without increasing their budget."
   },
   "description": {
    "fr": "## Présentation\n\nManger bio et local, ou réduire sa consommation d'énergie, sans augmenter son budget.\n\n## Public\n\nFamilles et citoyens, à l'échelle régionale.\n\n## Déroulement\n\nUn lancement convivial, des temps forts réguliers, des bilans d'usage et une synthèse finale.\n\n- Durée : plusieurs mois\n- Taille du groupe : foyers regroupés en équipes\n\n## Compétences\n\nProgramme jeunesse certifié (FNAB).\n\n## Matériel\n\nEspace adhérent en ligne, supports fournis.\n\n## Consignes\n\n- Défi sur plusieurs mois\n- Foyers regroupés en équipes",
    "en": "## Presentation\n\nEating organic and local, or reducing your energy consumption, without increasing your budget.\n\n## Audience\n\nFamilies and citizens, at the regional level.\n\n## How it runs\n\nA user-friendly launch, regular highlights, usage reports, and a final summary.\n\n## Skills\n\nCertified youth program (FNAB).\n\n## Materials\n\nOnline member area, supplied materials.\n\n## Guidelines\n\n- Challenge over several months\n- Households grouped into teams"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "new-agriculture",
    "energy"
   ],
   "facets": [
    {
     "code": "region_plus",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://foyersaalimentationpositive.fr",
     "title": "foyersaalimentationpositive.fr"
    }
   ],
   "publisher": "fnab",
   "uses": [
    "tierslab"
   ]
  },
  {
   "id": "agora-83",
   "page": 83,
   "source_language": "en",
   "title": {
    "fr": "CUBE.S, concours d'économies d'énergie à l'école",
    "en": "School CUBE"
   },
   "summary": {
    "fr": "Concours d'économies d'énergie sur une année scolaire qui mobilise toute la communauté éducative pour réduire la consommation sans travaux.",
    "en": "A school-year energy-saving challenge that engages the whole school community in cutting consumption without construction work."
   },
   "description": {
    "fr": "## Présentation\n\nMobiliser la communauté scolaire pour économiser l'énergie, sans avoir besoin de travaux.\n\n## Public\n\nÉlèves, enseignants, personnel de soutien, familles.\n\n## Déroulement\n\nÉquipe projet, état des lieux initial, activités pédagogiques, suivi mensuel, remise des prix.\n\n- Durée : 1 année scolaire\n- Taille du groupe : communauté scolaire\n\n## Compétences\n\nAnimation en intelligence collective et expertise en efficacité énergétique\n\n## Matériel\n\nPlateforme de suivi, kits pédagogiques.\n\n## Consignes\n\n- Concours sur une année scolaire\n- Suivi mensuel des consommations",
    "en": "## Presentation\n\nEngage the school community in energy conservation without requiring construction work.\n\n## Audience\n\nStudents, teachers, support staff, families.\n\n## How it runs\n\nProject team, initial assessment, educational activities, monthly follow-up, awards ceremony.\n\n## Skills\n\nFacilitation in Collective Intelligence & Expertise in Energy Efficiency\n\n## Materials\n\nMonitoring platform, educational kits.\n\n## Guidelines\n\n- Challenge over one school year\n- Monthly consumption monitoring"
   },
   "audiences": [
    "enfants",
    "enseignants"
   ],
   "topics": [
    "energy",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://cube-s.org",
     "title": "cube-s.org"
    }
   ],
   "publisher": "ifpeb",
   "uses": [
    "tierslab"
   ]
  },
  {
   "id": "agora-84",
   "page": 84,
   "source_language": "en",
   "title": {
    "fr": "ZIP : zones immersives de prospective",
    "en": "ZIP: Immersive Foresight Zones"
   },
   "summary": {
    "fr": "Espaces dédiés qui font vivre aux visiteurs les effets du changement climatique, par exemple une pièce dont la température dépasse 50 degrés.",
    "en": "Dedicated spaces that let visitors physically experience the effects of climate change, such as a room above 50 degrees."
   },
   "description": {
    "fr": "## Présentation\n\nRendre tangibles les éléments invisibles du changement climatique\n\n## Public\n\nAdapté à tous les âges\n\n## Déroulement\n\nCréer un espace qui permet aux visiteurs de vivre les effets du changement climatique. Par exemple, un espace où la température dépasse 50°.\n\n- Durée : 1–2 h\n- Taille du groupe : individuel\n\n## Compétences\n\nRéserver un espace dédié et l'équiper de panneaux explicatifs.\n\n## Matériel\n\nEspace(s) dédié(s)\n\n## Consignes\n\n- Individuel\n- 1 à 2 heures\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Climate Sense.",
    "en": "## Presentation\n\nMaking the invisible elements of climate change tangible\n\n## Audience\n\nSuitable for all ages\n\n## How it runs\n\nCreate a space that allows visitors to experience the effects of climate change. For example, a space where the temperature exceeds 50°.\n\n- Duration: 1–2 h\n\n## Skills\n\nSet aside a dedicated space and equip it with explanatory signage.\n\n## Materials\n\nDedicated space(s)\n\n## Guidelines\n\n- Individual\n- 1 to 2 hours\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Climate Sense."
   },
   "audiences": [
    "grand public",
    "collectivités"
   ],
   "topics": [
    "adaptability",
    "house-of-form"
   ],
   "facets": [
    {
     "code": "canicule",
     "kind": "hazard"
    },
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://climatesense.fr/",
     "title": "climatesense.fr"
    }
   ],
   "publisher": "tierslab",
   "uses": []
  },
  {
   "id": "agora-85",
   "page": 85,
   "source_language": "en",
   "title": {
    "fr": "World Café",
    "en": "World Café"
   },
   "summary": {
    "fr": "Méthode d'intelligence collective où de grands groupes tournent entre des tables pour produire des idées, partager des connaissances et approfondir un sujet.",
    "en": "A collective intelligence method in which large groups rotate between tables to generate ideas, share knowledge and explore a topic in depth."
   },
   "description": {
    "fr": "## Présentation\n\nLe World Café est un outil d'intelligence collective qui permet à de grands groupes de produire des idées, de partager des connaissances et d'analyser un sujet en profondeur grâce à un dialogue créatif et dynamique.\n\n## Public\n\nAdultes et professionnels\n\n## Déroulement\n\n-Préparer 3 à 5 tables, avec un thème par table. Vous pouvez écrire la question sur un paperboard et poser des notes adhésives. -Former autant de groupes que de tables (3 ou 4 groupes). Chaque groupe participe à chaque table pendant 20 à 30 minutes. Après le premier échange, demandez à une personne de rester comme « hôte de table » pendant que les autres deviennent des « ambassadeurs d'idées » et circulent de table en table. Après tous les tours, l'« hôte de table » présente au groupe entier les réflexions qui ont émergé.\n\n- Durée : 1–3 h\n- Taille du groupe : 10–100\n\n## Compétences\n\nCapacité à gérer de grands groupes ; capacité à donner des consignes claires ; capacité à gérer le temps et l'espace.\n\n## Matériel\n\n- De petites tables dispersées\n- Des notes adhésives\n- Un paperboard\n\n## Consignes\n\n- 10 à 100 personnes\n- 1 h à 3 h",
    "en": "## Presentation\n\nThe World Café is a collective intelligence tool that enables large groups to generate ideas, share knowledge, and conduct an in-depth analysis of a topic through a creative and dynamic dialogue process.\n\n## Audience\n\nAdults and professionals\n\n## How it runs\n\n-Prepare 3 to 5 tables with one topic per table. You can write the question on a flip chart and place sticky notes. -Create as many groups as there are tables (3 or 4 groups). Each group takes part at each table for 20–30 minutes. After the first exchange, ask one person to stay as the “table host” while the others act as “idea ambassadors”, moving from table to table. After all rounds, the “table host” presents the emerging reflections to the whole group.\n\n- Duration: 1–3 h\n- Group size: 10–100\n\n## Skills\n\nAbility to manage large groups; ability to give clear instructions; ability to manage time and space.\n\n## Materials\n\n- Small scattered tables\n- Sticky notes\n- Flip chart\n\n## Guidelines\n\n- 10–100 people\n- 1h to 3h"
   },
   "audiences": [
    "associations",
    "entreprises"
   ],
   "topics": [
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "lica"
   ]
  },
  {
   "id": "agora-86",
   "page": 86,
   "source_language": "en",
   "title": {
    "fr": "Débat mouvant",
    "en": "Moving Debate"
   },
   "summary": {
    "fr": "Méthode de discussion dynamique où les participants se placent physiquement pour ou contre une affirmation qui divise, ce qui donne la parole à tous et fait émerger rapidement les arguments.",
    "en": "A dynamic discussion method where participants physically take sides on a divisive statement, giving everyone a voice and bringing out arguments quickly."
   },
   "description": {
    "fr": "## Présentation\n\nUn processus de discussion dynamique qui favorise l'écoute active. Il aide les participants à saisir rapidement les tenants et les aboutissants d'une situation pour que chacun soit sur la même longueur d'onde au début de la séance ; donne à chacun la possibilité de s'exprimer ; et fait émerger arguments et positions de façon vivante et engageante.\n\n## Public\n\nAdultes et professionnels\n\n## Déroulement\n\nÀ partir d'une affirmation volontairement clivante, chaque participant doit se placer physiquement d'un côté (d'accord) ou de l'autre (pas d'accord) de la Rivière du Doute (interdite d'accès). Les participants expriment leur point de vue, tandis que les autres réagissent en silence en se déplaçant dans l'espace (plus ou moins d'accord). Exemples : « L'IA et la transition écologique sont incompatibles » ; « La technologie nous sauvera. »\n\n- Durée : 10–30 min\n- Taille du groupe : 5–100\n\n## Compétences\n\nCapacité à gérer la prise de parole ; capacité à recadrer les participants ; capacité à donner des consignes claires.\n\n## Matériel\n\nUn preneur de notes\n\n## Consignes\n\n- 5 à 100 personnes\n- 10 à 30 minutes",
    "en": "## Presentation\n\nA dynamic discussion process that encourages active listening. It helps participants quickly grasp the ins and outs of a situation to ensure everyone is on the same page at the start of the session; gives everyone the opportunity to speak; and brings out arguments and positions in a lively and engaging way.\n\n## Audience\n\nAdults and professionals\n\n## How it runs\n\nBased on a deliberately divisive statement, each participant must physically position themselves on one side (agree) or the other (disagree) of the River of Doubt (off-limits). Participants express their views, while the others react—in silence—by moving around the space (more or less in agreement). Examples: “AI and the ecological transition are incompatible”; “Technology will save us.”\n\n- Duration: 10–30 min\n- Group size: 5–100\n\n## Skills\n\nAbility to manage who speaks; ability to redirect participants; ability to give clear instructions.\n\n## Materials\n\nA note-taker\n\n## Guidelines\n\n- 5 to 100 people\n- 10 to 30 minutes"
   },
   "audiences": [
    "associations",
    "entreprises"
   ],
   "topics": [
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "lica"
   ]
  },
  {
   "id": "agora-87",
   "page": 87,
   "source_language": "en",
   "title": {
    "fr": "Les 4 chaises",
    "en": "The 4 Chairs"
   },
   "summary": {
    "fr": "Exercice de communication non violente où les participants tournent entre quatre rôles pour produire du contenu à partir de leur expérience et s'exercer à l'écoute et à la reformulation.",
    "en": "A nonviolent communication exercise in which participants rotate through four roles to build content from their experience and practice listening and paraphrasing."
   },
   "description": {
    "fr": "## Présentation\n\nUn outil de communication non violente qui aide les participants à produire du contenu sur un sujet commun à partir de leurs expériences individuelles. Cette méthode aide aussi les participants à développer l'écoute, la reformulation et l'observation, des compétences clés pour la coopération.\n\n## Public\n\nAdultes et professionnels\n\n## Déroulement\n\nChoisir un sujet auquel chacun peut s'identifier et/ou sur lequel chacun peut avoir un avis. Rotation : tout le monde change de place ; les quatre participants s'assoient tour à tour sur les quatre chaises. 12 minutes par rotation (4 rotations). transition ? » observe le langage corporel se concentre sur les faits/le contenu observe les émotions parle 4 à 20 personnes 1 heure Durée : 4 minutes pour la personne qui parle / 1 minute de silence / 6 minutes de retours de chaque chaise (2 minutes par chaise) / 1 minute pour que la personne qui a parlé prenne acte des retours et remercie. Exemples : « Quel est votre rapport à l'environnement ? » / « Vous sentez-vous concerné par la transition énergétique ? »\n\n- Durée : 1 h\n- Taille du groupe : 4–20\n\n## Compétences\n\nExpliquer clairement les différentes étapes, donner des consignes claires et gérer le temps et l'espace.\n\n## Matériel\n\n- Des chaises\n- Du papier et des stylos\n- Un minuteur\n\n## Consignes\n\n- 4 à 20 personnes\n- 1 heure",
    "en": "## Presentation\n\nA nonviolent communication tool that helps participants generate content on a shared topic based on their individual experiences. This method also helps participants develop listening, paraphrasing, and observation skills—key competencies for cooperation.\n\n## Audience\n\nAdults and professionals\n\n## How it runs\n\nChoose a topic that everyone can relate to and/or have an opinion on. Rotation: Everyone switches seats; the four participants take turns sitting in all four chairs. 12 minutes per rotation (4 rotations). transition?” observe body language focuses on facts/content observe emotions speaks 4–20 people 1 hour Timing: 4 minutes for the speaker / 1 minute of silence / 6 minutes for feedback from each chair (2 minutes per chair) / 1 minute for the speaker to acknowledge the feedback and say thank you. Examples: “What is your relationship to the environment?” / “Do you feel concerned about the energy transition?”\n\n- Duration: 1 h\n- Group size: 4–20\n\n## Skills\n\nExplain the different steps clearly, give clear instructions, and manage time and space.\n\n## Materials\n\n- Chairs\n- Paper and pens\n- Timer\n\n## Guidelines\n\n- 4–20 people\n- 1 hour"
   },
   "audiences": [
    "associations",
    "entreprises"
   ],
   "topics": [
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "lica"
   ]
  },
  {
   "id": "agora-88",
   "page": 88,
   "source_language": "en",
   "title": {
    "fr": "Fishbowl (aquarium)",
    "en": "Fishbowl"
   },
   "summary": {
    "fr": "Méthode de dialogue pour grands groupes : un petit groupe central discute librement pendant que les autres écoutent et peuvent le rejoindre en prenant une chaise vide.",
    "en": "A dialogue method for large groups: a small central group discusses freely while others listen and can join by taking an empty chair."
   },
   "description": {
    "fr": "## Présentation\n\nUn outil de dialogue qui facilite une conversation avec un grand groupe sur une question ou un thème précis. L'objectif est de réfléchir à une question ou à un enjeu pour l'approfondir ou l'explorer, grâce à un échange ouvert et non structuré où toute personne qui le souhaite peut prendre la parole.\n\n## Public\n\nAdultes et professionnels\n\n## Déroulement\n\n-Cinq chaises sont disposées au centre, dont au moins une doit toujours rester vide. Ce petit groupe est invité à discuter librement du ou des thèmes du jour. -Les autres participants s'assoient autour d'eux et écoutent activement. -Toute personne qui souhaite se joindre à la discussion se lève et prend la chaise vide pour participer à la conversation. Si les 5 chaises sont occupées, une personne doit se lever pour libérer sa place.\n\n- Durée : 1 h\n- Taille du groupe : 8–20\n\n## Compétences\n\nDonner des consignes claires, renforcer une culture de confiance (parler à la première personne, oser s'exprimer), corriger les comportements lorsque les consignes ne sont pas respectées, etc.\n\n## Matériel\n\n- Des chaises\n- Un minuteur\n- Un preneur de notes\n\n## Consignes\n\n- 8 à 20 personnes\n- 1 heure",
    "en": "## Presentation\n\nA dialogue tool that facilitates a conversation with a large group about a specific question or topic. The goal is to reflect on a question or issue in order to delve deeper into it or explore it further, by fostering an exchange through an open, unstructured discussion that allows anyone who wishes to do so to speak up.\n\n## Audience\n\nAdults and professionals\n\n## How it runs\n\n-Five chairs are arranged in the center, at least one of which must always remain empty. This small group is invited to engage in a free-flowing discussion on the topic or topics of the day. -The other participants sit around them, actively listening. -Anyone who wishes to join the discussion simply stands up and takes the empty chair to participate in the conversation. If all 5 chairs are taken, one person must stand up to vacate their seat.\n\n- Duration: 1 h\n- Group size: 8–20\n\n## Skills\n\nGive clear instructions, reinforce a culture of trust (use “I” statements, speak up), correct behavior when instructions are not followed, etc.\n\n## Materials\n\n- Chairs\n- Timer\n- A note-taker\n\n## Guidelines\n\n- 8–20 people\n- 1 hour"
   },
   "audiences": [
    "associations",
    "entreprises"
   ],
   "topics": [
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": [
    "lica"
   ]
  },
  {
   "id": "agora-89",
   "page": 89,
   "source_language": "en",
   "title": {
    "fr": "The Week : expérience de groupe pour le climat",
    "en": "Climate Action Group Experience: The Week"
   },
   "summary": {
    "fr": "Expérience de groupe en trois séances, mêlant épisodes de documentaire et discussion guidée, pour comprendre la crise climatique, partager ses émotions et préparer l'action collective.",
    "en": "A three-session group experience combining documentary episodes and guided discussion to understand the climate crisis, share emotions and prepare collective action."
   },
   "description": {
    "fr": "## Présentation\n\n« The Week » est une expérience de groupe conçue pour aider les participants à comprendre les conséquences de la crise climatique, à partager leurs émotions et à renforcer leur capacité d'agir concrètement et collectivement.\n\n## Public\n\nAdultes, étudiants, citoyens, membres de la famille.\n\n## Déroulement\n\nLe groupe se réunit trois fois par semaine. Chaque séance comprend le visionnage d'un épisode de documentaire d'environ une heure, suivi d'une discussion guidée d'au moins trente minutes. Le programme aborde tour à tour les impacts futurs, la manière de les comprendre, puis les pistes d'action possibles, dans un cadre collectif, respectueux, inspirant et solidaire.\n\n- Durée : 3 séances de 2 h\n- Taille du groupe : 3–20\n\n## Compétences\n\nIdéalement, avoir un animateur pour guider la discussion après la projection.\n\n## Matériel\n\n- Un ordinateur et un projecteur\n- Des haut-parleurs\n- Des chaises\n- Le guide de conversation fourni par The Week\n\n## Consignes\n\n- 3 à 20 personnes\n- 3 séances de 2 h",
    "en": "## Presentation\n\n“The Week” is a group experience designed to help participants understand the consequences of the climate crisis, share their emotions, and strengthen their ability to take concrete collective action.\n\n## Audience\n\nAdults, students, citizens, family members.\n\n## How it runs\n\nThe group meets three times a week. Each session includes watching a documentary episode lasting about an hour, followed by a guided discussion lasting at least thirty minutes. The program addresses, in turn, future impacts, how to understand them, and then possible courses of action, within a collective, respectful, inspiring, and supportive environment.\n\n- Group size: 3–20\n\n## Skills\n\nIdeally, have a facilitator to guide the discussion following the screening.\n\n## Materials\n\n- A computer and a projector\n- Speakers\n- Chairs\n- The conversation guide provided by The Week\n\n## Guidelines\n\n- 3–20 people\n- 3 sessions of 2h"
   },
   "audiences": [
    "grand public",
    "étudiants"
   ],
   "topics": [
    "narratives-storytelling",
    "transformative-education",
    "house-of-story"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.theweek.ooo",
     "title": "theweek.ooo"
    }
   ],
   "publisher": "theweek",
   "uses": []
  },
  {
   "id": "agora-90",
   "page": 90,
   "source_language": "en",
   "title": {
    "fr": "Cartes des métiers d'avenir",
    "en": "Maps of the Jobs of the Future"
   },
   "summary": {
    "fr": "Jeu de 54 cartes présentant 50 métiers d'avenir dans différents secteurs, pour les rendre concrets et aider chacun à s'y projeter.",
    "en": "A 54-card game showcasing 50 careers of the future across sectors, to make them tangible and help people picture themselves in these roles."
   },
   "description": {
    "fr": "## Présentation\n\nCe carrousel de 50 métiers d'avenir issus de secteurs variés (alimentation, transports, énergie, etc.) vise à mettre ces opportunités en lumière, à les rendre plus tangibles et accessibles, et à donner envie de s'imaginer dans ces rôles.\n\n## Public\n\nAdultes et/ou enfants/élèves\n\n## Déroulement\n\n-Usage 1 : en petit groupe de 3 à 4, chacun choisit 3 cartes : 1 qui l'intéresse, 1 qui le met au défi et 1 qu'il n'aime pas. Les participants discutent ensuite de leurs choix en petits groupes. -Usage 2 : chaque participant reçoit 1 carte « métier actuel » et 1 carte « métier émergent ». Il en choisit une et la présente au groupe sous la forme « Une journée dans la vie de... ». Les autres posent des questions, comme dans un mini-entretien d'embauche.\n\n- Durée : 1–2 h\n- Taille du groupe : 2–50\n\n## Compétences\n\naucune compétence requise\n\n## Matériel\n\nJeu complet de 54 cartes\n\n## Consignes\n\n- 2 à 50 personnes\n- 1 à 2 heures",
    "en": "## Presentation\n\nThis carousel showcasing 50 careers of the future from a variety of sectors (food, transportation, energy, etc.) aims to highlight these opportunities, make them seem more tangible and accessible, and inspire people to envision themselves in these roles.\n\n## Audience\n\nAdults and/or children/school students\n\n## How it runs\n\n-Use 1: In a small group of 3–4, each person chooses 3 cards: 1 that interests them, 1 that challenges them, and 1 they dislike. The participants then discuss their choices in small groups. -Use 2: Each participant receives 1 “current job” card and 1 “emerging job” card. They choose one and pitch it to the group as “A day in the life of...”. The others ask questions in a mini job interview.\n\n- Duration: 1–2 h\n- Group size: 2–50\n\n## Skills\n\nno required skills\n\n## Materials\n\nComplete 54-card game\n\n## Guidelines\n\n- 2–50 people\n- 1 to 2 hours"
   },
   "audiences": [
    "jeunes",
    "étudiants",
    "enfants"
   ],
   "topics": [
    "transformative-education",
    "new-economic-models"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://drive.google.com/file/d/1u6Xt2V3cTKaipsffWIBEy8fEBJxr-TIJ/view",
     "title": "drive.google.com/file/d/1u6Xt2V3cTKaipsffWIBEy8fEBJxr-TIJ/view"
    }
   ],
   "publisher": null,
   "uses": [
    "lica"
   ]
  },
  {
   "id": "agora-91",
   "page": 91,
   "source_language": "en",
   "title": {
    "fr": "Marche du Temps Profond (Deep Time Walk)",
    "en": "Deep Time Walk"
   },
   "summary": {
    "fr": "Marche narrative de 4,6 km à travers 4,6 milliards d'années d'histoire de la Terre, avec 22 étapes, des expériences sensorielles et des échanges entre participants.",
    "en": "A 4.6 km storytelling walk through 4.6 billion years of Earth's history, with 22 milestones, sensory experiences and exchanges between participants."
   },
   "description": {
    "fr": "## Présentation\n\nUne marche narrative qui vous fait traverser 4,6 milliards d'années d'histoire de la Terre sur 4,6 km. Cette expérience immersive et ludique vous aide à découvrir les grands événements de l'histoire de la vie sur Terre, à vous ressourcer dans la nature, à partager une expérience collective forte, à réfléchir à notre place sur Terre et à raviver l'envie d'agir pour protéger tous les êtres vivants !\n\n## Public\n\nAdultes et/ou enfants dès 12 ans\n\n## Déroulement\n\n-Une marche de 3 h 30 -22 étapes (la naissance de la Terre, la formation de la Lune, l'apparition des océans, les premières formes de vie, l'évolution pluricellulaire, l'explosion cambrienne, la période jurassique, les extinctions de masse, l'apparition de notre espèce, etc.) -Des expériences sensorielles -Des moments d'interaction entre les participants\n\n- Durée : ≈ 3 h 30\n- Taille du groupe : 6–20\n\n## Compétences\n\nÊtre formé à l'animation de la « Marche du Temps Profond ».\n\n## Matériel\n\nAucun matériel\n\n## Consignes\n\n- 6 à 20 personnes\n- Environ 3 h 30\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Deep Time Walk.",
    "en": "## Presentation\n\nA storytelling walk that takes you through 4.6 billion years of Earth’s history over 4.6 km. This immersive and fun experience aims to help you discover the major events in the history of life on Earth, recharge your batteries in nature, share a powerful collective experience, reflect on our place on Earth, and rekindle a desire to take action to protect all living things!\n\n## Audience\n\nAdults and/or children aged 12 and over\n\n## How it runs\n\n-A 3.5-hour walk -22 milestones (the creation of the Earth, the formation of the Moon, the emergence of the oceans, the first forms of life, multicellular evolution, the Cambrian explosion, the Jurassic period, mass extinctions, the emergence of our species, etc.) -Sensory experiences -Opportunities for participants to interact with one another\n\n- Duration: ≈ 3 h 30\n- Group size: 6–20\n\n## Skills\n\nTo be trained in facilitating the “Marche du Temps Profond.”\n\n## Materials\n\nNo materials\n\n## Guidelines\n\n- 6–20 people\n- About 3h 30m\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Deep Time Walk."
   },
   "audiences": [
    "grand public",
    "jeunes"
   ],
   "topics": [
    "house-of-story",
    "house-of-nature",
    "house-of-movement"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://community.deeptimewalk.org/c/training/french",
     "title": "community.deeptimewalk.org/c/training/french"
    }
   ],
   "publisher": null,
   "uses": [
    "cite"
   ]
  },
  {
   "id": "agora-92",
   "page": 92,
   "source_language": "en",
   "title": {
    "fr": "Travail qui relie",
    "en": "Work That Reconnects"
   },
   "summary": {
    "fr": "Expérience de groupe animée qui aide les participants à vivre les émotions suscitées par la crise environnementale et à transformer l'impuissance en capacité d'agir.",
    "en": "A facilitated group experience that helps participants face the emotions raised by the environmental crisis and turn powerlessness into the ability to act."
   },
   "description": {
    "fr": "## Présentation\n\nUne expérience collective qui permet aux participants de se relier aux émotions suscitées par la crise environnementale, de renforcer leur sentiment d'interdépendance avec tous les êtres vivants et de transformer un sentiment d'impuissance en capacité d'agir.\n\n## Public\n\nAdultes, jeunes, professionnels, militants, citoyens.\n\n## Déroulement\n\nGuidé par un animateur, le groupe suit une spirale en quatre étapes : la gratitude, la reconnaissance de la souffrance du monde, le changement de regard, puis le passage à l'action. Méditations, discussions en binôme, exercices physiques, rituels et espaces de partage sécurisants favorisent l'expression des émotions, l'entraide, le discernement et un engagement concret et durable.\n\n- Durée : 3 h–1 semaine\n- Taille du groupe : 10–15\n\n## Compétences\n\nAnimation de groupe, écoute active, gestion des émotions, approche sans jugement et connaissance de l'écologie profonde.\n\n## Matériel\n\n- Papier et stylos\n- Un paperboard\n- Des objets symboliques et/ou du matériel audio\n\n## Consignes\n\n- 10 à 15 personnes\n- 3 h à 1 semaine",
    "en": "## Presentation\n\nA collective experience that allows participants to connect with the emotions sparked by the environmental crisis, strengthen their sense of interconnectedness with all living things, and transform a sense of powerlessness into the capacity for action.\n\n## Audience\n\nAdults, young people, professionals, activists, citizens.\n\n## How it runs\n\nGuided by a facilitator, the group follows a four-step spiral: gratitude, acknowledging the world’s suffering, shifting one’s perspective, and then taking action. Meditations, pair discussions, physical exercises, rituals, and safe spaces for sharing encourage emotional expression, mutual support, discernment, and concrete, long-term commitment.\n\n- Group size: 10–15\n\n## Skills\n\nGroup facilitation, active listening, emotional management, a nonjudgmental approach, and knowledge of deep ecology.\n\n## Materials\n\n- Paper and pens\n- A flip chart\n- Symbolic objects and/or audio equipment\n\n## Guidelines\n\n- 10–15 people\n- 3h to 1 week"
   },
   "audiences": [
    "grand public",
    "associations"
   ],
   "topics": [
    "house-of-ritual",
    "leadership",
    "hosting-facilitation"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://community.deeptimewalk.org/c/training/french",
     "title": "community.deeptimewalk.org/c/training/french"
    },
    {
     "url": "https://workthatreconnects.org/",
     "title": "workthatreconnects.org"
    }
   ],
   "publisher": "wtr",
   "uses": []
  },
  {
   "id": "agora-94",
   "page": 94,
   "source_language": "en",
   "title": {
    "fr": "Fresque des Nouveaux Récits",
    "en": "New Narratives Mural"
   },
   "summary": {
    "fr": "Atelier collaboratif en deux parties : d'abord une fresque pour comprendre les récits qui façonnent notre société, puis une fiction de design pour imaginer de nouveaux récits compatibles avec les limites planétaires.",
    "en": "A two-part collaborative workshop: first a mural to understand the narratives shaping our society, then design fiction to imagine new narratives compatible with planetary boundaries."
   },
   "description": {
    "fr": "## Présentation\n\nUn projet collaboratif réunissant plusieurs personnes chargées d'imaginer de nouveaux récits, dans le but de façonner un avenir compatible avec les limites planétaires.\n\n## Public\n\nAdultes et professionnels\n\n## Déroulement\n\nPartie 1 (1 h 30) : inspirée de la démarche pédagogique de la « Fresque du Climat », cette partie vise à créer une fresque pour comprendre quels récits façonnent aujourd'hui notre société et en quoi ils sont incompatibles avec la transition écologique. Partie 2 (1 h 30) : inspirée de la méthodologie du Design Fiction, cette partie consiste à imaginer un avenir désirable en concevant et en imaginant de nouveaux récits compatibles avec les limites planétaires.\n\n- Durée : 3–4 h\n- Taille du groupe : 6–15\n\n## Compétences\n\nFormation à l'animation de la fresque ; capacité à expliquer des concepts complexes en termes simples, capacité à mener un atelier et à animer un groupe (gestion du temps, consignes, etc.).\n\n## Matériel\n\n- Cartes de la fresque\n- Feuilles blanches / stylos\n- Minuteur\n\n## Consignes\n\n- 6 à 15 personnes\n- 3 h à 4 h",
    "en": "## Presentation\n\nA collaborative project involving several individuals who are tasked with devising new narratives with the goal of shaping a future that is compatible with planetary boundaries.\n\n## Audience\n\nAdults and professionals\n\n## How it runs\n\nPart 1 (1 hour 30 minutes): Inspired by the “Climate Mural” educational approach, this part aims to create a mural to understand which narratives shape our society today and how they are incompatible with the ecological transition. Part 2 (1 hour 30 minutes): Inspired by the Design Fiction methodology, this part involves envisioning a desirable future by designing and imagining new narratives that are compatible with planetary boundaries.\n\n- Duration: 3–4 h\n- Group size: 6–15\n\n## Skills\n\nTraining in facilitating the mural project; ability to explain complex concepts in simple terms, ability to lead a workshop and facilitate a group (managing time, giving instructions, etc.).\n\n## Materials\n\n- Mural cards\n- White sheets / pens\n- Timer\n\n## Guidelines\n\n- 6–15 people\n- 3h to 4h"
   },
   "audiences": [
    "grand public",
    "entreprises"
   ],
   "topics": [
    "narratives-storytelling",
    "house-of-story"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.fresquedesnouveauxrecits.org",
     "title": "fresquedesnouveauxrecits.org"
    },
    {
     "url": "https://eauxrecits.org",
     "title": "eauxrecits.org"
    }
   ],
   "publisher": "fresque-recits",
   "uses": []
  },
  {
   "id": "agora-95",
   "page": 95,
   "source_language": "en",
   "title": {
    "fr": "Fresque du Climat",
    "en": "Climate Mural"
   },
   "summary": {
    "fr": "Atelier d'équipe de trois heures où les participants relient 42 cartes sur les causes et les conséquences du changement climatique, puis explorent des solutions individuelles et collectives.",
    "en": "A three-hour team workshop where participants link 42 cards on the causes and consequences of climate change, then explore individual and collective solutions."
   },
   "description": {
    "fr": "## Présentation\n\nComprendre les causes et les conséquences du changement climatique, développer une vision systémique et repérer collectivement des pistes d'action concrètes et durables.\n\n## Public\n\nAdultes, adolescents, étudiants, salariés, citoyens.\n\n## Déroulement\n\nEn équipe, les participants relient 42 cartes qui représentent les causes et les conséquences du changement climatique. Ils construisent peu à peu une fresque, la décorent, puis partagent leurs réflexions et leurs ressentis. Une discussion guidée leur permet ensuite d'explorer des solutions et des pistes d'action individuelles et collectives. L'atelier dure environ trois heures et peut se tenir en présentiel ou en ligne.\n\n- Durée : 3–4 h\n- Taille du groupe : 4–14\n\n## Compétences\n\nFormation officielle, animation, écoute active, gestion du temps, culture climatique et développement de l'intelligence collective.\n\n## Matériel\n\n- Un jeu officiel de 42 cartes\n- Un rouleau de papier\n- Feutres, crayons, gommes, ruban adhésif et notes adhésives\n- En ligne : un ordinateur connecté et un outil de collaboration numérique\n\n## Consignes\n\n- 4 à 14 personnes\n- 3 h à 4 h",
    "en": "## Presentation\n\nUnderstand the causes and consequences of climate change, develop a systemic perspective, and collectively identify concrete and sustainable courses of action.\n\n## Audience\n\nAdultes, adolescents, étudiants, salariés, citoyens.\n\n## How it runs\n\nWorking in teams, participants connect 42 cards representing the causes and consequences of climate change. They gradually build a mural, decorate it, and then share their thoughts and feelings. A guided discussion then allows them to explore individual and collective solutions and avenues for action. The workshop lasts about three hours and can be held in person or online.\n\n- Duration: 3–4 h\n- Group size: 4–14\n\n## Skills\n\nFormal training, facilitation, active listening, time management, climate literacy, and fostering collective intelligence.\n\n## Materials\n\n- An official 42-card game\n- A roll of paper\n- Markers, pencils, erasers, tape and sticky notes\n- Online: a connected computer and a digital collaboration tool\n\n## Guidelines\n\n- 4–14 people\n- 3h to 4h"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "étudiants",
    "entreprises"
   ],
   "topics": [
    "transformative-education",
    "complex-systems"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresqueduclimat.org",
     "title": "fresqueduclimat.org"
    }
   ],
   "publisher": "fresque-climat",
   "uses": []
  },
  {
   "id": "agora-96",
   "page": 96,
   "source_language": "en",
   "title": {
    "fr": "Inventons nos vies bas carbone",
    "en": "Inventing Our Low-Carbon Lives"
   },
   "summary": {
    "fr": "Atelier avec des cartes pour comprendre les ordres de grandeur des émissions de carbone, repérer les actions efficaces et concevoir un mode de vie bas carbone désirable.",
    "en": "A card-based workshop to grasp carbon emission orders of magnitude, identify effective actions and design a desirable low-carbon lifestyle."
   },
   "description": {
    "fr": "## Présentation\n\nComprendre les ordres de grandeur des émissions de carbone, repérer les actions efficaces et imaginer des modes de vie simples, désirables, inclusifs et durables.\n\n## Public\n\nAdultes, jeunes, citoyens, salariés, étudiants.\n\n## Déroulement\n\nÀ l'aide de graphiques illustrant les empreintes carbone actuelles et les impacts des activités quotidiennes, les participants comparent des ordres de grandeur, explorent des solutions individuelles et collectives, puis conçoivent un mode de vie bas carbone désirable. Par la discussion, ils repèrent les freins concrets et réalistes, les priorités et les pistes d'action.\n\n- Durée : 2–3 h\n- Taille du groupe : 4–20\n\n## Compétences\n\nConnaissance des enjeux climatiques, animation, écoute active, sens pédagogique, gestion des discussions et maîtrise du guide méthodologique officiel fourni.\n\n## Matériel\n\n- Le jeu de cartes « Inventons nos vies bas carbone »\n- Une grande table ou un pan de mur\n- Une balance ou une ficelle graduée\n- Feutres, notes adhésives et le guide d'animation.\n\n## Consignes\n\n- 4 à 20 personnes\n- 2 h à 3 h",
    "en": "## Presentation\n\nUnderstand the orders of magnitude of carbon emissions, identify effective actions, and envision simple, desirable, inclusive, and sustainable lifestyles.\n\n## Audience\n\nAdults, young people, citizens, employees, students.\n\n## How it runs\n\nUsing visual charts that illustrate current carbon footprints and the impacts of daily activities, participants compare orders of magnitude, explore individual and collective solutions, and then design a desirable low-carbon lifestyle. Through discussion, they identify concrete and realistic barriers, priorities, and avenues for action.\n\n- Duration: 2–3 h\n- Group size: 4–20\n\n## Skills\n\nKnowledge of climate issues, facilitation, active listening, teaching skills, managing discussions, and proficiency in using the official methodological guide provided.\n\n## Materials\n\n- The “Inventing Our Low-Carbon Lives” card game\n- A large table or wall space\n- A scale or graduated string\n- Markers, sticky notes, and the facilitation guide.\n\n## Guidelines\n\n- 4–20 people\n- 2h to 3h"
   },
   "audiences": [
    "grand public",
    "jeunes",
    "entreprises",
    "étudiants"
   ],
   "topics": [
    "transformative-education",
    "narratives-storytelling"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://fresqueduclimat.org",
     "title": "fresqueduclimat.org"
    },
    {
     "url": "https://www.nosviesbascarbone.org/",
     "title": "nosviesbascarbone.org"
    }
   ],
   "publisher": "nvbc",
   "uses": []
  },
  {
   "id": "agora-97",
   "page": 97,
   "source_language": "en",
   "title": {
    "fr": "Repair Café",
    "en": "Repair Café"
   },
   "summary": {
    "fr": "Atelier avec des bénévoles où chacun diagnostique et répare ses objets, pour prolonger leur durée de vie, réduire les déchets et transmettre des savoir-faire pratiques.",
    "en": "A volunteer-assisted workshop where people diagnose and repair their own objects, extending their lifespan, reducing waste and sharing practical skills."
   },
   "description": {
    "fr": "## Présentation\n\nApprendre à diagnostiquer et réparer des objets, prolonger leur durée de vie, réduire les déchets et transmettre des compétences pratiques.\n\n## Public\n\nHabitants, familles, étudiants, bénévoles, salariés.\n\n## Déroulement\n\nLes participants apportent un objet et décrivent le problème à l'accueil. Avec l'aide de réparateurs bénévoles, ils diagnostiquent la panne, démontent l'objet, cherchent une solution et réalisent eux-mêmes la réparation chaque fois que c'est possible. L'atelier favorise l'entraide, le partage de compétences et la sensibilisation au réemploi et à la prévention des déchets.\n\n- Durée : 3 h\n- Taille du groupe : 15 maximum\n\n## Compétences\n\nContact avec le public, évaluation technique, sens pédagogique, patience, respect des règles de sécurité et travail en équipe.\n\n## Matériel\n\n- Un lieu accessible avec plusieurs postes de travail\n- Des outils de diagnostic et de réparation\n- Des équipements de protection\n- Du matériel adapté aux objets reçus.\n\n## Consignes\n\n- 15 personnes maximum\n- 3 h",
    "en": "## Presentation\n\nLearn how to diagnose and repair objects, extend their lifespan, reduce waste, and pass on practical skills.\n\n## Audience\n\nResidents, families, students, volunteers, employees.\n\n## How it runs\n\nParticipants bring an item and describe the problem at the reception desk. With the help of volunteer repairers, they diagnose the problem, take the item apart, look for a solution, and carry out the repair themselves whenever possible. The workshop promotes mutual assistance, the sharing of skills, and awareness of reuse and waste prevention.\n\n- Duration: 3 h\n\n## Skills\n\nInteracting with the public, technical assessment, teaching skills, patience, adherence to safety rules, and teamwork.\n\n## Materials\n\n- An accessible venue with several workstations\n- Diagnostic and repair tools\n- Protective equipment\n- Materials suited to the objects received.\n\n## Guidelines\n\n- 15 people max\n- 3h"
   },
   "audiences": [
    "grand public"
   ],
   "topics": [
    "low-tech",
    "new-gatherings"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "licence",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "repaircafe",
   "uses": [
    "moulins"
   ]
  },
  {
   "id": "agora-99",
   "page": 99,
   "source_language": "en",
   "title": {
    "fr": "EcoMasters : bien trier !",
    "en": "EcoMasters: Sort It Right!"
   },
   "summary": {
    "fr": "Jeu de tri de cartes où joueurs ou équipes placent des déchets du quotidien dans la bonne destination : recyclage, réemploi, compostage ou déchets mixtes.",
    "en": "A card-sorting game in which players or teams place everyday waste items into the right destination: recycling, reuse, composting or mixed waste."
   },
   "description": {
    "fr": "## Présentation\n\nLes joueurs, seuls ou en équipe, doivent placer des cartes représentant différents matériaux et objets dans la bonne destination : recyclage / réemploi / compostage / bac vert (déchets mixtes)\n\n## Public\n\nAdolescents de 11 à 16 ans, groupes de jeunes, étudiants et adultes\n\n## Déroulement\n\nL'activité se déroule en groupe ou individuellement et repose sur la participation active des joueurs. Pour commencer, l'animateur présente brièvement les quatre destinations finales des matériaux (recyclage, réemploi, compostage, bac vert) et explique les règles de base du jeu. Ensuite, les participants choisissent la couleur de leur équipe et trient les cartes (qui représentent divers déchets ménagers du quotidien) vers la bonne destination. Une fois le tri terminé, les réponses sont passées en revue, les cartes correctes sont comptées et une brève discussion de retour porte sur la bonne gestion des déchets. Comme chaque équipe a 10 cartes, un score de 0 à 10 est calculé en soustrayant les erreurs.\n\n- Durée : 30–40 min\n- Taille du groupe : 2–7 joueurs ou équipes\n\n## Compétences\n\nL'animateur du jeu doit posséder des connaissances de base en éducation à l'environnement et en gestion des déchets, ainsi que des compétences en communication, en animation de groupe et en coordination d'activités participatives. Il doit aussi savoir encourager la coopération, la discussion et la participation active de tous les joueurs.\n\n## Matériel\n\n- Des boîtes\n- Les cartes de Games-DIADYMA\n\n## Consignes\n\n- 2 à 7 joueurs ou groupes\n- 30 à 40 minutes",
    "en": "## Presentation\n\nPlayers, individually or in teams, are asked to place cards featuring different materials and objects into the correct destination : Recycling / Reuse /Composting / Green Bin (Mixed Waste)\n\n## Audience\n\nTeenagers 11-16, youth groups, university students and adults\n\n## How it runs\n\nThe activity is implemented at a group or individual level and is based on the active participation of the players. Initially, the coordinator briefly presents the four final destinations of the materials (Recycling, Reuse, Composting, Green Bin) and explains the basic rules of the game. Subsequently, participants choose their team color and are asked to sort the cards (which depict various everyday household wastes) into the correct destination. Upon completion of the process, a review of the answers is conducted, followed by a count of the correct cards and a brief feedback discussion regarding proper waste management practices. Given that each team has 10 cards, a score from 0-10 is calculated by subtracting the errors.\n\n- Duration: 30–40 min\n\n## Skills\n\nThe game coordinator needs to possess basic knowledge of environmental education and waste management, as well as skills in communication, group animation, and coordinating participatory activities. At the same time, it is important that they are able to encourage cooperation, discussion, and the active participation of all players.\n\n## Materials\n\n- Boxes\n- Cards from Games-DIADYMA\n\n## Guidelines\n\n- 2-7 players or groups\n- 30 to 40 minutes"
   },
   "audiences": [
    "jeunes",
    "étudiants"
   ],
   "topics": [
    "transformative-education",
    "low-tech"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "diadyma",
   "uses": []
  },
  {
   "id": "agora-100",
   "page": 100,
   "source_language": "en",
   "title": {
    "fr": "Eco Snake (serpents et échelles géant)",
    "en": "Eco Snake"
   },
   "summary": {
    "fr": "Jeu de l'oie à échelles et serpents géant, aux thèmes environnementaux, avec des pions en forme de poubelles, pour apprendre le recyclage, la prévention des déchets et les gestes durables par le mouvement, les questions et la discussion.",
    "en": "A giant environmental Snakes and Ladders game with bin-shaped pieces, teaching recycling, waste prevention and sustainable habits through movement, questions and discussion."
   },
   "description": {
    "fr": "## Présentation\n\n-Acquérir des connaissances par l'expérience sur le recyclage et la bonne gestion des déchets ; -Reconnaître ce qui est recyclé, ce qui est réemployé et ce qui est jeté ; -Comprendre les principes de base de la prévention des déchets et de l'économie circulaire ; -Développer la responsabilité environnementale et la conscience écologique ; -Renforcer la coopération, le travail d'équipe et la communication ; -Apprendre activement par le mouvement et le jeu dans un espace physique ; -Cultiver l'esprit critique grâce aux questions et aux retours immédiats.\n\n## Public\n\nÉlèves du primaire, organismes éducatifs et établissements scolaires, CEES, groupes familiaux ou intergénérationnels lors d'événements et de festivals.\n\n## Déroulement\n\nLes participants jouent à un jeu de serpents et échelles géant sur le thème de l'environnement, avec des pions en forme de poubelles et un grand dé. Les joueurs avancent sur le plateau et lisent des questions et des affirmations sur l'environnement à chaque étape. Lorsque des notions inconnues apparaissent, l'animateur donne de courtes explications et des exemples concrets. Les échelles récompensent les comportements durables, tandis que les serpents représentent les pratiques non durables et les reculs. L'activité se termine par une discussion de réflexion qui relie les messages du jeu au recyclage, à la durabilité et à l'action au quotidien.\n\n- Durée : 30–40 min\n- Taille du groupe : 6 et plus\n\n## Compétences\n\nL'animateur doit avoir des connaissances de base en éducation à l'environnement, en recyclage et en gestion des déchets, ainsi que de solides compétences en communication et en animation de groupe. Il doit savoir mener des activités dans des cadres dynamiques, en intérieur ou en extérieur, et adapter le jeu à différentes tranches d'âge. Une bonne gestion du temps et la capacité à favoriser la participation, la coopération et un climat d'apprentissage positif sont également essentielles.\n\n## Matériel\n\nLe matériel de jeu de Games-DIADYMA\n\n## Consignes\n\n- Au moins 6 personnes, voire de plus grands groupes\n- 30 à 40 minutes",
    "en": "## Presentation\n\n-Gain experiential knowledge regarding recycling and proper waste management; -Recognize what is recycled, what is reused, and what is discarded; -Understand the basic principles of waste prevention and circular economy; -Develop environmental responsibility and ecological consciousness; -Enhance cooperation, teamwork, and communication; -Engage in active learning through movement and play in a physical space; -Cultivate critical thinking through questions and immediate feedback.\n\n## Audience\n\nPrimary School students, Educational organizations and school units, CEES, Family or intergenerational groups at events and festivals.\n\n## How it runs\n\nParticipants play a giant environmental Snakes and Ladders game using bin-shaped pieces and a large die. Players move across the board, reading environmental questions and statements at each stop. When unfamiliar concepts arise, the facilitator provides short explanations and real-life examples. Ladders reward sustainable behaviors, while snakes represent unsustainable practices and setbacks. The activity concludes with a reflection discussion linking the game’s messages to recycling, sustainability, and everyday action.\n\n- Duration: 30–40 min\n\n## Skills\n\nThe facilitator should have basic knowledge of environmental education, recycling, and waste management, along with strong communication and group facilitation skills. They should be able to manage activities in dynamic indoor or outdoor settings and adapt the game to different age groups. Effective time management and the ability to foster participation, cooperation, and a positive learning environment are also essential.\n\n## Materials\n\nGame materials from Games-DIADYMA\n\n## Guidelines\n\n- At least 6 people or event larger groups\n- 30 to 40 minutes"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "transformative-education",
    "low-tech"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "diadyma",
   "uses": []
  },
  {
   "id": "agora-101",
   "page": 101,
   "source_language": "en",
   "title": {
    "fr": "Circular Minds : déchet ou ressource ?",
    "en": "Circular Minds: Waste or Resource?"
   },
   "summary": {
    "fr": "Activité qui développe la pensée circulaire : les participants distinguent déchet et ressource, comprennent que la prévention passe avant le recyclage et explorent le réemploi créatif.",
    "en": "An activity that builds circular thinking: participants distinguish waste from resources, see prevention as more important than recycling, and explore creative reuse."
   },
   "description": {
    "fr": "## Présentation\n\nL'objectif principal est de cultiver la « pensée circulaire » et la réflexion. Les participants apprennent à distinguer déchet et ressource, comprennent que la prévention passe avant le recyclage et reconnaissent le réemploi créatif (upcycling) comme un état d'esprit, et pas seulement comme une simple construction.\n\n## Public\n\nÉlèves, éducateurs et citoyens qui souhaitent réduire leur empreinte environnementale.\n\n## Déroulement\n\nLes participants analysent un objet du quotidien, cherchent des façons créatives de le réutiliser et repèrent les besoins auxquels ces nouveaux usages répondent. Ils réfléchissent ensuite à la façon d'appliquer leurs idées à l'échelle de la communauté. L'activité se termine par une réflexion et un engagement personnel pour réduire les déchets et promouvoir des habitudes durables.\n\n- Durée : 30–45 min\n- Taille du groupe : 6 par groupe\n\n## Compétences\n\nConnaissances de base en gestion des déchets, compétences d'animation de discussion et encouragement de la pensée créative.\n\n## Matériel\n\nLe matériel de jeu de Games-DIADYMA\n\n## Consignes\n\n- 6 personnes par groupe\n- 30 à 45 minutes",
    "en": "## Presentation\n\nThe primary goal is to cultivate \"circular thinking\" and reflection. Participants learn to distinguish between waste and resources, understand that prevention takes precedence over recycling, and recognize creative reuse (upcycling) as a mindset rather than just a simple construction.\n\n## Audience\n\nStudents, educators, and citizens who wish to reduce their environmental footprint.\n\n## How it runs\n\nParticipants analyze an everyday object, explore creative ways to reuse it, and identify the needs these new uses address. They then consider how their ideas could be applied at a broader community level. The activity concludes with reflection and personal commitment to reducing waste and promoting sustainable habits.\n\n- Duration: 30–45 min\n\n## Skills\n\nBasic waste management knowledge, discussion facilitation skills, and encouragement of creative thinking.\n\n## Materials\n\nGame materials from Games-DIADYMA\n\n## Guidelines\n\n- 6 people per group\n- 30 to 45 minutes"
   },
   "audiences": [
    "étudiants",
    "enseignants",
    "grand public"
   ],
   "topics": [
    "new-economic-models",
    "low-tech"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "diadyma",
   "uses": []
  },
  {
   "id": "agora-102",
   "page": 102,
   "source_language": "en",
   "title": {
    "fr": "De la graine à l'assiette : un potager à l'école",
    "en": "From Seed to Table: A School Garden Journey"
   },
   "summary": {
    "fr": "Projet sur une année scolaire qui transforme une partie de la cour en potager et en jardin d'aromatiques, en reliant le jardinage aux matières scolaires, au travail d'équipe et à la durabilité.",
    "en": "A school-year project turning part of the school yard into a vegetable and herb garden, linking gardening to the curriculum and to teamwork and sustainability."
   },
   "description": {
    "fr": "## Présentation\n\nLe projet consiste à transformer une partie de la cour de l'école en potager et en jardin d'aromatiques, grâce à la collaboration entre l'école, les parents et les autorités locales. Il intègre le jardinage à plusieurs matières du programme et aide les élèves à découvrir les cultures de saison, les cycles de croissance des plantes et les pratiques agricoles durables. Par des activités pratiques, les élèves développent des compétences de jardinage ainsi que le travail d'équipe, la résolution de problèmes et le sens des responsabilités partagées, tout en contribuant à des Objectifs de développement durable clés liés à la santé, à l'éducation, à la durabilité et aux partenariats locaux.\n\n## Public\n\nÉlèves du primaire\n\n## Déroulement\n\nLe projet comprend des activités de cohésion d'équipe et une introduction aux notions clés du jardinage : cycles de vie des plantes, types de sols, compostage, saisonnalité, systèmes alimentaires locaux et mondiaux. Les élèves visitent un jardin familial et une ferme organisée pour observer et documenter les bonnes pratiques, puis préparent le sol, plantent, arrosent, suivent la croissance, récoltent et cuisinent les produits. Le processus se termine par la participation à des événements de diffusion et par une réflexion, qui débouche sur des recommandations pour de futurs projets de jardinage.\n\n- Durée : 1 année scolaire\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nCompétences de base en jardinage, connaissance de la saisonnalité des aromatiques et des légumes, capacité à coordonner un groupe, coopération, résolution de problèmes\n\n## Matériel\n\n- Un terrain\n- Des outils de jardinage de base\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- Une année scolaire",
    "en": "## Presentation\n\nThe project involves transforming part of the school yard into a vegetable and herb garden through collaboration between the school, parents, and local authorities. It integrates gardening with multiple curriculum subjects, helping students learn about seasonal crops, plant growth cycles, and sustainable agricultural practices. Through hands-on activities, pupils develop gardening skills as well as teamwork, problem-solving, and shared responsibility, while also contributing to key Sustainable Development Goals related to health, education, sustainability, and community partnerships.\n\n## Audience\n\nPrimary School Pupils\n\n## How it runs\n\nThe project includes team-building activities and an introduction to key gardening concepts such as plant life cycles, soil types, composting, seasonality, and local and global food systems. Students visit a home garden and an organised farm to observe and document good practices, then prepare the soil, plant, water, monitor growth, harvest, and cook produce. The process concludes with participation in dissemination events and reflection, leading to recommendations for future gardening projects.\n\n## Skills\n\nBasic gardening skills, Knowledge about seasonality of herbs and vegetables, group coordination skills, cooperation Problem-solving skills\n\n## Materials\n\n- A piece of land\n- Basic gardening tools\n\n## Guidelines\n\n- Up to 25 people\n- A school year"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "new-agriculture",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "lieu",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://blogs.sch.gr/dimlefko/category/scholikos-lachanokipos",
     "title": "blogs.sch.gr/dimlefko/category/scholikos-lachanokipos"
    }
   ],
   "publisher": "lefkopigi",
   "uses": []
  },
  {
   "id": "agora-103",
   "page": 103,
   "source_language": "en",
   "title": {
    "fr": "Les jeux traditionnels de Lefkopigi, interprètes du changement climatique",
    "en": "The Traditional Games of Lefkopigi as Interpreters of Climate Change"
   },
   "summary": {
    "fr": "Projet scolaire où les élèves étudient les jeux traditionnels locaux en interrogeant des aînés et explorent en quoi ils reflètent la durabilité et des modes de vie peu producteurs de déchets.",
    "en": "A school project in which pupils research traditional local games through interviews with elders and explore how they reflect sustainability and low-waste lifestyles."
   },
   "description": {
    "fr": "## Présentation\n\nCe projet amène les élèves à rechercher et à documenter les jeux traditionnels de leur communauté locale, tout en explorant leur lien avec la durabilité et l'adaptation au changement climatique. Par des entretiens avec des membres plus âgés de la communauté, la pratique des jeux et des activités de réflexion, les participants examinent comment les pratiques traditionnelles favorisaient la préservation des ressources, le réemploi et des modes de vie produisant peu de déchets. Le projet développe la conscience du patrimoine culturel, l'apprentissage intergénérationnel, la responsabilité environnementale et des attitudes et comportements durables.\n\n## Public\n\nÉlèves du primaire\n\n## Déroulement\n\nLe projet associe des activités de sensibilisation à l'environnement avec CluBe (Cluster de la bioéconomie et de l'environnement de Macédoine-Occidentale), la recherche et l'apprentissage par l'expérience. Les élèves explorent les jeux traditionnels et les pratiques de durabilité, apprennent les bases de la recherche et de la technique d'entretien, recueillent des informations auprès de membres plus âgés de la communauté et présentent leurs conclusions. En jouant à ces jeux et en réfléchissant à leurs aspects environnementaux, les participants repèrent des pratiques durables et partagent leurs résultats lors d'événements de diffusion.\n\n- Durée : 1 année scolaire\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nConnaissances de base sur les enjeux environnementaux et la durabilité ; Capacité à travailler en groupe ; Gestion d'activités éducatives ; Capacité à interpréter les actions quotidiennes individuelles dans le cadre de la durabilité environnementale.\n\n## Matériel\n\n- Une vidéo sur des jeux traditionnels choisis, joués dans la cour de l'école\n- Documentation photographique\n- Transcriptions des entretiens, articles sur le site web de l'école.\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- Une année scolaire",
    "en": "## Presentation\n\nThis project engages students in researching and documenting traditional games from their local community while exploring their connection to sustainability and climate change adaptation. Through interviews with older community members, practical game-playing, and reflection activities, participants examine how traditional practices promoted resource conservation, reuse, and low-waste lifestyles. The project fosters cultural heritage awareness, intergenerational learning, environmental responsibility, and the development of sustainable attitudes and behaviours.\n\n## Audience\n\nPrimary School Pupils\n\n## How it runs\n\nThe project combines environmental awareness activities with CluBe (Cluster of Bioeconomy & Environment of Western Macedonia), research, and experiential learning. Students explore traditional games and sustainability practices, learn basic research and interviewing techniques, collect information from older community members, and present their findings. Through playing the games and reflecting on their environmental aspects, participants identify sustainable practices and share their results through dissemination events.\n\n## Skills\n\nBasic knowledge of environmental issues and issues on sustainability ; Ability to work as members of a group ; Educational activity management ; Ability to interpret individual everyday actions within the framework of environmental sustainability.\n\n## Materials\n\n- Video on selected traditional games played in the school yard\n- Photographic documentation\n- Transcriptions of interviews, entries on the school website.\n\n## Guidelines\n\n- Up to 25 people\n- A school year"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "house-of-story",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://blogs.sch.gr/dimlefko/2026/06/04/paroysiasi-ekpaideytikoy-programmatos",
     "title": "blogs.sch.gr/dimlefko/2026/06/04/paroysiasi-ekpaideytikoy-programmatos"
    }
   ],
   "publisher": "lefkopigi",
   "uses": [
    "clube"
   ]
  },
  {
   "id": "agora-105",
   "page": 105,
   "source_language": "en",
   "title": {
    "fr": "Mindfulness for YOU(th)",
    "en": "Mindfulness for YOU(th)"
   },
   "summary": {
    "fr": "Échange de jeunes Erasmus+ mené par GO Alive, qui utilise l'éducation non formelle pour développer le bien-être, la résilience émotionnelle, la gestion du stress et la compréhension interculturelle des jeunes.",
    "en": "An Erasmus+ Youth Exchange run by GO Alive that uses non-formal education to build young people's wellbeing, emotional resilience, stress management and intercultural understanding."
   },
   "description": {
    "fr": "## Présentation\n\n« Mindfulness for YOU(th) » est un échange de jeunes Erasmus+ mené par GO Alive, centré sur le bien-être des jeunes, la pleine conscience, la résilience émotionnelle et le développement personnel par des méthodes d'éducation non formelle. Le projet visait à aider les jeunes à développer la connaissance de soi, l'intelligence émotionnelle, la gestion du stress, la compréhension interculturelle et la participation active grâce à des activités d'apprentissage par l'expérience. La méthodologie associait pratiques de pleine conscience, séances de réflexion, apprentissage en plein air, travail d'équipe et échange interculturel afin de créer un environnement d'apprentissage sûr et inclusif.\n\n## Public\n\nJeunes participant à des activités de jeunesse Erasmus+, animateurs de jeunesse, facilitateurs et jeunes intéressés par le bien-être, la pleine conscience, le développement personnel et l'éducation non formelle\n\n## Déroulement\n\nLe programme associe activités de cohésion d'équipe, de pleine conscience et d'apprentissage par l'expérience pour favoriser la connaissance de soi, l'expression des émotions et le développement personnel. Par des discussions de groupe, des échanges interculturels et des défis collaboratifs, les participants renforcent leurs compétences de communication, de coopération et leurs compétences sociales. L'expérience se termine par des séances de réflexion et d'évaluation, suivies d'une présentation des acquis et de la démarche Youthpass.\n\n- Durée : plusieurs jours\n- Taille du groupe : groupe\n\n## Compétences\n\nL'animateur doit avoir des compétences en éducation non formelle, en gestion de groupe et en mobilisation des jeunes. Il est important qu'il connaisse la pleine conscience, les pratiques de bien-être, la communication interculturelle et l'inclusion, et qu'il sache créer un environnement d'apprentissage sûr et bienveillant. Une expérience des méthodes d'apprentissage par l'expérience et des processus de réflexion est également recommandée.\n\n## Matériel\n\n- Matériel d'atelier et plans d'activités\n- Exercices de réflexion et de pleine conscience\n- Supports de diffusion et articles sur le projet\n- Documentation photographique et supports de communication liés à l'échange de jeunes\n\n## Consignes\n\n- En groupe\n- Sur plusieurs jours",
    "en": "## Presentation\n\n“Mindfulness for YOU(th)” is an Erasmus+ Youth Exchange implemented by GO Alive focusing on youth wellbeing, mindfulness, emotional resilience, and personal development through non-formal education methods. The project aimed to support young people in developing self-awareness, emotional intelligence, stress-management skills, intercultural understanding, and active participation through experiential learning activities. The methodology combined mindfulness practices, reflection sessions, outdoor learning, teamwork, and intercultural exchange in order to create a safe and inclusive learning environment.\n\n## Audience\n\nYoung people participating in Erasmus+ youth activities, youth workers, facilitators, and young people interested in wellbeing, mindfulness, personal development, and non-formal education\n\n## How it runs\n\nThe programme combines team-building, mindfulness, and experiential learning activities to promote self-awareness, emotional expression, and personal development. Through group discussions, intercultural exchange, and collaborative challenges, participants strengthen communication, cooperation, and social skills. The experience concludes with reflection and evaluation sessions, followed by a presentation of learning outcomes and the Youthpass process.\n\n## Skills\n\nThe facilitator should have skills in non-formal education, group management, and youth engagement. Knowledge of mindfulness, wellbeing practices, intercultural communication, and inclusion is important, along with the ability to create a safe and supportive learning environment. Experience in experiential learning methods and reflection processes is also recommended.\n\n## Materials\n\n- Workshop materials and activity plans\n- Reflection and mindfulness exercises\n- Dissemination materials and project articles\n- Photo documentation and communication materials related to the Youth Exchange\n\n## Guidelines\n\n- Group based\n- Multi-day"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "healthcare",
    "leadership"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://goalive.eu/el/mindfulness-for-youth",
     "title": "goalive.eu/el/mindfulness-for-youth"
    }
   ],
   "publisher": "goalive",
   "uses": []
  },
  {
   "id": "agora-106",
   "page": 106,
   "source_language": "en",
   "title": {
    "fr": "GREEN Out of the BOX",
    "en": "GREEN Out of the BOX"
   },
   "summary": {
    "fr": "Initiative d'éducation à l'environnement de GO Alive dans le cadre d'EUTeens4Green, avec des « défis verts » ludiques transmis d'école en école pour développer des comportements durables.",
    "en": "An environmental education initiative by GO Alive within EUTeens4Green, using gamified \"green challenges\" passed from school to school to build sustainable behavior."
   },
   "description": {
    "fr": "## Présentation\n\n« GREEN Out of the BOX » est une initiative d'éducation à l'environnement et d'apprentissage non formel menée par GO Alive dans le cadre du programme européen EUTeens4Green. Le projet vise à renforcer la sensibilisation à l'environnement, l'esprit critique, l'action collective et les comportements durables par des activités participatives fondées sur l'expérience. Grâce à des méthodes de ludification et au cadre européen GreenComp, le programme encourage les jeunes à s'engager activement face aux défis environnementaux locaux et à faire partie de la solution.\n\n## Public\n\nÉlèves du secondaire et enseignants\n\n## Déroulement\n\n-Présentation du programme et des notions de durabilité -Ateliers interactifs et activités d'apprentissage non formel -Réalisation de « défis verts » environnementaux par chaque école ou groupe -Création d'un nouveau défi pour l'école participante suivante -Transmission de la « Green Box » à la communauté participante suivante -Présentation finale et diffusion des résultats et des bonnes pratiques\n\n- Durée : 2 semaines\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nCompétences en éducation non formelle et en animation ; Connaissances de base en éducation à l'environnement et en durabilité ; Compétences en coordination de groupe et en mobilisation des jeunes ; Expérience des méthodes d'apprentissage par l'expérience et participatives.\n\n## Matériel\n\n- Supports d'information sur le programme\n- Défis verts et descriptions d'activités\n- Ateliers et activités éducatives fondés sur GreenComp\n- Présentations et documentation photographique des activités\n- Articles et supports de diffusion liés au projet\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- 2 semaines",
    "en": "## Presentation\n\n“GREEN Out of the BOX” is an environmental education and non-formal learning initiative implemented by GO Alive within the framework of the European programme EUTeens4Green. The project aims to strengthen environmental awareness, critical thinking, collective action, and sustainable behaviour through experiential and participatory activities. Using gamification methods and the European GreenComp framework, the programme encourages young people to actively engage with local environmental challenges and become part of the solution.\n\n## Audience\n\nSecondary school students and teachers\n\n## How it runs\n\n-Introduction to the programme and sustainability concepts -Interactive workshops and non-formal learning activities -Implementation of environmental “green challenges” by each school or group -Creation of a new challenge for the next participating school -Transfer of the “Green Box” to the following participant community -Final presentation and dissemination of results and good practices\n\n## Skills\n\nNon-formal education and facilitation skills ; Basic knowledge of environmental education and sustainability ; Group coordination and youth engagement skills ; Experience with experiential and participatory learning methods.\n\n## Materials\n\n- Programme information materials\n- Green challenges and activity descriptions\n- GreenComp-based workshops and educational activities\n- Presentations and photo documentation from the activities\n- Articles and dissemination materials related to the project\n\n## Guidelines\n\n- Up to 25 people\n- 2 weeks"
   },
   "audiences": [
    "jeunes",
    "enseignants"
   ],
   "topics": [
    "transformative-education",
    "new-gatherings"
   ],
   "facets": [
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://goalive.eu/green-out-of-the-box",
     "title": "goalive.eu/green-out-of-the-box"
    },
    {
     "url": "https://goalive.eu/the-first-implementation-and-current-challenge-of-green-out-of-the-box-in-kozani",
     "title": "goalive.eu/the-first-implementation-and-current-challenge-of-green-out-of-the-box-in-kozani"
    }
   ],
   "publisher": "goalive",
   "uses": []
  },
  {
   "id": "agora-107",
   "page": 107,
   "source_language": "en",
   "title": {
    "fr": "Quiz de connaissances environnementales",
    "en": "Environmental Knowledge Quiz"
   },
   "summary": {
    "fr": "Quiz interactif par équipes sur le changement climatique, la biodiversité, la durabilité et les impacts humains, qui renforce les connaissances environnementales et l'esprit critique par la discussion.",
    "en": "An interactive team quiz on climate change, biodiversity, sustainability and human impacts, building environmental knowledge and critical thinking through discussion."
   },
   "description": {
    "fr": "## Présentation\n\nUn quiz interactif par équipes qui aide les participants à explorer des sujets environnementaux comme le changement climatique, la biodiversité, la durabilité et les impacts de l'humain sur l'environnement. Grâce à l'apprentissage collaboratif et à la discussion, les participants renforcent leurs connaissances environnementales, leur esprit critique et leur sensibilisation à l'environnement.\n\n## Public\n\nAdapté aux élèves de fin de primaire (CM1-CM2), aux élèves du secondaire, aux groupes de jeunes, aux éducateurs, aux centres d'éducation à l'environnement, aux ONG, aux municipalités et aux associations locales, avec une adaptation appropriée à la tranche d'âge.\n\n## Déroulement\n\n-Préparer le lieu et le matériel technique. -Présenter les objectifs du quiz, les règles et les thèmes environnementaux. -Répartir les participants en équipes. -Les équipes répondent à des questions environnementales à choix multiples et discutent de leurs réponses. -Les scores sont enregistrés et l'équipe gagnante est annoncée. -Conclure par une courte réflexion sur les enjeux environnementaux explorés pendant l'activité.\n\n- Durée : 1–2 h\n- Taille du groupe : jusqu'à 50\n\n## Compétences\n\n-Connaissances de base sur les enjeux environnementaux et la durabilité -Compétences en communication et en animation de groupe -Expérience de coordination d'activités éducatives participatives\n\n## Matériel\n\n- Présentation du quiz (PowerPoint ou PDF)\n- Projecteur et écran ou mur de projection\n- Papier et stylos pour noter les réponses\n\n## Consignes\n\n- Jusqu'à 50 personnes\n- 1 à 2 h",
    "en": "## Presentation\n\nAn interactive team-based quiz that helps participants explore environmental topics such as climate change, biodiversity, sustainability, and human impacts on the environment. Through collaborative learning and discussion, participants strengthen their environmental knowledge, critical thinking, and environmental awareness.\n\n## Audience\n\nSuitable for upper primary school students (Grades 5–6), secondary school students, youth groups, educators, environmental education centres, NGOs, municipalities, and community organisations, with appropriate adaptation to the age group.\n\n## How it runs\n\n-Prepare the venue and technical equipment. -Introduce the quiz objectives, rules, and environmental themes. -Divide participants into teams. -Teams answer multiple-choice environmental questions and discuss their responses. -Scores are recorded and the winning team is announced. -Conclude with a short reflection on the environmental issues explored during the activity.\n\n- Duration: 1–2 h\n\n## Skills\n\n-Basic knowledge of environmental issues and sustainability -Communication and group facilitation skills -Experience in coordinating participatory educational activities\n\n## Materials\n\n- Quizz presentation (PowerPoint or PDF)\n- Projector and projection screen/wall\n- Paper and pens for recording answers\n\n## Guidelines\n\n- Up to 50 people\n- 1-2 h"
   },
   "audiences": [
    "enfants",
    "jeunes",
    "enseignants",
    "collectivités"
   ],
   "topics": [
    "transformative-education"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-108",
   "page": 108,
   "source_language": "en",
   "title": {
    "fr": "Voyageurs ailés : menaces pendant la migration des oiseaux",
    "en": "Winged Travellers: Threats and Dangers During Bird Migration"
   },
   "summary": {
    "fr": "Jeu de rôle en plein air qui simule la migration des oiseaux, où les joueurs incarnent des oiseaux ou des dangers pour comprendre les menaces qui pèsent sur les oiseaux migrateurs et comment les protéger.",
    "en": "An outdoor role-playing game simulating bird migration, where players act as birds or hazards to understand the threats migratory birds face and how to protect them."
   },
   "description": {
    "fr": "## Présentation\n\nCe jeu d'éducation à l'environnement en plein air aide les participants à comprendre les principales menaces qui pèsent sur les oiseaux migrateurs pendant leurs longs voyages et à explorer des moyens de les protéger. Par la participation active et le travail d'équipe, les apprenants développent la sensibilisation à l'environnement, l'esprit critique, la coopération et le sens des responsabilités envers la biodiversité et la protection de la nature.\n\n## Public\n\nÉlèves de maternelle, de primaire et de collège, groupes de jeunes, centres d'éducation à l'environnement, ONG, municipalités et autres organisations menant des activités d'éducation à l'environnement, avec une adaptation appropriée à la tranche d'âge.\n\n## Déroulement\n\nLes participants prennent part à un jeu de rôle en plein air qui simule le voyage migratoire des oiseaux. Après une brève introduction à la migration des oiseaux et aux menaces auxquelles ils font face, les joueurs incarnent soit des oiseaux migrateurs, soit des dangers environnementaux. Les oiseaux tentent de terminer leur voyage en collectant des jetons colorés dans différentes zones tout en évitant les menaces. L'activité se termine par une discussion de réflexion sur la préservation de la biodiversité, les oiseaux migrateurs et l'impact des activités humaines sur la faune.\n\n- Durée : 15–20 min\n- Taille du groupe : 10–50\n\n## Compétences\n\nconnaissances de base sur la biodiversité, les oiseaux migrateurs et l'éducation à l'environnement compétences d'animation de groupe et de communication expérience de la coordination d'activités en plein air capacité à adapter le jeu selon l'âge des participants, la taille du groupe et les besoins d'apprentissage.\n\n## Matériel\n\n- Un sac à dos\n- 3 cordes (environ 10 à 15 m chacune)\n- Des jetons en papier coloré (trois couleurs différentes)\n- Un sifflet\n\n## Consignes\n\n- 10 à 50 personnes\n- 15 à 20 minutes",
    "en": "## Presentation\n\nThis outdoor environmental education game helps participants understand the major threats faced by migratory birds during their long journeys and explore ways to protect them. Through active participation and teamwork, learners develop environmental awareness, critical thinking, cooperation skills, and a sense of responsibility towards biodiversity and nature conservation.\n\n## Audience\n\nKindergarten, primary and lower secondary school students, youth groups, environmental education centres, NGOs, municipalities, and other organisations involved in environmental education activities, with appropriate adaptation to the age group.\n\n## How it runs\n\nParticipants take part in an outdoor role-playing game that simulates the migration journey of birds. After a brief introduction to bird migration and the threats birds face, players act either as migratory birds or as environmental hazards. The birds attempt to complete their journey by collecting coloured tokens from different zones while avoiding the threats. The activity concludes with a reflection discussion on biodiversity conservation, migratory birds, and the impact of human activities on wildlife.\n\n- Duration: 15–20 min\n- Group size: 10–50\n\n## Skills\n\nbasic knowledge of biodiversity, migratory birds, and environmental education group facilitation and communication skills experience in coordinating outdoor activities ability to adapt the game according to participants’ age, group size, and learning needs.\n\n## Materials\n\n- Backpack\n- 3 ropes (approximately 10–15 m each)\n- Coloured paper tokens (three different colour)\n- Whistle\n\n## Guidelines\n\n- 10 to 50 people\n- 15 to 20 minutes"
   },
   "audiences": [
    "enfants",
    "jeunes"
   ],
   "topics": [
    "house-of-nature",
    "house-of-movement"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-109",
   "page": 109,
   "source_language": "en",
   "title": {
    "fr": "Kit d'analyse de l'eau VISOCOLOR",
    "en": "VISOCOLOR Water Analysis Kit"
   },
   "summary": {
    "fr": "Les élèves utilisent des réactifs chimiques sur des échantillons d'eau de rivière pour détecter phosphates, nitrates et autres sels dissous, et apprennent comment on évalue la qualité de l'eau.",
    "en": "Students use chemical reagents on river water samples to detect phosphates, nitrates and other dissolved salts and learn how water quality is assessed."
   },
   "description": {
    "fr": "## Présentation\n\nLes élèves mènent des expériences avec des réactifs chimiques pour détecter les phosphates, les nitrates et d'autres sels dissous dans l'eau de rivière. Par l'investigation pratique, ils comprennent comment on évalue la qualité de l'eau et quels facteurs environnementaux touchent les écosystèmes d'eau douce.\n\n## Public\n\nÉlèves du secondaire\n\n## Déroulement\n\nIntroduction aux types de sels et de substances que l'on trouve couramment dans l'eau. Prélèvement d'eau de rivière sur le terrain dans la région de Florina. Test de la qualité de l'eau avec les réactifs VISOCOLOR. Interprétation et discussion des résultats.\n\n- Durée : 2 h\n- Taille du groupe : groupes de 3–4\n\n## Compétences\n\nL'animateur doit connaître les procédures d'analyse de la qualité de l'eau et savoir guider les élèves dans l'utilisation du kit VISOCOLOR selon les instructions du fabricant.\n\n## Matériel\n\n- Présentation PowerPoint\n- Kit d'analyse de l'eau VISOCOLOR contenant les réactifs et le matériel de test (coût approximatif : 170 €)\n\n## Consignes\n\n- Activité en groupe (3 à 4 personnes par groupe)\n- 2 heures",
    "en": "## Presentation\n\nStudents conduct experiments using chemical reagents to detect phosphates, nitrates, and other dissolved salts in river water. Through hands-on investigation, they develop an understanding of water quality assessment and the environmental factors affecting freshwater ecosystems.\n\n## Audience\n\nSecondary school students\n\n## How it runs\n\nIntroduction to the types of salts and substances commonly found in water. Field sampling of river water in the Florina area. Water quality testing using the VISOCOLOR reagents. Interpretation and discussion of the results.\n\n- Duration: 2 h\n\n## Skills\n\nThe facilitator should be familiar with water quality analysis procedures and able to guide students in using the VISOCOLOR kit according to the manufacturer's instructions.\n\n## Materials\n\n- PowerPoint presentation\n- VISOCOLOR water analysis kit containing reagents and testing materials (approximate cost: €170)\n\n## Guidelines\n\n- Group activity (3/4 person by group)\n- 2 hours"
   },
   "audiences": [
    "étudiants"
   ],
   "topics": [
    "water-soils",
    "metrics"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://WHY.gr",
     "title": "WHY.gr"
    },
    {
     "url": "https://tinyurl.com/395ym2u6",
     "title": "tinyurl.com/395ym2u6"
    }
   ],
   "publisher": null,
   "uses": [
    "meliti"
   ]
  },
  {
   "id": "agora-110",
   "page": 110,
   "source_language": "en",
   "title": {
    "fr": "Gourde de purification de l'eau par nanotechnologie",
    "en": "Nanotechnology Water Purification Bottle"
   },
   "summary": {
    "fr": "Activité pratique qui compare des matériaux de filtration simples à une gourde de purification par nanotechnologie, pour aborder la pollution de l'eau, sa purification et la durabilité.",
    "en": "A hands-on activity comparing simple filtering materials with a nanotechnology purification bottle to teach water pollution, purification and sustainability."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité pratique aide les élèves à comprendre l'importance de l'eau propre et les enjeux de la pollution de l'eau. En expérimentant avec des matériaux simples du quotidien et avec une gourde de filtration par nanotechnologie, les apprenants explorent différentes méthodes de purification de l'eau. L'activité sensibilise à la durabilité de l'eau, à la santé publique et à la protection de l'environnement, tout en favorisant la pensée scientifique, la résolution de problèmes et l'innovation.\n\n## Public\n\nÉlèves du primaire et du secondaire (10 à 18 ans), enseignants, animateurs de jeunesse et éducateurs à l'environnement\n\n## Déroulement\n\nIntroduction à l'importance de l'eau propre et aux défis mondiaux liés à l'eau. Présentation de la contamination de l'eau et des méthodes de purification. Expérimentation avec des matériaux de filtration simples (grillage, tamis, tulle, etc.) pour retirer les impuretés visibles. Démonstration et utilisation de la gourde de purification par nanotechnologie pour nettoyer de l'eau contaminée. Comparaison des méthodes de filtration traditionnelles et avancées. Réflexion et discussion sur la durabilité de l'eau, la santé et l'innovation.\n\n- Durée : 2 h\n- Taille du groupe : groupe\n\n## Compétences\n\nConnaissances de base sur les procédés de purification de l'eau Compréhension des systèmes de filtration par nanotechnologie Capacité à expliquer comment les nanofiltres retiennent les bactéries, les virus et les contaminants Animation d'activités d'apprentissage expérimental\n\n## Matériel\n\n- Matériaux de filtration simples (grillage, tamis, tulle, etc.)\n- Gourde de purification par nanotechnologie (coût approximatif : 200 €)\n\n## Consignes\n\n- Activité en groupe\n- 2 heures",
    "en": "## Presentation\n\nThis hands-on activity helps students understand the importance of clean water and the challenges of water pollution. By experimenting with both simple everyday materials and a nanotechnology-based filtration bottle, learners explore different methods of water purification. The activity raises awareness about water sustainability, public health, and environmental protection while promoting scientific thinking, problem-solving, and innovation.\n\n## Audience\n\nPrimary and secondary school students (ages 10–18), teachers, youth workers, and environmental educators\n\n## How it runs\n\nIntroduction to the importance of clean water and global water challenges. Presentation on water contamination and purification methods. Experimentation with simple filtering materials (mesh, sieve, tulle, etc.) to remove visible impurities. Demonstration and use of the nanotechnology purification bottle to clean contaminated water. Comparison of traditional and advanced filtration methods. Reflection and discussion on water sustainability, health, and innovation.\n\n- Duration: 2 h\n\n## Skills\n\nBasic knowledge of water purification processes Understanding of nanotechnology filtration systems Ability to explain how nanofilters trap bacteria, viruses, and contaminants Facilitation of experimental learning activities\n\n## Materials\n\n- Simple filtering materials (mesh, sieve, tulle, etc.)\n- Nanotechnology purification bottle (approximate cost: €200)\n\n## Guidelines\n\n- Group activity\n- 2 hours"
   },
   "audiences": [
    "enfants",
    "étudiants",
    "enseignants"
   ],
   "topics": [
    "water-soils",
    "healthcare"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "commercial",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.youtube.com/watch?v=j2M9zCCk2_8",
     "title": "youtube.com/watch?v=j2M9zCCk2_8"
    }
   ],
   "publisher": null,
   "uses": [
    "meliti"
   ]
  },
  {
   "id": "agora-111",
   "page": 111,
   "source_language": "en",
   "title": {
    "fr": "Bandelettes de pH",
    "en": "pH Indicator Strips"
   },
   "summary": {
    "fr": "Activité expérimentale où les élèves utilisent des bandelettes de pH et des indicateurs chimiques pour explorer l'acidité de l'eau et d'autres liquides et évaluer la qualité de l'eau.",
    "en": "An experimental activity where students use pH strips and chemical indicators to explore the acidity of water and other liquids and to assess water quality."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité expérimentale aide les élèves à explorer la notion de pH et à comprendre les propriétés acides ou basiques de l'eau et d'autres liquides. Avec des bandelettes de pH et des indicateurs chimiques, les apprenants étudient la qualité de l'eau et comparent les caractéristiques chimiques de différentes substances. L'activité favorise l'observation scientifique, la pensée analytique et la sensibilisation à l'environnement liée au suivi de l'eau et à la vie quotidienne.\n\n## Public\n\nÉlèves du secondaire (12 à 18 ans), enseignants et éducateurs scientifiques.\n\n## Déroulement\n\nIntroduction à la notion de pH et à son importance en chimie et en sciences de l'environnement. Présentation sur les acides, les bases et la mesure du pH, adaptée au niveau scolaire des élèves. Démonstration de l'utilisation des bandelettes de pH et des indicateurs chimiques. Expérimentation en groupe avec des échantillons d'eau et d'autres liquides. Observation, comparaison et relevé des résultats de pH. Discussion et réflexion sur la qualité de l'eau et l'acidité dans des contextes réels.\n\n- Durée : 1 h\n- Taille du groupe : groupes de 3–4\n\n## Compétences\n\nConnaissances de base sur le pH, les acides et les bases Maîtrise de la mesure du pH avec des bandelettes et des indicateurs chimiques Capacité à guider les élèves dans des expériences de chimie simples et dans l'interprétation des résultats\n\n## Matériel\n\n- Présentation pédagogique sur le pH et l'acidité de l'eau\n- Manuel de chimie (classe de seconde)\n- Indicateurs chimiques\n- Bandelettes de pH\n\n## Consignes\n\n- Activité en groupe (3 à 4 personnes par groupe)\n- 1 heure",
    "en": "## Presentation\n\nThis experimental activity helps students explore the concept of pH and understand the acidic or alkaline properties of water and other liquids. By using pH indicator strips and chemical indicators, learners investigate water quality and compare the chemical characteristics of different substances. The activity promotes scientific observation, analytical thinking, and environmental awareness related to water monitoring and everyday life.\n\n## Audience\n\nSecondary school students (ages 12–18), teachers, and science educators.\n\n## How it runs\n\nIntroduction to the concept of pH and its importance in chemistry and environmental science. Presentation adapted to the students’ educational level on acids, bases, and pH measurement. Demonstration of how pH indicator strips and chemical indicators are used. Group experimentation with water samples and other liquids. Observation, comparison, and recording of pH results. Discussion and reflection on water quality and acidity in real-life contexts.\n\n- Duration: 1 h\n\n## Skills\n\nBasic knowledge of pH, acids, and bases Familiarity with pH measurement using indicator strips and chemical indicators Ability to guide students in simple chemistry experiments and interpretation of results\n\n## Materials\n\n- Educational presentation on pH and water acidity\n- Chemistry textbook (1st Grade of High School)\n- Chemical indicators\n- pH indicator strips\n\n## Guidelines\n\n- Group activity (3/4 person by group)\n- 1 hour"
   },
   "audiences": [
    "étudiants",
    "enseignants"
   ],
   "topics": [
    "water-soils",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://tinyurl.com/263v7fe5",
     "title": "tinyurl.com/263v7fe5"
    },
    {
     "url": "https://tinyurl.com/3a2at6tu",
     "title": "tinyurl.com/3a2at6tu"
    }
   ],
   "publisher": null,
   "uses": [
    "meliti"
   ]
  },
  {
   "id": "agora-112",
   "page": 112,
   "source_language": "en",
   "title": {
    "fr": "Qualité de l'eau par les bio-indicateurs",
    "en": "Water Quality Assessment through Bioindicators"
   },
   "summary": {
    "fr": "Activité de terrain où les élèves identifient des macroinvertébrés benthiques utilisés comme bio-indicateurs pour évaluer la qualité de l'eau et le niveau d'oxygène dans les écosystèmes d'eau douce.",
    "en": "A field activity in which students identify benthic macroinvertebrates used as bioindicators to assess water quality and oxygen levels in freshwater ecosystems."
   },
   "description": {
    "fr": "## Présentation\n\nUne activité de terrain où les élèves étudient la qualité de l'eau en identifiant des macroinvertébrés benthiques utilisés comme bio-indicateurs. Les participants collectent, observent et notent des organismes comme les trichoptères, les éphéméroptères et les plécoptères pour évaluer les niveaux d'oxygène et les conditions écologiques, ce qui développe leurs compétences d'investigation scientifique et leur sensibilisation à l'environnement.\n\n## Public\n\nConvient aux apprenants de tous âges, des élèves du primaire aux adultes. L'activité a été menée avec succès auprès de publics variés et suscite toujours enthousiasme, engagement actif et curiosité chez les participants.\n\n## Déroulement\n\n✓ Introduction aux écosystèmes aquatiques et aux bio-indicateurs. ✓ Observation sur le terrain et collecte d'échantillons. ✓ Identification des macroinvertébrés. ✓ Relevé et analyse des données. ✓ Discussion sur la biodiversité, la qualité de l'eau et la durabilité.\n\n- Durée : 40–60 min\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nConnaissances de base sur les écosystèmes aquatiques, la biodiversité d'eau douce et l'usage des macroinvertébrés comme bio-indicateurs de la qualité de l'eau. Capacité à mener des activités d'éducation à l'environnement sur le terrain, à guider les participants dans la collecte d'échantillons et l'identification des espèces, et à animer l'observation, le relevé des données et la discussion. Connaissance des méthodes de biosurveillance, des consignes de sécurité pour les activités en plein air et de l'usage d'un équipement de terrain simple.\n\n## Matériel\n\n- Fiches d'identification des bio-indicateurs\n- Guides d'identification des macroinvertébrés\n- Équipement de terrain (tamis, loupes, thermomètres)\n- Présentation de la méthodologie de biosurveillance\n\n## Consignes\n\n- Jusqu'à 25 élèves\n- 40 à 60 minutes",
    "en": "## Presentation\n\nA field-based activity where students investigate water quality through the identification of benthic macroinvertebrates used as bioindicators. Participants collect, observe and record organisms such as Trichoptera, Ephemeroptera and Plecoptera to assess oxygen levels and ecological conditions, developing scientific inquiry skills and environmental awareness.\n\n## Audience\n\nSuitable for learners of all age groups, from primary school students to adults. The activity has been successfully implemented with diverse audiences and consistently generates enthusiasm, active engagement, and curiosity among participants.\n\n## How it runs\n\n✓ Introduction to aquatic ecosystems and bioindicators. ✓ Field observation and sample collection. ✓ Identification of macroinvertebrates. ✓ Data recording and analysis. ✓ Discussion on biodiversity, water quality and sustainability.\n\n- Duration: 40–60 min\n\n## Skills\n\nBasic knowledge of aquatic ecosystems, freshwater biodiversity, and the use of macroinvertebrates as bioindicators of water quality. Ability to conduct field-based environmental education activities, guide participants in sample collection and species identification, and facilitate observation, data recording, and discussion. Familiarity with biomonitoring methods, safety procedures for outdoor activities, and the use of simple field equipment.\n\n## Materials\n\n- Bioindicator identification worksheets\n- Macroinvertebrate identification guides\n- Field equipment (sieves, magnifying lenses, thermometers)\n- Biomonitoring methodology presentation\n\n## Guidelines\n\n- Up to 25 pupils\n- 40 to 60 minutes"
   },
   "audiences": [
    "enfants",
    "étudiants",
    "grand public"
   ],
   "topics": [
    "water-soils",
    "symbiotic-living",
    "metrics"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://canva.link/pn6vb7pw35nv978",
     "title": "canva.link/pn6vb7pw35nv978"
    },
    {
     "url": "https://canva.link/n4ezgxqxpitdk77",
     "title": "canva.link/n4ezgxqxpitdk77"
    }
   ],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-113",
   "page": 113,
   "source_language": "en",
   "title": {
    "fr": "Le moulin à eau, laboratoire vivant de durabilité",
    "en": "Traditional Techniques and Occupations: The Watermill as a Living Laboratory of Sustainability"
   },
   "summary": {
    "fr": "Activité par l'expérience dans un moulin à eau traditionnel où les élèves découvrent le métier de meunier, la mouture et l'usage durable de l'eau, en reliant patrimoine et durabilité.",
    "en": "An experiential activity in a traditional watermill where students explore the miller's trade, milling and the sustainable use of water, linking heritage to sustainability."
   },
   "description": {
    "fr": "## Présentation\n\nUne activité par l'expérience qui utilise un moulin à eau traditionnel comme cadre d'apprentissage. Par la dramatisation et la participation concrète, les élèves explorent le métier de meunier, le processus de mouture et l'usage durable de l'eau comme source d'énergie. L'activité relie le patrimoine culturel aux notions contemporaines de durabilité.\n\n## Public\n\nÉlèves du primaire et du secondaire, groupes de jeunes et adultes en apprentissage, avec une adaptation appropriée à la tranche d'âge.\n\n## Déroulement\n\nPour les plus jeunes, l'activité commence par une introduction aux céréales (blé, orge et maïs), à leur origine et aux produits qui en sont tirés. L'expérience d'apprentissage associe récit, jeu de rôle, activités pratiques et engagement sensoriel pour aider les élèves à comprendre le parcours de la culture du grain à la fabrication du pain, tout en explorant le patrimoine culturel local et les métiers traditionnels. Pour les élèves plus âgés et les adultes, l'activité met davantage l'accent sur le patrimoine culturel, les savoirs écologiques traditionnels, la gestion durable des ressources et le lien entre les pratiques traditionnelles et les défis contemporains de durabilité.\n\n- Durée : 1–2 h\n- Taille du groupe : 20–30\n\n## Compétences\n\nAnimation d'activités d'apprentissage par l'expérience et ancrées dans le lieu • Connaissance du patrimoine culturel, des métiers traditionnels et de l'histoire locale • Capacité à animer des jeux de rôle, des récits et des expériences d'apprentissage pratiques • Connaissances de base sur l'usage durable des ressources et les savoirs écologiques traditionnels • Gestion de groupe et communication • Capacité à favoriser la participation active et l'apprentissage intergénérationnel\n\n## Matériel\n\n- Matériel pour les activités de mouture du grain et de fabrication du pain\n- Scénario de dramatisation\n- Documents pédagogiques sur les céréales, l'agriculture traditionnelle et le processus de mouture\n\n## Consignes\n\n- 20 à 30 personnes\n- 60 à 120 minutes",
    "en": "## Presentation\n\nAn experiential activity using a traditional watermill as a learning environment. Through dramatization and hands-on participation, students explore the profession of the miller, the milling process and the sustainable use of water as an energy source. The activity connects cultural heritage with contemporary sustainability concepts.\n\n## Audience\n\nPrimary and secondary school students, youth groups, and adult learners, with appropriate adaptation to the age group.\n\n## How it runs\n\nFor younger learners, the activity begins with an introduction to cereals (wheat, barley, and maize), their origin, and the products derived from them. The learning experience combines storytelling, roleplay, hands-on activities, and sensory engagement to help students understand the journey from grain cultivation to bread production, while exploring local cultural heritage and traditional occupations. For older students and adult participants, the activity places greater emphasis on cultural heritage, traditional ecological knowledge, sustainable resource management, and the relationship between traditional practices and contemporary sustainability challenges.\n\n- Duration: 1–2 h\n- Group size: 20–30\n\n## Skills\n\nFacilitation of experiential and place-based learning activities • Knowledge of cultural heritage, traditional occupations, and local history • Ability to facilitate role-play, storytelling, and hands-on learning experiences • Basic knowledge of sustainable resource use and traditional ecological knowledge • Group management and communication skills • Ability to foster active participation and intergenerational learning\n\n## Materials\n\n- Grain milling and bread-making activity materials\n- Dramatization scenario\n- Educational material on cereals, traditional agriculture, and the milling process\n\n## Guidelines\n\n- 20-30 people\n- 60 to 120 minutes"
   },
   "audiences": [
    "enfants",
    "jeunes",
    "grand public"
   ],
   "topics": [
    "house-of-story",
    "energy"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://canva.link/ox0xhekqqgu32ns",
     "title": "canva.link/ox0xhekqqgu32ns"
    },
    {
     "url": "https://canva.link/2tc9uje8ojyth1r",
     "title": "canva.link/2tc9uje8ojyth1r"
    },
    {
     "url": "https://canva.link/bj3yqgxvtcu9o32",
     "title": "canva.link/bj3yqgxvtcu9o32"
    },
    {
     "url": "https://canva.link/6qp9ylvd1xw5mri",
     "title": "canva.link/6qp9ylvd1xw5mri"
    }
   ],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-114",
   "page": 114,
   "source_language": "en",
   "title": {
    "fr": "Lac Polyfytos en 2030 : négocier son avenir durable",
    "en": "Lake Polyfytos in 2030: Negotiating Its Sustainable Future"
   },
   "summary": {
    "fr": "Simulation en jeu de rôle d'un conseil municipal où les participants négocient l'avenir durable du lac Polyfytos et découvrent les ODD et la citoyenneté active.",
    "en": "A role-play simulation of a municipal council meeting in which participants negotiate the sustainable future of Lake Polyfytos and learn about the SDGs and active citizenship."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité d'apprentissage par l'expérience utilise la simulation en jeu de rôle d'une réunion de conseil municipal pour aider les élèves à explorer les enjeux de durabilité liés à l'avenir du lac Polyfytou. En endossant les rôles de différentes parties prenantes, les participants dialoguent, négocient et prennent des décisions sur des questions environnementales, sociales et économiques. L'activité favorise l'esprit critique, la participation démocratique, la citoyenneté active et une compréhension plus profonde des Objectifs de développement durable (ODD) grâce à la résolution de problèmes réels.\n\n## Public\n\nÉlèves de 14 à 18 ans, enseignants du secondaire, adultes, éducateurs à l'environnement et animateurs travaillant sur la durabilité, l'engagement civique et l'éducation au développement durable (EDD)\n\n## Déroulement\n\nOn présente aux participants un scénario d'avenir pour le lac Polyfytou et ils explorent les enjeux locaux de durabilité liés aux Objectifs de développement durable (ODD). Ils endossent les rôles de différentes parties prenantes, préparent leurs positions et participent à un débat structuré de conseil municipal. Par la négociation et le dialogue, ils proposent et évaluent des solutions durables pour le territoire. L'activité se termine par une prise de décision collective, une réflexion sur les résultats et une discussion sur la participation démocratique, la citoyenneté active et les défis réels de durabilité.\n\n- Durée : 60–90 min\n- Taille du groupe : 10–25\n\n## Compétences\n\nCompétences de base en animation et en modération Connaissance de la durabilité et des ODD Capacité à gérer des discussions de groupe et à encourager la participation Une expérience des méthodes d'apprentissage par l'expérience ou de jeu de rôle est utile, sans être obligatoire\n\n## Matériel\n\n- Projecteur\n- Cartes de couleur\n- Cartes de rôle\n- Étude de cas\n- Matériel d'écriture\n\n## Consignes\n\n- 10 à 25 personnes\n- 60 à 90 minutes",
    "en": "## Presentation\n\nThis experiential learning activity uses a role-play simulation of a municipal council meeting to help students explore sustainability challenges related to the future of Lake Polyfytou. By taking on the roles of different stakeholders, participants engage in dialogue, negotiation, and decision-making around environmental, social, and economic issues. The activity promotes critical thinking, democratic participation, active citizenship, and a deeper understanding of the Sustainable Development Goals (SDGs) through real-life problem-solving.\n\n## Audience\n\nStudents aged 14–18 years, secondary school teachers, adults, environmental educators, and facilitators working on sustainability, civic engagement, and Education for Sustainable Development (ESD)\n\n## How it runs\n\nParticipants are introduced to a future scenario for Lake Polyfytou and explore local sustainability challenges linked to the Sustainable Development Goals (SDGs). They assume the roles of different stakeholders, prepare their positions, and engage in a structured municipal council debate. Through negotiation and dialogue, they propose and evaluate sustainable solutions for the area. The activity concludes with collective decision-making, reflection on the outcomes, and discussion of democratic participation, active citizenship, and real-world sustainability challenges.\n\n- Duration: 60–90 min\n- Group size: 10–25\n\n## Skills\n\nBasic facilitation and moderation skills Knowledge of sustainability and SDGs Ability to manage group discussions and encourage participation Experience in experiential learning or role-play methodologies is beneficial but not mandatory\n\n## Materials\n\n- Projector\n- Coloured cards\n- Role-playing cards\n- Case study\n- Writing material\n\n## Guidelines\n\n- 10 to 25 people\n- 60 to 90 minutes"
   },
   "audiences": [
    "jeunes",
    "enseignants",
    "grand public"
   ],
   "topics": [
    "governance",
    "territorial-innovation"
   ],
   "facets": [
    {
     "code": "territoire",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://canva.link/cbfgotfysctafk6",
     "title": "canva.link/cbfgotfysctafk6"
    }
   ],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-115",
   "page": 115,
   "source_language": "en",
   "title": {
    "fr": "Le voyage de l'oie naine",
    "en": "The Journey of the Lesser White-fronted Goose"
   },
   "summary": {
    "fr": "Jeu de rôle au sol qui suit la migration d'une oie naine vers l'Afrique et établit un parallèle avec les migrations humaines pour développer sensibilisation, empathie et acceptation de la diversité.",
    "en": "A floor role-playing game following a Lesser White-fronted Goose's migration to Africa, drawing a parallel with human migration to build awareness, empathy and acceptance of diversity."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu de rôle au sol par l'expérience, mené dans le programme éducatif « Les oiseaux migrateurs de notre lac ». Les participants suivent la route migratoire d'une oie naine vers l'Afrique et rencontrent des défis environnementaux et d'origine humaine comme la perte d'habitat, le changement climatique et la rareté de la nourriture. Grâce au parallèle entre la migration des oiseaux et celle des humains, l'activité favorise la sensibilisation à l'environnement, l'empathie, la cohésion sociale et l'acceptation de la diversité.\n\n## Public\n\nÉlèves du primaire et du secondaire (adaptable aux jeunes et aux groupes communautaires). D'après le contexte éducatif décrit dans le programme.\n\n## Déroulement\n\nIntroduction à l'oie naine et aux oiseaux migrateurs du lac Polyfytos. Attribution des rôles et présentation de la route migratoire. Participation au jeu au sol, en passant par les différentes étapes de la migration. Rencontre avec des défis liés à la perte de biodiversité, aux effets du climat et à la dégradation des habitats. Réflexion et discussion sur les ressemblances entre la migration des oiseaux et celle des humains. Bilan centré sur la préservation de la biodiversité, l'empathie et la citoyenneté responsable.\n\n- Durée : 40 min\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nAnimation d'activités d'apprentissage par l'expérience et par le jeu ; Connaissances de base sur la biodiversité, les zones humides, les espèces migratrices et la durabilité environnementale ; Capacité à animer la réflexion, le dialogue et l'esprit critique ; Compétence pour favoriser l'empathie, l'inclusion, le respect de la diversité et la compréhension interculturelle ; Capacité à créer un environnement d'apprentissage sûr et participatif où chaque apprenant se sent valorisé et inclus\n\n## Matériel\n\n- Un terrain\n- Le jeu éducatif au sol « Le voyage de l'oie naine »\n- Une fiche d'observation des oiseaux migrateurs\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- 40 minutes",
    "en": "## Presentation\n\nAn experiential floor role-playing game implemented within the educational programme “The Migratory Birds of Our Lake”. Participants follow the migratory route of a Lesser White-fronted Goose towards Africa and encounter environmental and human-induced challenges such as habitat loss, climate change and food scarcity. Through the parallel between bird migration and human migration, the activity promotes environmental awareness, empathy, social cohesion and acceptance of diversity.\n\n## Audience\n\nPrimary and secondary school students (adaptable to youth and community groups). Based on the educational context described in the programme.\n\n## How it runs\n\nIntroduction to the Lesser White-fronted Goose and migratory birds of Lake Polyfytos. Assignment of roles and presentation of the migration route. Participation in the floor game, moving through different migration stages. Encountering challenges related to biodiversity loss, climate impacts and habitat degradation. Reflection and discussion on similarities between bird migration and human migration. Debriefing focused on biodiversity conservation, empathy and responsible citizenship.\n\n- Duration: 40 min\n\n## Skills\n\nFacilitation of experiential and game-based learning activities ; Basic knowledge of biodiversity, wetlands and migratory species and environmental sustainability ; Ability to facilitate reflection, dialogue, and critical thinking ; Competence in fostering empathy, inclusion, respect for diversity, and intercultural understanding ; Ability to create a safe and participatory learning environment where all learners feel valued and included\n\n## Materials\n\n- A piece of land\n- Educational floor game “The Journey of the Lesser White-fronted Goose”\n- Worksheet for observing the migration birds\n\n## Guidelines\n\n- Up to 25 people\n- 40 minutes"
   },
   "audiences": [
    "enfants",
    "jeunes"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://ornithologiki.gr/el/enhmerwsh-ekpaideush/perivallontiki-ekpaidefsi/gia-tous-ekpaideftikoys/ekpaideftiko-yliko/108-ekpaideftiko-yliko-paketa/169-taksideyontas-me-ti-nanoxina-stous-ellinikoys-ygrotopous",
     "title": "ornithologiki.gr/el/enhmerwsh-ekpaideush/perivallontiki-ekpaidefsi/gia-tous-ekpaideftikoys/ekpaideftiko-yliko/108-ekpai…"
    },
    {
     "url": "https://files.ornithologiki.gr/docs/nanoxina/epidapedio.pdf",
     "title": "files.ornithologiki.gr/docs/nanoxina/epidapedio.pdf"
    },
    {
     "url": "https://ornithologiki.gr/el/ornithologiki",
     "title": "ornithologiki.gr/el/ornithologiki"
    },
    {
     "url": "https://files.ornithologiki.gr/docs/nanoxina/activities.pdf",
     "title": "files.ornithologiki.gr/docs/nanoxina/activities.pdf"
    },
    {
     "url": "https://canva.link/atvz8jmm2z92uhe",
     "title": "canva.link/atvz8jmm2z92uhe"
    }
   ],
   "publisher": "ornithologiki",
   "uses": [
    "velvento"
   ]
  },
  {
   "id": "agora-117",
   "page": 117,
   "source_language": "en",
   "title": {
    "fr": "Jeu au sol énergie et bioclimatisme",
    "en": "Energy and Bioclimatic Challenge Floor Game"
   },
   "summary": {
    "fr": "Jeu interactif au sol, avec des cartes de questions, qui initie les élèves à l'énergie, à la consommation durable et à la conception bioclimatique par le travail d'équipe et le mouvement.",
    "en": "An interactive floor game with question cards that teaches students about energy, sustainable consumption and bioclimatic design through teamwork and movement."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu interactif au sol qui initie les élèves aux notions d'énergie, de consommation durable et de conception bioclimatique. Mené dans le programme éducatif « Une école très verte ! – École bioclimatique et sources d'énergie renouvelables », l'activité associe travail d'équipe, défis physiques et tâches de résolution de problèmes, et favorise la sensibilisation à l'environnement et la participation active.\n\n## Public\n\nÉlèves de 11 à 16 ans\n\n## Déroulement\n\nLes joueurs avancent sur le plateau en répondant à des cartes de questions (Architectes et Écologistes). Les bonnes réponses les font avancer, tandis que les mauvaises peuvent les faire reculer ou déclencher des activités physiques amusantes. Le jeu favorise la sensibilisation à l'environnement, le travail d'équipe et l'apprentissage actif.\n\n- Durée : 40 min\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nAnimation d'activités d'apprentissage par l'expérience et par le jeu Connaissances de base sur l'efficacité énergétique, les sources d'énergie renouvelables et les principes de conception bioclimatique Compétences de gestion de groupe et d'animation du travail d'équipe Capacité à encourager la participation active, la résolution de problèmes et l'esprit critique Compétences de communication et d'animation de discussion Capacité à relier les comportements quotidiens aux modes de vie durables et à la responsabilité environnementale-\n\n## Matériel\n\n- Plateau de jeu au sol\n- Cartes de questions (« Architectes » et « Écologistes »)\n- Fiches de travail sur l'énergie et la conception bioclimatique\n- Cartes de chaîne énergétique\n- Documentation photographique\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- 40 minutes",
    "en": "## Presentation\n\nAn interactive floor game introducing students to concepts of energy, sustainable consumption and bioclimatic design. Implemented within the educational programme: “A Very Green School! – Bioclimatic School and Renewable Energy Sources”, the activity combines teamwork, movement-based challenges and problem-solving tasks, fostering environmental awareness and active participation.\n\n## Audience\n\nStudents 11 -16 years old\n\n## How it runs\n\nPlayers move across the board by answering question cards (Architects & Ecologists). Correct answers help them advance, while wrong ones may send them back or trigger playful physical activities. The game promotes environmental awareness, teamwork, and active learning.\n\n- Duration: 40 min\n\n## Skills\n\nFacilitation of experiential and game-based learning activities Basic knowledge of energy efficiency, renewable energy sources, and bioclimatic design principles Group management and teamwork facilitation skills Ability to encourage active participation, problem-solving, and critical thinking Effective communication and discussion facilitation skills Ability to connect everyday behaviours with sustainable lifestyles and environmental responsibility-\n\n## Materials\n\n- Floor game board\n- Question cards (“Architects” & “Ecologists”)\n- Worksheets on energy and bioclimatic design\n- Energy-chain cards\n- Photographic documentation\n\n## Guidelines\n\n- Up to 25 people\n- 40 minutes"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "energy",
    "house-of-form"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://canva.link/umau7fdnybue157",
     "title": "canva.link/umau7fdnybue157"
    },
    {
     "url": "https://canva.link/5vtlvcigzf1qegh",
     "title": "canva.link/5vtlvcigzf1qegh"
    },
    {
     "url": "https://canva.link/iof82hmcre5tg47",
     "title": "canva.link/iof82hmcre5tg47"
    }
   ],
   "publisher": "velvento",
   "uses": []
  },
  {
   "id": "agora-118",
   "page": 118,
   "source_language": "en",
   "title": {
    "fr": "LearningApps, jeu de paires sur les lieux de la ville",
    "en": "LearningApps: Matching Game on Town Landmarks"
   },
   "summary": {
    "fr": "Activité numérique coopérative issue d'un projet eTwinning où des élèves de Grèce, de France et de Slovénie créent des jeux de paires sur les lieux emblématiques de leur ville et découvrent ceux des autres.",
    "en": "A cooperative digital activity from an eTwinning project where pupils from Greece, France and Slovenia build matching-pairs games about local landmarks and discover each other's places."
   },
   "description": {
    "fr": "## Présentation\n\nCet outil numérique coopératif a été utilisé dans le projet européen eTwinning « Tu as des amis à qui parler » pour aider des élèves du primaire de Grèce, de France et de Slovénie à entrer en contact, à partager leurs cultures et à communiquer en anglais. Ses objectifs pédagogiques comprennent le développement de la coopération et des compétences sociales, le renforcement de la créativité par la ludification, le soutien à la résolution de problèmes, la promotion des compétences numériques et le renforcement de l'inclusion et de l'acceptation.\n\n## Public\n\nDe 6 à 18 ans, parlant anglais\n\n## Déroulement\n\nLes élèves travaillent en groupes pour photographier ou illustrer des lieux de leur ville et utilisent la plateforme LearningApps pour créer un jeu de paires sur les lieux emblématiques locaux. Une fois que chaque équipe nationale a terminé son jeu, les autres équipes y jouent et devinent les lieux, découvrant ainsi des endroits, monuments et bâtiments importants d'autres pays. L'activité associe de façon attrayante créativité, collaboration, compétences numériques et apprentissage interculturel.\n\n- Durée : 1 mois\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nCompétences requises pour mener la séance : il faut savoir coordonner les membres des équipes et avoir de bonnes compétences de communication. Les compétences numériques et la connaissance de l'anglais sont aussi importantes.\n\n## Matériel\n\nOrdinateur, photos ou peintures de différents lieux, application web 2.0 gratuite\n\n## Consignes\n\n- Jusqu'à 25 élèves\n- Un mois\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : École primaire de Velvento.",
    "en": "## Presentation\n\nThis cooperative digital tool was used in the European eTwinning project “You have friends you can talk to” to help primary school students from Greece, France, and Slovenia connect, share their cultures, and communicate in English. Its pedagogical aims include fostering cooperation and social skills, enhancing creativity through gamification, supporting problem-solving, promoting digital skills, and strengthening inclusion and acceptance.\n\n## Audience\n\n6 to 18 years old, who speak English\n\n## How it runs\n\nStudents work in groups to photograph or illustrate locations in their town and use the LearningApps platform to create a matching-pairs game about local landmarks. After each national team completes its game, the other teams play and guess the locations, learning about important places, monuments, and buildings in other countries. The activity combines creativity, collaboration, digital skills, and intercultural learning in an engaging way.\n\n## Skills\n\nSkills required to lead the session: Ability to co-ordinate the members of the teams is required as well as good communication skills. Digital skills and knowledge of English language are also important.\n\n## Materials\n\nComputer, photos or paintings of different locations, free Web 2.0 app\n\n## Guidelines\n\n- Up to 25 pupil\n- One month\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: École primaire de Velvento."
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "open-data-technology",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://learningapps.org/display?v=pk557072a21",
     "title": "learningapps.org/display"
    }
   ],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-119",
   "page": 119,
   "source_language": "en",
   "title": {
    "fr": "Mon corps, mon image, ma force",
    "en": "My Body, My Image, My Strength"
   },
   "summary": {
    "fr": "Activité de groupe par l'expérience qui aide des adolescentes non accompagnées à construire une image corporelle positive, l'estime de soi et l'acceptation de soi par la discussion, la créativité et le soutien entre pairs.",
    "en": "An experiential group activity helping unaccompanied adolescent girls build positive body image, self-esteem and self-acceptance through discussion, creativity and peer support."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité par l'expérience aide des adolescentes non accompagnées à construire une image corporelle positive, l'estime de soi et l'acceptation de soi grâce à la discussion, à la créativité et au soutien entre pairs. Les participantes réfléchissent aux standards de beauté et aux pressions sociales tout en reconnaissant leur corps comme une source de force et de valeur personnelle. L'activité favorise l'expression des émotions, l'autonomisation et le respect mutuel dans un cadre de groupe sécurisant.\n\n## Déroulement\n\nLa séance commence par une présentation de soi et une réflexion sur l'identité personnelle au-delà de l'apparence. Par la discussion, des activités créatives et les retours des pairs, les participantes explorent les messages sur l'image corporelle, reconnaissent les capacités et les forces de leur corps et échangent des mots de soutien valorisants. L'activité se termine par une réflexion personnelle qui encourage l'acceptation de soi, l'appréciation et une conscience corporelle positive.\n\n- Durée : 90 min\n- Taille du groupe : 6–15\n\n## Compétences\n\nCompétences d'animation de groupe, expérience du soutien psychosocial et du travail avec les jeunes, capacité à créer des espaces sûrs et inclusifs, connaissances de base sur l'image corporelle, l'estime de soi et les approches sensibles au genre, compétences de communication interculturelle.\n\n## Matériel\n\n- Papier A4 et papier affiche\n- Feutres et crayons de couleur\n- Magazines ou images imprimées\n- Ciseaux et colle\n- Notes adhésives (Post-it)\n- Musique de fond relaxante (facultatif)\n\n## Consignes\n\n- 6 à 15 participantes\n- en présentiel. Peut être adapté à des séances individuelles",
    "en": "## Presentation\n\nThis experiential activity helps unaccompanied adolescent girls build positive body image, self-esteem, and self-acceptance through discussion, creativity, and peer support. Participants reflect on beauty standards and social pressures while recognizing their bodies as sources of strength and personal value. The activity fosters emotional expression, empowerment, and mutual respect in a safe group environment.\n\n## How it runs\n\nThe session begins with self-introduction and reflection on personal identity beyond appearance. Through discussion, creative activities, and peer feedback, participants explore body image messages, recognize their bodies’ abilities and strengths, and exchange empowering words of support. The activity concludes with personal reflection, encouraging self-acceptance, appreciation, and positive body awareness.\n\n- Duration: 90 min\n- Group size: 6–15\n\n## Skills\n\nGroup facilitation skills, Experience in psychosocial support and youth work, ability to create safe and inclusive spaces, basic knowledge of body image, self-esteem, and gender-sensitive approaches, Intercultural communication skills.\n\n## Materials\n\n- A4 paper and poster paper\n- Markers and coloured pencils\n- Magazines or printed images\n- Scissors and glue\n- Sticky notes (Post-it)\n- Relaxing background music (optional)\n\n## Guidelines\n\n- 6–15 participants\n- in-person. Can be adapted for individual sessions"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "healthcare"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://tinyurl.com/yck2b7tc",
     "title": "tinyurl.com/yck2b7tc"
    }
   ],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-120",
   "page": 120,
   "source_language": "en",
   "title": {
    "fr": "Plantes et durabilité",
    "en": "Plants and Sustainability"
   },
   "summary": {
    "fr": "Activité de terrain où les participants identifient cinq plantes et relient chacune aux 17 Objectifs de développement durable de l'ONU, pour relier biodiversité locale et enjeux mondiaux.",
    "en": "A field activity in which participants identify five plants and link each to the UN's 17 Sustainable Development Goals, connecting local biodiversity to global sustainability."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité développe l'attention portée aux plantes en amenant les participants à observer sur le terrain et à relier les plantes aux 17 Objectifs de développement durable (ODD) des Nations unies. Les participants apprennent à identifier des espèces végétales et à comprendre leurs liens avec la sécurité alimentaire, la biodiversité, l'action climatique et la consommation responsable. Elle favorise la pensée systémique et met en lumière le lien entre la biodiversité locale et les défis mondiaux de durabilité.\n\n## Public\n\nEnseignants, éducateurs, formateurs en éducation à l'environnement et adultes en apprentissage intéressés par l'attention aux plantes, l'éducation à la durabilité et l'apprentissage en plein air\n\n## Déroulement\n\nOn présente aux participants les 17 Objectifs de développement durable (ODD) de l'ONU et ils apprennent comment les plantes se rapportent à la durabilité, par des exemples directs et indirects. Ils explorent ensuite le terrain, identifient cinq organismes végétaux et relient chacun à un ou plusieurs ODD. L'activité se termine par un partage et une discussion qui soulignent le rôle des plantes dans la durabilité locale et mondiale.\n\n- Durée : 25–35 min\n- Taille du groupe : 20–25\n\n## Compétences\n\nL'animateur doit avoir des connaissances de base sur l'identification des plantes, l'éducation à la durabilité et les Objectifs de développement durable de l'ONU. Il doit aussi savoir guider l'observation en plein air, soutenir la discussion et aider les participants à relier les plantes aux dimensions sociale, environnementale et économique de la durabilité.\n\n## Matériel\n\n- Image ou document des 17 Objectifs de développement durable de l'ONU\n- Fiche d'observation des plantes\n- Carnet de terrain ou appareil mobile pour la documentation\n- Guides ou applications d'identification des plantes\n- Fiches d'information facultatives sur les plantes locales et la biodiversité\n\n## Consignes\n\n- 20 à 25 personnes\n- 25 à 35 minutes",
    "en": "## Presentation\n\nThis activity develops plant awareness by engaging participants in field observation and linking plants to the United Nations’ 17 Sustainable Development Goals (SDGs). Participants learn to identify plant species and understand their connections to food security, biodiversity, climate action, and responsible consumption. It promotes systems thinking and highlights the relationship between local biodiversity and global sustainability challenges.\n\n## Audience\n\nTeachers, educators, environmental education trainers, and adult learners interested in plant awareness, sustainability education, and outdoor learning\n\n## How it runs\n\nParticipants are introduced to the 17 UN Sustainable Development Goals (SDGs) and learn how plants relate to sustainability through direct and indirect examples. They then explore the field, identify five plant organisms, and connect each one to one or more SDGs. The activity concludes with sharing and discussion, highlighting the role of plants in local and global sustainability.\n\n- Duration: 25–35 min\n- Group size: 20–25\n\n## Skills\n\nThe facilitator should have basic knowledge of plant identification, sustainability education, and the UN Sustainable Development Goals. They should also be able to guide outdoor observation, support discussion, and help participants make connections between plants and social, environmental, and economic dimensions of sustainability.\n\n## Materials\n\n- Image or handout of the 17 UN Sustainable Development Goals\n- Plant observation worksheet\n- Field notebook or mobile device for documentation\n- Plant identification guides or apps\n- Optional fact sheets about local plants and biodiversity\n\n## Guidelines\n\n- 20 to 25 people\n- 25 to 35 minutes"
   },
   "audiences": [
    "enseignants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://canva.link/kfk3i5mg23qxlz5",
     "title": "canva.link/kfk3i5mg23qxlz5"
    },
    {
     "url": "https://sdgs.un.org/goals",
     "title": "sdgs.un.org/goals"
    },
    {
     "url": "https://www.un.org/sustainabledevelopment/news/communications-material/",
     "title": "un.org/sustainabledevelopment/news/communications-material"
    },
    {
     "url": "https://plantaware.uowm.gr/",
     "title": "plantaware.uowm.gr"
    }
   ],
   "publisher": "uowm",
   "uses": []
  },
  {
   "id": "agora-121",
   "page": 121,
   "source_language": "en",
   "title": {
    "fr": "Plantes et durabilité : révéler ce qu'on ignore",
    "en": "Plants and Sustainability: Revealing the Knowledge Gap"
   },
   "summary": {
    "fr": "Activité de réflexion où les participants choisissent une plante familière, notent ce qu'ils en savent, puis font apparaître ce qu'ils ignorent, pour montrer que même les plantes communes restent largement méconnues.",
    "en": "A reflective activity in which participants pick a familiar plant, record what they know, then surface what they don't, showing that even common plants remain largely unknown."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité encourage les participants à voir les plantes comme des êtres vivants ayant une valeur intrinsèque, au-delà de leur utilité pour les humains. En créant une « publicité » pour une plante, centrée uniquement sur ses propres caractéristiques, son cycle de vie et ses relations écologiques, les participants développent l'attention portée aux plantes, la réflexion éthique et la sensibilité écologique. L'activité remet en question les points de vue utilitaristes et favorise un respect plus profond de la nature.\n\n## Public\n\nEnseignants, éducateurs, formateurs en éducation à l'environnement, étudiants et adultes en apprentissage intéressés par l'attention aux plantes, l'éducation à la biodiversité, l'apprentissage en plein air et l'enquête écologique réflexive.\n\n## Déroulement\n\nLes participants choisissent une plante familière et notent d'abord ce qu'ils en savent déjà, comme ses caractéristiques, son habitat et sa saisonnalité. Ils réfléchissent ensuite à leurs incertitudes et à leurs questions sans réponse, en explorant des aspects écologiques plus profonds comme la reproduction, les dépendances et les rôles dans l'écosystème. L'activité se termine par une discussion de groupe, qui souligne que même des plantes familières peuvent rester largement inconnues et que reconnaître ses lacunes suscite la curiosité et l'envie d'apprendre davantage.\n\n- Durée : 30–40 min\n- Taille du groupe : individuel ou 2–4\n\n## Compétences\n\nL'animateur doit guider l'apprentissage réflexif, susciter la curiosité et créer un environnement bienveillant où les participants se sentent à l'aise pour reconnaître leurs lacunes. Des connaissances de base sur les plantes et les écosystèmes sont utiles, mais son rôle principal est d'encourager l'observation, le questionnement et la discussion plutôt que de fournir toutes les réponses.\n\n## Matériel\n\n- Fiche de réflexion sur la plante\n- Carnet de terrain\n- Stylos ou crayons\n- Guides ou applications d'identification des plantes (facultatif)\n- Cartes de questions\n- Appareil photo ou appareil mobile pour documenter la plante choisie\n- Fiche de recherche complémentaire (facultatif)\n\n## Consignes\n\n- Individuel ou en petits groupes (2 à 4 participants par groupe)\n- 30 à 40 minutes",
    "en": "## Presentation\n\nThis activity encourages participants to view plants as living beings with intrinsic value, beyond their usefulness to humans. By creating a plant “advertisement” focused only on its own characteristics, life cycle, and ecological relationships, participants develop plant awareness, ethical reflection, and ecological sensitivity. The activity challenges utilitarian perspectives and promotes a deeper respect for nature.\n\n## Audience\n\nTeachers, educators, environmental education trainers, students, and adult learners interested in plant awareness, biodiversity education, outdoor learning, and reflective ecological inquiry.\n\n## How it runs\n\nParticipants choose a familiar plant and first record what they already know about it, such as its characteristics, habitat, and seasonality. They then reflect on their uncertainties and unanswered questions, exploring deeper ecological aspects like reproduction, dependencies, and ecosystem roles. The activity ends with group discussion, emphasizing that even familiar plants can remain largely unknown and that recognizing knowledge gaps encourages curiosity and further learning.\n\n- Duration: 30–40 min\n\n## Skills\n\nThe facilitator should guide reflective learning, foster curiosity, and create a supportive environment where participants feel comfortable acknowledging knowledge gaps. While basic plant and ecosystem knowledge is helpful, the main role is to encourage observation, inquiry, and discussion rather than provide all the answers.\n\n## Materials\n\n- Plant reflection worksheet\n- Field notebook\n- Pens or pencils\n- Optional plant identification guides or apps\n- Question prompt cards\n- Camera or mobile device for documenting the selected plant\n- Optional follow-up research sheet\n\n## Guidelines\n\n- Individual or small groups (2-4 participants per group)\n- 30-40 minutes"
   },
   "audiences": [
    "enseignants",
    "étudiants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.bgci.org/",
     "title": "bgci.org"
    },
    {
     "url": "https://www.inaturalist.org/",
     "title": "inaturalist.org"
    },
    {
     "url": "https://powo.science.kew.org/",
     "title": "powo.science.kew.org"
    },
    {
     "url": "https://plantaware.uowm.gr/",
     "title": "plantaware.uowm.gr"
    }
   ],
   "publisher": "uowm",
   "uses": []
  },
  {
   "id": "agora-122",
   "page": 122,
   "source_language": "en",
   "title": {
    "fr": "Plantes et durabilité : la plante comme sujet",
    "en": "Plants and Sustainability: Marketing Intrinsic Value, the Plant as a Subject"
   },
   "summary": {
    "fr": "Activité créative où les participants rédigent une publicité pour une plante qui évoque seulement ses propres traits et son rôle écologique, sans jamais citer ses bénéfices pour les humains, afin de favoriser le respect de la nature.",
    "en": "A creative activity in which participants write an advertisement for a plant that mentions only its own traits and ecological role, never human benefits, to foster respect for nature."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité encourage les participants à voir les plantes comme des êtres vivants ayant une valeur intrinsèque, au-delà de leur utilité pour les humains. En créant une « publicité » pour une plante, centrée uniquement sur ses propres caractéristiques, son cycle de vie et ses relations écologiques, les participants développent l'attention portée aux plantes, la réflexion éthique et la sensibilité écologique. L'activité remet en question les points de vue utilitaristes et favorise un respect plus profond de la nature.\n\n## Public\n\nEnseignants, éducateurs, formateurs en éducation à l'environnement et adultes en apprentissage intéressés par l'attention aux plantes, l'éducation à la durabilité et l'apprentissage en plein air.\n\n## Déroulement\n\nL'activité commence par une introduction à la notion de valeur intrinsèque et à la distinction entre les points de vue centrés sur l'humain et ceux centrés sur la plante. Les participants observent ensuite une plante sur le terrain et créent une publicité originale qui met en avant ses propres caractéristiques, son rôle écologique et son existence, sans mentionner les bénéfices pour les humains. La séance se termine par des présentations et une réflexion sur la façon dont leur perception des plantes a changé.\n\n- Durée : 20–30 min\n- Taille du groupe : individuel ou 2–4\n\n## Compétences\n\nL'animateur doit avoir des connaissances de base en éducation à l'environnement, sur l'attention aux plantes et sur la notion de valeur intrinsèque. Il doit savoir guider l'observation, encourager l'expression créative et aider les participants à éviter un langage centré sur l'humain. Des compétences pour animer une discussion de groupe et une réflexion éthique sont aussi utiles.\n\n## Matériel\n\n- Fiche d'observation des plantes\n- Papier ou cartes pour écrire les publicités\n- Matériel de dessin\n- Appareil photo\n- Exemples de slogans ou de publicités\n- Guides ou applications d'identification des plantes (facultatif)\n\n## Consignes\n\n- Individuel ou en petits groupes (2 à 4 participants par groupe)\n- 20 à 30 minutes",
    "en": "## Presentation\n\nThis activity encourages participants to view plants as living beings with intrinsic value, beyond their usefulness to humans. By creating a plant “advertisement” focused only on its own characteristics, life cycle, and ecological relationships, participants develop plant awareness, ethical reflection, and ecological sensitivity. The activity challenges utilitarian perspectives and promotes a deeper respect for nature.\n\n## Audience\n\nTeachers, educators, environmental education trainers, and adult learners interested in plant awareness, sustainability education, and outdoor learning.\n\n## How it runs\n\nThe activity begins with an introduction to the concept of intrinsic value and the distinction between human-centered and plant-centered perspectives. Participants then observe a plant in the field and create a creative advertisement highlighting its own characteristics, ecological role, and existence without mentioning human benefits. The session ends with presentations and reflection on how their perception of plants has changed.\n\n- Duration: 20–30 min\n\n## Skills\n\nThe facilitator should have basic knowledge of environmental education, plant awareness, and the concept of intrinsic value. They should be able to guide observation, encourage creative expression, and support participants in avoiding human-centered language. Skills in facilitating group discussion and ethical reflection are also useful.\n\n## Materials\n\n- Plant observation worksheet\n- Paper or cards for writing advertisements\n- Drawing materials\n- Camera\n- Examples of slogans or advertisements\n- Optional plant identification guides or apps\n\n## Guidelines\n\n- Individual or small groups (2-4 participants per group)\n- 20-30 minutes"
   },
   "audiences": [
    "enseignants",
    "grand public"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living",
    "narratives-storytelling"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://sdgs.un.org/goals",
     "title": "sdgs.un.org/goals"
    },
    {
     "url": "https://www.cbd.int/",
     "title": "cbd.int"
    },
    {
     "url": "https://www.bgci.org/",
     "title": "bgci.org"
    },
    {
     "url": "https://plantaware.uowm.gr/",
     "title": "plantaware.uowm.gr"
    }
   ],
   "publisher": "uowm",
   "uses": []
  },
  {
   "id": "agora-123",
   "page": 123,
   "source_language": "en",
   "title": {
    "fr": "Deviens un arbre, adopte un arbre",
    "en": "Become a Tree, Adopt a Tree"
   },
   "summary": {
    "fr": "Activité où les enfants « adoptent » un arbre pour créer un lien affectif avec la nature et découvrir le rôle écologique des arbres dans la biodiversité et la régulation du climat.",
    "en": "An activity where children \"adopt\" a tree to build an emotional bond with nature and learn the ecological role of trees in biodiversity and climate regulation."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité encourage les enfants à créer un lien affectif avec la nature en « adoptant » un arbre et en découvrant son importance écologique. Par l'observation, l'imagination et la réflexion, les élèves explorent le rôle des arbres dans la biodiversité, la régulation du climat et les communautés durables. L'activité favorise la sensibilisation à l'environnement, le sens des responsabilités, l'empathie envers les êtres vivants et la citoyenneté active.\n\n## Public\n\nÉlèves du primaire, 9 à 11 ans\n\n## Déroulement\n\nCette activité fait découvrir aux élèves l'importance des arbres et les services écosystémiques qu'ils rendent, comme l'oxygène, l'habitat, l'ombre et le stockage du carbone. En plantant, en adoptant et en observant un arbre, les élèves tissent un lien personnel avec lui et réfléchissent à son rôle dans l'environnement. La séance associe observation, écriture créative et discussion pour favoriser la prise de conscience et le sens des responsabilités envers la protection des arbres.\n\n- Durée : 45 min\n- Taille du groupe : jusqu'à 25\n\n## Compétences\n\nConnaissances de base en éducation à l'environnement. Compétences d'animation et de discussion. Capacité à organiser des activités d'apprentissage en plein air. Des connaissances de base sur les espèces d'arbres locales sont utiles, sans être indispensables.\n\n## Matériel\n\n- Un terrain\n- Des outils de jardinage de base\n\n## Consignes\n\n- Jusqu'à 25 personnes\n- 45 minutes",
    "en": "## Presentation\n\nThis activity encourages children to develop an emotional connection with nature by \"adopting\" a tree and learning about its ecological importance. Through observation, imagination, and reflection, students explore the role of trees in biodiversity, climate regulation, and sustainable communities. The activity promotes environmental awareness, responsibility, empathy toward living organisms, and active citizenship.\n\n## Audience\n\nPrimary School Pupils, 9-11 years old\n\n## How it runs\n\nThis activity introduces students to the importance of trees and the ecosystem services they provide, such as oxygen, habitat, shade, and carbon storage. Through planting, adopting, and observing a tree, students develop a personal connection with it and reflect on its role in the environment. The session combines observation, creative writing, and discussion to promote awareness and responsibility for tree protection.\n\n- Duration: 45 min\n\n## Skills\n\nBasic environmental education knowledge. Facilitation and discussion skills. Ability to organize outdoor learning activities. Basic knowledge of local tree species is helpful but not essential.\n\n## Materials\n\n- A piece of land\n- Basic gardening tools\n\n## Guidelines\n\n- Up to 25 people\n- 45 minutes"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "land-regeneration",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.unesco.org/en/sustainable-development/education",
     "title": "unesco.org/en/sustainable-development/education"
    },
    {
     "url": "https://sdgs.un.org/goals/goal15",
     "title": "sdgs.un.org/goals/goal15"
    },
    {
     "url": "https://www.eea.europa.eu/en/topics/in-depth/biodiversity",
     "title": "eea.europa.eu/en/topics/in-depth/biodiversity"
    },
    {
     "url": "https://www.youtube.com/watch?v=B13TXhXhf9w",
     "title": "youtube.com/watch?v=B13TXhXhf9w"
    }
   ],
   "publisher": "siatista",
   "uses": []
  },
  {
   "id": "agora-124",
   "page": 124,
   "source_language": "en",
   "title": {
    "fr": "Quiz : que sais-tu du changement climatique ?",
    "en": "Quiz: What Do You Know About Climate Change?"
   },
   "summary": {
    "fr": "Quiz de 22 questions à choix multiples qui présente simplement le changement climatique : causes, impacts, responsabilité humaine et gestes du quotidien.",
    "en": "A 22-question multiple-choice quiz that introduces climate change simply, covering its causes, impacts, human responsibility and everyday actions."
   },
   "description": {
    "fr": "## Présentation\n\nUn quiz de 22 questions à choix multiples qui présente le changement climatique de façon simple et attrayante. Il aide les apprenants à comprendre ses causes et ses impacts, à reconnaître le rôle des activités humaines, à explorer des informations scientifiques fiables et à adopter des pratiques quotidiennes qui soutiennent l'action climatique.\n\n## Public\n\nÉlèves de l'enseignement secondaire (14 à 18 ans), enseignants, citoyens\n\n## Déroulement\n\nLe quiz utilise des questions à choix multiples (certaines avec plusieurs bonnes réponses). Les bonnes réponses sont marquées ✔️ et les mauvaises ❌. Chaque question comporte une brève explication, avec des images, des graphiques ou des vidéos le cas échéant, ainsi que des liens vers les sources et des ressources d'apprentissage complémentaires.\n\n- Durée : 30 min\n- Taille du groupe : individuel ou petit groupe\n\n## Compétences\n\nConnaissances de base sur le changement climatique.\n\n## Consignes\n\n- Mené individuellement ou par un petit groupe de personnes\n- 30 minutes",
    "en": "## Presentation\n\nA 22-question multiple-choice quiz introducing climate change in a simple and engaging way. It helps learners understand its causes and impacts, recognize the role of human activities, explore reliable scientific information, and adopt everyday practices that support climate action.\n\n## Audience\n\nSecondary education students (14-18 years old), teachers, citizens\n\n## How it runs\n\nΤhe quiz uses multiple-choice questions (some with more than one correct answer). Correct answers are marked ✔️ and incorrect ones ❌. Each question includes a brief explanation, with images, charts, or videos where appropriate, plus source links and additional learning resources.\n\n- Duration: 30 min\n\n## Skills\n\nBasic knowledge of climate change.\n\n## Guidelines\n\n- Implemented individually or by a small group of people\n- 30 minutes"
   },
   "audiences": [
    "jeunes",
    "enseignants",
    "grand public"
   ],
   "topics": [
    "transformative-education"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.kpe-thess.gr/download/ekdoseis/ekpaideytiko_yliko/quiz/alfavita_klimatiki_allagi1.ppsm",
     "title": "kpe-thess.gr/download/ekdoseis/ekpaideytiko_yliko/quiz/alfavita_klimatiki_allagi1.ppsm"
    }
   ],
   "publisher": "kordelio",
   "uses": []
  },
  {
   "id": "agora-125",
   "page": 125,
   "source_language": "en",
   "title": {
    "fr": "L'île qui coule",
    "en": "Sinking Island Game"
   },
   "summary": {
    "fr": "Jeu d'équipe ludique qui simule la montée du niveau de la mer : les joueurs coopèrent pour rester sur une île de papier qui rétrécit et découvrent les effets du changement climatique sur les communautés vulnérables.",
    "en": "A fun team game simulating sea level rise, where players cooperate to stay on a shrinking paper island and learn about climate change impacts on vulnerable communities."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu d'équipe amusant qui simule la montée du niveau de la mer. Les joueurs coopèrent pour rester sur une « île » qui rétrécit, ce qui renforce le travail d'équipe tout en sensibilisant aux effets du changement climatique et aux difficultés des communautés vulnérables.\n\n## Public\n\nÉlèves (9 à 18 ans), enseignants, citoyens\n\n## Déroulement\n\nLes joueurs travaillent en groupes de 3 à 5 sur une grande feuille de papier qui représente une île. Après chaque manche réussie, on plie la feuille pour rendre l'île plus petite. Les équipes doivent coopérer et s'adapter pour que tout le monde reste sur l'île. La dernière équipe en jeu l'emporte.\n\n- Durée : 20 min\n- Taille du groupe : groupes de 3–5\n\n## Compétences\n\nAucune compétence particulière requise\n\n## Matériel\n\nune grande feuille de papier\n\n## Consignes\n\n- Groupes de 3 à 5 personnes\n- 20 minutes",
    "en": "## Presentation\n\nA fun team game simulating sea level rise. Players cooperate to stay on a shrinking \"island,\" building teamwork while raising awareness of climate change impacts and the challenges faced by vulnerable communities.\n\n## Audience\n\nStudents (9–18), teachers, citizens\n\n## How it runs\n\nPlayers work in groups of 3–5 on a large sheet of paper representing an island. After each successful round, the paper is folded to make the island smaller. Teams must cooperate and adapt to keep everyone on the island. The last team remaining wins.\n\n- Duration: 20 min\n\n## Skills\n\nNo special skills required\n\n## Materials\n\na large sheet of paper\n\n## Guidelines\n\n- Groups of 3-5 people\n- 20 minutes"
   },
   "audiences": [
    "enfants",
    "jeunes",
    "enseignants",
    "grand public"
   ],
   "topics": [
    "transformative-education",
    "adaptability"
   ],
   "facets": [
    {
     "code": "submersion",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://kpekordeliou.wixsite.com/climatechangegames/sinking-island",
     "title": "kpekordeliou.wixsite.com/climatechangegames/sinking-island"
    },
    {
     "url": "https://kpekordeliou.wixsite.com/gamesclimatechange/nisiavithizontai",
     "title": "kpekordeliou.wixsite.com/gamesclimatechange/nisiavithizontai"
    }
   ],
   "publisher": "kordelio",
   "uses": []
  },
  {
   "id": "agora-126",
   "page": 126,
   "source_language": "en",
   "title": {
    "fr": "Le jeu de l'effet de serre",
    "en": "Greenhouse Effect Game"
   },
   "summary": {
    "fr": "Jeu de rôle interactif qui explique l'effet de serre naturel et renforcé : les élèves voient comment les activités humaines réchauffent la Terre et cherchent des solutions pour le climat.",
    "en": "An interactive role-playing game explaining the natural and enhanced greenhouse effect, where students see how human activities warm the Earth and brainstorm climate solutions."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu de rôle interactif qui explique l'effet de serre naturel et renforcé. Les élèves explorent comment les activités humaines augmentent les gaz à effet de serre et réchauffent la Terre, et repèrent des actions pour réduire les émissions et atténuer le changement climatique.\n\n## Public\n\nÉlèves (9 à 14 ans).\n\n## Déroulement\n\nLes élèves jouent les rôles de la Terre, des rayons du Soleil, des molécules de CO₂ et d'un secrétaire. Pendant que l'enseignant raconte les grandes étapes de l'histoire humaine, de plus en plus de CO₂ piège de plus en plus de rayons du Soleil, ce qui symbolise le réchauffement climatique. Des manteaux posés sur la « Terre » représentent la hausse des températures. L'activité se termine par une réflexion et un remue-méninges sur les solutions climatiques : on retire un manteau pour chaque solution proposée.\n\n- Durée : 40 min\n- Taille du groupe : 25–26\n\n## Compétences\n\nConnaissances de base sur le mécanisme de l'effet de serre et sur les enjeux du changement climatique.\n\n## Matériel\n\n- Une feuille de papier\n- Un stylo pour prendre des notes\n- Quelques manteaux\n\n## Consignes\n\n- 25 à 26 personnes\n- 40 minutes",
    "en": "## Presentation\n\nAn interactive role-playing game that explains the natural and enhanced greenhouse effect. Students explore how human activities increase greenhouse gases, warm the Earth, and identify actions to reduce emissions and mitigate climate change.\n\n## Audience\n\nStudents (9–14).\n\n## How it runs\n\nStudents take the roles of Earth, Sun rays, CO₂ molecules, and a recorder. As the teacher narrates key stages of human history, more CO₂ traps more Sun rays, symbolizing global warming. Coats placed on \"Earth\" represent rising temperatures. The activity ends with reflection and brainstorming climate solutions, removing one coat for each solution suggested.\n\n- Duration: 40 min\n- Group size: 25–26\n\n## Skills\n\nBasic knowledge of greenhouse effect procedure and climate change issues.\n\n## Materials\n\n- Piece of paper\n- Pen to take notes\n- Some coats\n\n## Guidelines\n\n- 25 to 26 people\n- 40 minutes"
   },
   "audiences": [
    "enfants"
   ],
   "topics": [
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://kpekordeliou.wixsite.com/climatechangegames/greenhouseeffect",
     "title": "kpekordeliou.wixsite.com/climatechangegames/greenhouseeffect"
    },
    {
     "url": "https://kpekordeliou.wixsite.com/gamesclimatechange/phainomenothermokipiou",
     "title": "kpekordeliou.wixsite.com/gamesclimatechange/phainomenothermokipiou"
    }
   ],
   "publisher": "kordelio",
   "uses": []
  },
  {
   "id": "agora-127",
   "page": 127,
   "source_language": "en",
   "title": {
    "fr": "La Terre entre mes mains",
    "en": "The Earth in My Hands"
   },
   "summary": {
    "fr": "Activité en plusieurs séances sur la gestion des déchets, le recyclage et le réemploi, qui associe nettoyage collectif, découverte des plantes, fabrication de pots de fleurs en matériaux recyclés et plantation.",
    "en": "A multi-session activity on waste management, recycling and reuse that combines a community clean-up, plant learning, making flowerpots from recycled materials and planting."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité vise à sensibiliser les participants à la protection de l'environnement et à la responsabilité personnelle et collective en matière de gestion des déchets, de recyclage et de réemploi. Elle favorise aussi l'apprentissage par l'expérience, la sensibilisation à l'environnement, le travail d'équipe et la créativité grâce à des travaux manuels de recyclage et à des activités de plantation.\n\n## Public\n\nBénéficiaires de l'organisation (enfants, adolescents ou adultes, selon le groupe).\n\n## Déroulement\n\nNettoyage collectif : tri et recyclage, tri des déchets par matériau, introduction au recyclage et à la bonne gestion des déchets, nettoyage des matériaux recyclables en vue d'un réemploi créatif. Découverte des plantes : présentation par un agronome et/ou visite d'une jardinerie. Introduction aux plantes, aux fleurs et à leur entretien, discussion sur l'importance des espaces verts urbains. Visite d'une pépinière. Les participants choisissent et achètent des plantes, se familiarisent avec différentes espèces végétales, développent leur capacité à prendre des décisions responsables. Réemploi créatif : fabrication de pots de fleurs à partir de matériaux recyclés, décoration et personnalisation des pots. Plantation et entretien : plantation de fleurs et de plantes, conseils d'arrosage et d'entretien, responsabilité continue de l'entretien des plantes.\n\n- Durée : 4–6 séances de 60–90 min\n- Taille du groupe : 8–20\n\n## Compétences\n\nConnaissances de base en éducation à l'environnement, en recyclage, en plantation et en animation de groupe.\n\n## Consignes\n\n- 8 à 20 personnes\n- 4 à 6 séances de 60 à 90 minutes\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Centre de jour Symplefsi (Kozani).",
    "en": "## Presentation\n\nThis activity aims to raise participants' awareness of environmental protection, personal and collective responsibility for waste management, recycling, and reuse. It also promotes experiential learning, environmental awareness, teamwork, and creativity through recycling crafts and planting activities.\n\n## Audience\n\nBeneficiaries of the organisation (children, adolescents, or adults, depending on the group).\n\n## How it runs\n\nCommunity clean-up: Sorting and recycling, Waste sorting by material Introduction to recycling and proper waste management., Cleaning recyclable materials for creative reuse. Learning about plants: Presentation by an agronomist and/or visit to a garden centre.Introduction to plants, flowers, and plant care., Discussion on the importance of urban green spaces. Visit to a plant nursery. Participants choose and purchase plants, Familiarisation with different plant species, Development of responsible decision-making skills. Creative reuse, Making flowerpots from recycled materials, Decorating and personalising the flowerpots. lanting and care, Planting flowers and plants, Guidance on watering and maintenance, Ongoing responsibility for plant care.\n\n- Group size: 8–20\n\n## Skills\n\nBasic knowledge of environmental education, recycling, planting, and group facilitation.\n\n## Guidelines\n\n- 8 to 20 people\n- 4 to 6 sessions of 60-90 minutes\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Centre de jour Symplefsi (Kozani)."
   },
   "audiences": [
    "associations"
   ],
   "topics": [
    "low-tech",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://simplefsi.gr/kentro/kdif-kozanis/",
     "title": "simplefsi.gr/kentro/kdif-kozanis"
    }
   ],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-128",
   "page": 128,
   "source_language": "en",
   "title": {
    "fr": "Eco-Kitchen Hero, deviens le héros de la cuisine verte",
    "en": "Eco-Kitchen Hero: Become the Green Kitchen Hero!"
   },
   "summary": {
    "fr": "Jeu numérique de 12 missions à choix multiples qui promeut une alimentation durable, les produits locaux et de saison et la réduction du gaspillage, avec un Eco-Score et un badge final.",
    "en": "A digital game with 12 multiple-choice missions that promotes sustainable nutrition, local and seasonal food and less food waste, with an Eco-Score and a final badge."
   },
   "description": {
    "fr": "## Présentation\n\nUn jeu numérique interactif de 12 missions qui promeut une alimentation durable et des habitudes de cuisine écologiques. Grâce à la ludification, il encourage les utilisateurs à choisir des aliments locaux et de saison, à réduire le gaspillage alimentaire, à comprendre l'impact environnemental de leur alimentation et à adopter des pratiques durables concrètes au quotidien.\n\n## Public\n\nÉlèves du primaire et du secondaire, éducateurs et toute personne souhaitant adopter des choix alimentaires plus durables et des habitudes de cuisine respectueuses de l'environnement..\n\n## Déroulement\n\nLes utilisateurs accomplissent 12 missions interactives en répondant à des questions à choix multiples sur l'alimentation durable et les habitudes de cuisine. Après chaque réponse, ils reçoivent un retour immédiat, un Eco-Score mis à jour et des récompenses. À la fin, ils obtiennent un score final et un badge, ainsi que des conseils pratiques personnalisés pour adopter des pratiques quotidiennes plus durables.\n\n- Durée : 5–10 min\n- Taille du groupe : individuel ou groupe\n\n## Compétences\n\nCompétences numériques de base et connaissances sur la durabilité, avec des compétences d'animation pour les discussions de groupe. Aucun animateur n'est nécessaire lorsque le jeu est utilisé individuellement, car il est entièrement autonome.\n\n## Matériel\n\nUn ordinateur\n\n## Consignes\n\n- En groupe ou individuel\n- 5 à 10 minutes",
    "en": "## Presentation\n\nA digital interactive game with 12 missions that promotes sustainable nutrition and eco-friendly kitchen habits. It encourages users to choose local and seasonal foods, reduce food waste, understand the environmental impact of their diet, and adopt practical everyday sustainable practices through gamification.\n\n## Audience\n\nPrimary and secondary students, educators, and anyone interested in adopting more sustainable food choices and environmentally friendly kitchen habits..\n\n## How it runs\n\nUsers complete 12 interactive missions by answering multiple-choice questions on sustainable food and kitchen habits. They receive instant feedback, an updated Eco-Score, and rewards after each answer. At the end, they earn a final score and badge, along with personalized practical tips for adopting more sustainable everyday practices.\n\n- Duration: 5–10 min\n\n## Skills\n\nBasic digital skills and knowledge of sustainability, with facilitation skills for group discussions. No facilitator is required when the game is used individually, as it is fully self-guided.\n\n## Materials\n\nPC\n\n## Guidelines\n\n- Group or individual\n- 5 to 10 minutes"
   },
   "audiences": [
    "enfants",
    "jeunes",
    "enseignants",
    "grand public"
   ],
   "topics": [
    "new-agriculture",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "individu",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://6a328bef81194f1a9ae1eec3--ecokitchenkepeaofnaoussa.netlify.app/",
     "title": "6a328bef81194f1a9ae1eec3--ecokitchenkepeaofnaoussa.netlify.app"
    },
    {
     "url": "https://kpe.ima.sch.gr/",
     "title": "kpe.ima.sch.gr"
    }
   ],
   "publisher": "naoussa",
   "uses": []
  },
  {
   "id": "agora-129",
   "page": 129,
   "source_language": "en",
   "title": {
    "fr": "Fais ton propre herbier : la biodiversité de Velvento",
    "en": "Make Your Own Plant Book: Connecting with Nature, Biodiversity Exploration in Velvento"
   },
   "summary": {
    "fr": "Activité par l'expérience pour des élèves non accompagnés, qui explorent la flore et la faune de Velvento, identifient des plantes avec Google Lens et créent leur propre herbier.",
    "en": "An experiential activity for unaccompanied students who explore Velvento's flora and fauna, identify plants with Google Lens and build their own plant book."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité d'éducation à l'environnement par l'expérience fait découvrir à des élèves non accompagnés l'environnement local et la biodiversité de Velvento. Par des activités interactives, une visite de la Salle de la biodiversité et une exploration sur le terrain, les participants se familiarisent avec la flore et la faune locales, développent leur sensibilisation à l'environnement et explorent les particularités géographiques, culturelles et historiques de la région. L'activité encourage aussi le travail d'équipe, l'observation, les compétences numériques et un lien personnel avec la nature.\n\n## Public\n\nGroupes multiculturels d'élèves et de jeunes, y compris des apprenants internationaux ou récemment arrivés ayant une connaissance limitée de la langue locale, avec ou sans parcours de réfugié ou de migrant, avec des activités adaptées à leur âge, à leurs compétences linguistiques et à leurs besoins.\n\n## Déroulement\n\nLes participants commencent par un brise-glace et une présentation du CEES de Velvento et de ses activités environnementales. Ils explorent la biodiversité locale grâce à la Salle de la biodiversité et à des activités interactives. Lors d'une sortie sur le terrain, ils identifient des plantes locales avec Google Lens et créent leur propre herbier, en y consignant et en documentant leurs observations. L'activité se termine par une expérience sensorielle de la nature, une réflexion et une discussion de groupe sur la biodiversité et la protection de l'environnement.\n\n- Durée : 30–60 min\n- Taille du groupe : groupe\n\n## Compétences\n\nCompétences de base en animation de groupe et en communication, capacité à mobiliser des adolescents plurilingues, connaissance de Google Lens, et sensibilisation à la protection des mineurs et à la gestion des risques.\n\n## Matériel\n\n- Un téléphone portable\n- Une feuille A4 avec des images des plantes pour prendre des notes\n- Un stylo\n\n## Consignes\n\n- Activité de groupe, en présentiel et en plein air\n- 30 à 60 min, durée adaptable selon le site, la saison et le nombre de participants",
    "en": "## Presentation\n\nThis experiential environmental education activity introduces unaccompanied students to the local environment and biodiversity of Velvento. Through interactive activities, a visit to the Biodiversity Room, and a field exploration, participants become familiar with the local flora and fauna, develop environmental awareness, and explore the area's geographical, cultural, and historical features. The activity also encourages teamwork, observation, digital skills, and a personal connection with nature.\n\n## Audience\n\nMulticultural groups of students and young people, including international or newly arrived learners with limited knowledge of the local language, with or without a refugee or migrant background, and with activities adapted to their age, language skills, and needs.\n\n## How it runs\n\nParticipants begin with an icebreaker and an introduction to the CEES of Velvento and its environmental activities. They explore local biodiversity through the Biodiversity Room and interactive activities. During a field visit, they identify local plants using Google Lens and create their own plant book, recording and documenting their observations. The activity concludes with a sensory nature experience, reflection, and group discussion on biodiversity and environmental protection.\n\n- Duration: 30–60 min\n\n## Skills\n\nBasic group facilitation and communication skills, the ability to engage multilingual adolescents, familiarity with Google Lens, and awareness of safeguarding and risk management.\n\n## Materials\n\n- Mobile phone\n- A4 sheet with pictures of the plants to take notes\n- A pen\n\n## Guidelines\n\n- In-person, outdoor, group activity\n- 30-60 min, duration can be adapted to the site, season, number of participants"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "house-of-nature",
    "symbiotic-living"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://tinyurl.com/mtvjxves",
     "title": "tinyurl.com/mtvjxves"
    },
    {
     "url": "https://tinyurl.com/mr4yav98",
     "title": "tinyurl.com/mr4yav98"
    }
   ],
   "publisher": "velvento",
   "uses": [
    "kfaa"
   ]
  },
  {
   "id": "agora-130",
   "page": 130,
   "source_language": "en",
   "title": {
    "fr": "Plantation d'arbres participative",
    "en": "Participatory Tree Planting"
   },
   "summary": {
    "fr": "Activité pratique où des mineurs non accompagnés plantent des arbres ensemble, en reliant responsabilité environnementale et citoyenneté active, et en coopérant au-delà des différences culturelles et linguistiques.",
    "en": "A hands-on activity in which unaccompanied minors plant trees together, linking environmental responsibility with active citizenship and cooperation across cultural and language differences."
   },
   "description": {
    "fr": "## Présentation\n\nUne activité d'éducation à l'environnement par l'expérience, conçue pour associer des mineurs non accompagnés à une action locale concrète de durabilité. En plantant des arbres ensemble, les jeunes relient responsabilité environnementale et citoyenneté active, travail d'équipe et soin de leur environnement partagé. L'activité offre aussi à des mineurs d'origines culturelles et linguistiques différentes une occasion inclusive de coopérer autour d'un objectif pratique commun.\n\n## Public\n\nMineurs non accompagnés vivant dans une structure d'accueil pour enfants et familles (KFAA), en particulier des adolescents et des jeunes ayant différents niveaux de maîtrise du grec et de l'anglais.\n\n## Déroulement\n\n1) Courte introduction accessible aux arbres, à la biodiversité, au climat et à l'importance de prendre soin des espaces partagés. 2) Expliquer le processus de plantation et les règles de sécurité. 3) Répartir les participants en petits groupes mixtes et distribuer des tâches simples. 4) Préparer le sol et planter les arbres avec l'aide du personnel et des organisations partenaires. 5) Arroser et protéger les arbres nouvellement plantés. 6) Terminer par une courte réflexion/discussion collective sur ce que les participants ont fait, pourquoi c'est important et quelles autres actions environnementales ils peuvent mener.\n\n- Durée : 30–60 min\n- Taille du groupe : groupe\n\n## Compétences\n\nAnimation de groupe de base ; capacité à transmettre des consignes simples à des adolescents plurilingues ; connaissances de base sur la plantation sûre d'arbres et le soin de l'environnement ; coordination avec l'organisation partenaire/le site ; protection des mineurs et conscience des risques.\n\n## Matériel\n\n- Fournitures de plantation\n- Kit de plantation d'arbres\n- Outils de jardinage\n\n## Consignes\n\n- Activité de groupe, en présentiel et en plein air\n- 30 à 60 min, durée adaptable selon le site, la saison, le nombre de participants et les arbres/matériaux disponibles\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Compass (Akrini), European Expression et le club Aristomachos.",
    "en": "## Presentation\n\nAn experiential environmental education activity designed to involve unaccompanied minors in a concrete local sustainability action. Through planting trees together, young people connect environmental responsibility with active citizenship, teamwork and care for their shared environment. The activity also creates an inclusive opportunity for minors from different cultural and linguistic backgrounds to cooperate around a common practical goal.\n\n## Audience\n\nUnaccompanied minors living in a Child and Family Accommodation Facility (KFAA), particularly adolescents and young people with different levels of Greek/English language proficiency.\n\n## How it runs\n\n1) Short, accessible introduction to trees, biodiversity, climate and the importance of caring for shared spaces. 2) Explain the planting process and safety rules. 3) Divide participants into small mixed groups and distribute simple tasks. 4) Prepare the soil and plant the trees with support from staff/partner organisations. 5) Water and protect the newly planted trees. 6) Finish with a short reflection/community discussion on what the participants did, why it matters and what other environmental actions they can take.\n\n- Duration: 30–60 min\n\n## Skills\n\nBasic group facilitation; ability to communicate simple instructions to multilingual adolescents; basic knowledge of safe tree planting and environmental care; coordination with the partner organisation/site; safeguarding and risk-awareness.\n\n## Materials\n\n- Planting supplies\n- Tree planting kit\n- Gardening tools\n\n## Guidelines\n\n- In-person, outdoor, group activity\n- 30-60 min, duration can be adapted to the site, season, number of participants and available trees/materials\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Compass (Akrini), European Expression et le club Aristomachos."
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "land-regeneration",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.facebook.com/kinonikoekav",
     "title": "facebook.com/kinonikoekav"
    }
   ],
   "publisher": "kfaa",
   "uses": []
  },
  {
   "id": "agora-131",
   "page": 131,
   "source_language": "en",
   "title": {
    "fr": "Clean Neraida : action de jeunes pour une communauté durable",
    "en": "Clean Neraida: Youth Action for a Sustainable Community"
   },
   "summary": {
    "fr": "Opération de nettoyage bénévole menée par des jeunes dans le secteur de Neraida, qui développe la sensibilisation à l'environnement, le travail d'équipe et la responsabilité pour une communauté plus propre et plus durable.",
    "en": "A youth-led volunteer clean-up in the Neraida area that builds environmental awareness, teamwork and responsibility for a cleaner, more sustainable community."
   },
   "description": {
    "fr": "## Présentation\n\nL'activité vise à sensibiliser à l'environnement et à promouvoir la citoyenneté active par une action pratique menée par les jeunes. Les participants développent le travail d'équipe, la coopération et la résolution de problèmes tout en prenant la responsabilité de la propreté et de la durabilité de leur communauté locale.\n\n## Public\n\nMineurs non accompagnés et autres jeunes en structure d'accueil ou d'éducation. L'activité peut être adaptée à différents âges, niveaux de langue et besoins d'apprentissage.\n\n## Déroulement\n\nL'activité associe sensibilisation à l'environnement et action bénévole concrète de nettoyage dans le secteur de Neraida. Les participants discutent des effets des déchets sauvages, s'organisent en petits groupes, puis collectent et trient les déchets tout en développant le travail d'équipe et le sens des responsabilités. L'activité se termine par une réflexion sur les résultats et sur les façons dont les participants peuvent continuer à contribuer à une communauté plus propre et plus durable.\n\n- Durée : 1–2 h\n- Taille du groupe : petites équipes\n\n## Compétences\n\nTravail d'équipe et coopération, communication, résolution de problèmes, tri de base des déchets et sensibilisation à l'environnement.\n\n## Matériel\n\n- Gants et sacs de nettoyage\n- Pinces de ramassage ou autre équipement de nettoyage adapté\n- Informations sur le recyclage et le tri des déchets\n- Affiches ou supports visuels simples de sensibilisation à l'environnement\n- Photographies ou documentation de l'activité (facultatif)\n- Courte liste de réflexion ou d'actions pour les participants\n\n## Consignes\n\n- En groupe, avec de petites équipes qui travaillent ensemble\n- Environ 1 à 2 heures, selon la taille du groupe, la zone à nettoyer et la quantité de déchets collectés",
    "en": "## Presentation\n\nThe activity aims to raise environmental awareness and promote active citizenship through practical youth-led action. Participants develop teamwork, cooperation, and problem-solving skills while taking responsibility for the cleanliness and sustainability of their local community.\n\n## Audience\n\nUnaccompanied minors and other young people in accommodation/educational settings. The activity can be adapted to different ages, language levels and learning needs.\n\n## How it runs\n\nThe activity combines environmental awareness with a hands-on volunteer cleaning action in the Neraida area. Participants discuss the impacts of litter, organise into small groups, and collect and separate waste while developing teamwork and responsibility. The activity concludes with reflection on the results and ways participants can continue contributing to a cleaner and more sustainable community.\n\n- Duration: 1–2 h\n\n## Skills\n\nTeamwork and cooperation, communication, problem-solving, and basic waste sorting and environmental awareness.\n\n## Materials\n\n- Cleaning gloves and bags\n- Litter pickers or other appropriate cleaning equipment\n- Recycling and waste-separation information\n- Simple environmental awareness posters or visual materials\n- Optional photographs or documentation of the activity\n- Short reflection or action checklist for participants\n\n## Guidelines\n\n- Group-based, with small teams working collaboratively\n- Approximately 1–2 hours, depending on the size of the group, the area being cleaned and the amount of waste collected"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "new-gatherings",
    "land-regeneration"
   ],
   "facets": [
    {
     "code": "quartier_commune",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.facebook.com/kinonikoekav",
     "title": "facebook.com/kinonikoekav"
    }
   ],
   "publisher": "kfaa",
   "uses": [
    "clube"
   ]
  },
  {
   "id": "agora-132",
   "page": 132,
   "source_language": "en",
   "title": {
    "fr": "EcoMfeti : confettis écologiques et bioéconomie",
    "en": "EcoMfeti: Creative Engagement with Bioeconomy and Environmental Sustainability"
   },
   "summary": {
    "fr": "Atelier créatif où des jeunes fabriquent des confettis écologiques pour le carnaval de Kozani, et découvrent le réemploi, l'économie circulaire et la bioéconomie.",
    "en": "A creative workshop where young people make eco-friendly confetti for the Kozani Carnival, learning about reuse, the circular economy and the bioeconomy."
   },
   "description": {
    "fr": "## Présentation\n\nCette activité créative et pratique initie les jeunes à la durabilité environnementale et aux principes de l'économie circulaire et de la bioéconomie par la fabrication et l'utilisation de confettis écologiques. En transformant des matériaux en un produit utile et agréable pour le carnaval de Kozani et les « Jeux des sourds », les participants explorent le réemploi et l'efficacité des ressources tout en développant créativité, travail d'équipe, curiosité et responsabilité environnementale.\n\n## Public\n\nMineurs non accompagnés et autres jeunes en structure d'accueil ou d'éducation. L'activité peut être adaptée à différents âges, niveaux de langue et besoins d'apprentissage.\n\n## Déroulement\n\n1) Introduire l'idée de durabilité, d'économie circulaire et de bioéconomie à l'aide d'exemples simples. 2) Présenter les matériaux ou objets à utiliser. 3) Inviter les participants à travailler en petits groupes et à développer une idée ou un produit créatif. 4) Créer/transformer les matériaux choisis. 5) Présenter les résultats au groupe. 6) Discuter de ce qui a été réemployé, de l'intérêt environnemental de cette démarche et de la façon dont des idées similaires pourraient s'appliquer dans la vie quotidienne.\n\n- Durée : variable\n- Taille du groupe : petites équipes\n\n## Compétences\n\nCompétences de base en animation et en atelier créatif ; capacité à expliquer des notions environnementales dans un langage simple ; capacité à encourager la participation et le travail d'équipe ; compréhension de base des notions d'économie circulaire et de bioéconomie.\n\n## Matériel\n\nMatériaux naturels/réutilisables, ciseaux, perforatrices, bacs de tri, surfaces de travail, et papier/cartes pour les présentations\n\n## Consignes\n\n- De préférence en présentiel et en groupe, avec de petites équipes qui travaillent ensemble\n- La durée de l'atelier dépend du nombre de participants et de la disponibilité des matériaux",
    "en": "## Presentation\n\nThis creative, hands-on activity introduces young people to environmental sustainability and circular and bioeconomy principles through the making and use of eco-friendly confetti. By transforming materials into a useful and enjoyable product for the Kozani Carnival and the “Sourd Games,” participants explore reuse and resource efficiency while developing creativity, teamwork, curiosity, and environmental responsibility.\n\n## Audience\n\nUnaccompanied minors and other young people in accommodation/educational settings. The activity can be adapted to different ages, language levels and learning needs.\n\n## How it runs\n\n1) Introduce the idea of sustainability, circular economy and bioeconomy through simple examples. 2) Present the materials or objects to be used. 3) Invite participants to work in small groups and develop a creative idea or product. 4) Create/transform the selected materials. 5) Present the results to the group. 6) Discuss what was reused, why this is environmentally useful and how similar ideas could be applied in everyday life.\n\n## Skills\n\nBasic facilitation and creative-workshop skills; ability to explain environmental concepts in simple language; capacity to encourage participation and teamwork; basic understanding of circular economy/bioeconomy concepts.\n\n## Materials\n\nNatural/reusable materials, scissors, paper punches, sorting containers, work surfaces, and paper/cards for presentations\n\n## Guidelines\n\n- Preferably in-person and group-based, with small teams working collaboratively\n- The duration of the workshop depends on the number of the participants and the availability of materials"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "new-economic-models",
    "arts-culture",
    "low-tech"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://www.facebook.com/kinonikoekav",
     "title": "facebook.com/kinonikoekav"
    }
   ],
   "publisher": "kfaa",
   "uses": [
    "clube"
   ]
  },
  {
   "id": "agora-133",
   "page": 133,
   "source_language": "en",
   "title": {
    "fr": "Le coût caché de l'IA",
    "en": "The Hidden Cost of AI"
   },
   "summary": {
    "fr": "Projet où des groupes d'élèves promeuvent le recyclage localement et utilisent des outils d'IA pour s'informer, tout en calculant l'empreinte énergétique et en eau de leur propre usage de l'IA.",
    "en": "A project in which student groups promote recycling locally and use AI tools to research it, while calculating the energy and water footprint of their own AI use."
   },
   "description": {
    "fr": "## Présentation\n\nLes élèves travaillent en quatre groupes pour promouvoir le recyclage et explorer son impact environnemental. Deux groupes repèrent les bacs de recyclage locaux et informent la communauté de leur emplacement et de leur bon usage. Les deux autres groupes utilisent des outils d'IA comme ChatGPT Edu pour rechercher des méthodes de recyclage. Avant d'interroger l'IA, ils discutent et préparent leurs questions sur papier pour limiter l'usage inutile de ressources. Ils calculent ensuite l'empreinte énergétique de leurs interactions avec l'IA, par exemple l'eau utilisée pour refroidir les serveurs. Enfin, tous les groupes créent des bandes dessinées numériques ou des storyboards pour comparer leurs approches et proposer ensemble des solutions à un problème environnemental réel ou futur de leur région.\n\n## Public\n\nÉlèves de 15 à 18 ans, jeunes et adultes\n\n## Déroulement\n\nRepérer les bacs de recyclage de la zone locale. Informer le public de leur emplacement et de leur bon usage (2 groupes, en présentiel). 2 autres groupes utilisent ChatGPT Edu pour explorer les méthodes de recyclage. Discuter et formuler les questions sur papier avant d'utiliser l'IA, afin de réduire les ressources informatiques inutiles et l'impact environnemental. Utiliser l'IA pour estimer l'empreinte environnementale de leurs questions (par ex. l'eau utilisée pour le refroidissement des serveurs). Créer une bande dessinée numérique, un roman graphique ou un storyboard. Comparer les deux approches. Collaborer sur des solutions à un problème environnemental réel ou futur de la zone locale.\n\n- Durée : 10–12 h (6 séances de 2 h), extensible à l'année\n- Taille du groupe : 20–40\n\n## Compétences\n\nCompétences de base en animation et en atelier créatif ; capacité à expliquer des notions environnementales dans un langage simple ; capacité à encourager la participation et le travail d'équipe ; connaissances de base de plateformes comme chat.gpt edu, Edugenius, eduaide. AI, Gemini for Education, et des storyboards.\n\n## Matériel\n\nTéléphone portable / tablette\n\n## Consignes\n\n- Formation mixte (en présentiel et en ligne)\n- Environ 1 à 2 classes, 20 à 40 participants\n- 10 à 12 heures, 6 séances de deux heures\n- Peut être prolongé en un projet sur toute l'année\n\n## Sources citées\n\nCitées par la fiche AGORA, sans page sur changethegame : Lycée de Velvento.",
    "en": "## Presentation\n\nStudents work in four groups to promote recycling and explore its environmental impact. Two groups identify local recycling bins and inform the community about their location and proper use. The other two groups use AI tools like ChatGPT Edu to research recycling methods. Before querying AI, they discuss and prepare questions on paper to minimize unnecessary resource use. They then calculate the energy footprint of their AI interactions, such as the water used to cool servers. Finally, all groups create digital comics or storyboards to compare their approaches and collaboratively propose solutions to a real or future environmental issue in their area.\n\n## Audience\n\nStudents aged 15-18, young people and adults\n\n## How it runs\n\nIdentify recycling bins in the local area. Inform the public about their location and proper use (2 groups, in person). 2 other groups use ChatGPT Edu to explore recycling methods. Discuss and formulate questions on paper before using AI, reducing unnecessary computing resources and environmental impact. Use AI to estimate the environmental footprint of their questions (e.g. water used for server cooling). Create a digital comic, graphic novel, or storyboard. Compare the two approaches. Collaborate on solutions to a real or future environmental problem in the local area.\n\n- Group size: 20–40\n\n## Skills\n\nBasic facilitation and creative-workshop skills; ability to explain environmental concepts in simple language; capacity to encourage participation and teamwork; basic knowledge of platforms like chat.gpt edu, Edugenius, eduaide. AI, Gemini for Education, storyboards.\n\n## Materials\n\nMobile phone / tablet\n\n## Guidelines\n\n- Blended learning (in-person and online)\n- Approximately 1–2 classes, 20-40 participants\n- 10–12 hours, 6 two-hour sessions\n- Can be extended into a year-long project\n\n## Sources\n\nNamed in the AGORA card, without a page on changethegame: Lycée de Velvento."
   },
   "audiences": [
    "jeunes",
    "étudiants"
   ],
   "topics": [
    "ai",
    "transformative-education"
   ],
   "facets": [
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [],
   "publisher": null,
   "uses": []
  },
  {
   "id": "agora-134",
   "page": 134,
   "source_language": "en",
   "title": {
    "fr": "Approche écologique de l'enseignement multilingue inclusif",
    "en": "An Ecological Approach to Inclusive Multilingual Teaching"
   },
   "summary": {
    "fr": "Atelier inclusif qui associe apprentissage multilingue, éducation à l'environnement et compétences numériques : les apprenants identifient des plantes avec Google Lens et créent ensemble un herbier numérique multilingue.",
    "en": "An inclusive workshop combining multilingual learning, environmental education and digital skills, where learners identify plants with Google Lens and build a shared multilingual digital plant book."
   },
   "description": {
    "fr": "## Présentation\n\nUn atelier inclusif par l'expérience qui associe apprentissage multilingue, éducation à l'environnement, sensibilisation interculturelle et compétences numériques. Les apprenants explorent leurs identités linguistiques, observent et identifient des plantes grâce à Google Lens et créent ensemble un herbier numérique multilingue. L'activité favorise la participation, la sensibilisation aux langues et à l'environnement, la culture numérique et le respect de la diversité linguistique et culturelle.\n\n## Public\n\nAdolescents réfugiés / non accompagnés ayant un niveau d'anglais débutant ou très faible.\n\n## Déroulement\n\nNotre paysage linguistique – Introduction aux langues et aux répertoires linguistiques des participants. Mes langues, mon identité – Activité de silhouette corporelle qui rend les langues visibles. Une forêt d'identités multiples – Exploration des plantes, de la nature et de différents points de vue culturels. Sortie sur le terrain : observer, découvrir et identifier – Observation et photographie des plantes, et usage critique de Google Lens pour les identifier. Mon premier herbier numérique – Création d'une collection numérique multilingue de plantes, réalisée en commun. Une plante et ses histoires – Partage facultatif de liens linguistiques ou culturels avec une plante. Présentation et réflexion – Présentation des fiches de plantes en anglais simple et réflexion collective.\n\n- Durée : 2–3 h\n- Taille du groupe : 10–20\n\n## Compétences\n\nCompétences de base en enseignement inclusif des langues, en éducation à l'environnement, en animation de groupe et en outils numériques. La connaissance des approches multilingues et interculturelles est un atout.\n\n## Matériel\n\nTéléphone portable / tablette\n\n## Consignes\n\n- Activité de groupe / en petits groupes / en présentiel\n- Convient à environ 10 à 20 participants\n- L'atelier peut durer de 2 à 3 heures",
    "en": "## Presentation\n\nAn experiential and inclusive workshop combining multilingual learning, environmental education, intercultural awareness, and digital skills. Learners explore their linguistic identities, observe and identify plants, through google lens and create a collaborative multilingual digital plant book. The activity promotes participation, language awareness, environmental awareness, digital literacy, and respect for linguistic and cultural diversity.\n\n## Audience\n\nRefugee / unaccompanied adolescents with beginner or very low English proficiency.\n\n## How it runs\n\nOur Linguistic Landscape – Introduction to participants’ languages and linguistic repertoires. My Languages, My Identity – Body silhouette activity making languages visible. A Forest of Multiple Identities – Exploring plants, nature, and different cultural perspectives. Field Trip: Observe, Discover & Identify – Observing and photographing plants and using Google Lens critically for identification. My First Digital Plant Book – Creating a collaborative multilingual digital plant collection. A Plant and Its Stories – Sharing optional linguistic or cultural connections with a plant. Presentation & Reflection – Presenting plant entries using simple English and reflecting collectively.\n\n- Duration: 2–3 h\n- Group size: 10–20\n\n## Skills\n\nBasic skills in inclusive language teaching, environmental education, group facilitation, and digital tools. Knowledge of multilingual and intercultural approaches is beneficial.\n\n## Materials\n\nMobile phone / tablet\n\n## Guidelines\n\n- Group activity / small groups / in-person\n- Suitable for approximately 10–20 participants\n- The duration of the workshop could take 2 to 3 hours"
   },
   "audiences": [
    "jeunes"
   ],
   "topics": [
    "transformative-education",
    "house-of-nature"
   ],
   "facets": [
    {
     "code": "biodiversite",
     "kind": "hazard"
    },
    {
     "code": "collectif",
     "kind": "scale"
    },
    {
     "code": "libre",
     "kind": "usage"
    }
   ],
   "links": [
    {
     "url": "https://lens.google",
     "title": "lens.google"
    },
    {
     "url": "https://docs.google.com/forms/d/e/1FAIpQLSeUeZ23gRPs7mCmVZ_Ol2Z5BiWUbo4QVIpBXBAWfk0iSn2_OA/viewform?usp=preview",
     "title": "docs.google.com/forms/d/e/1FAIpQLSeUeZ23gRPs7mCmVZ_Ol2Z5BiWUbo4QVIpBXBAWfk0iSn2_OA/viewform"
    }
   ],
   "publisher": "velvento",
   "uses": [
    "kfaa"
   ]
  }
 ]
}
$agora_data$::jsonb;
  c_license text;
  v_agent_id uuid;
  s jsonb;
  c jsonb;
  v_name text;
  v_id uuid;
  v_type text;
  v_match_type text;
  v_match_id uuid;
  v_site text;
  v_mid uuid;
  v_res jsonb;
  v_note text;
  v_last_note text;
  m public.methodologies%ROWTYPE;
  v_topics uuid[];
  v_audiences text[];
  v_pub_guild uuid;
  v_pub_company uuid;
  v_missing text[];
  v_n integer;
  -- Compteurs du résumé
  n_created integer := 0;
  n_updated integer := 0;
  n_unchanged integer := 0;
  n_edited integer := 0;
  n_deleted integer := 0;
  n_src_created_company integer := 0;
  n_src_created_guild integer := 0;
  n_src_again integer := 0;
  n_src_reused integer := 0;
  n_src_gone integer := 0;
  v_country_id uuid;
  v_x text;
  n_country_links integer := 0;
  n_country_missing integer := 0;
  n_country_unknown integer := 0;
  n_ctg_ok integer := 0;
  n_ctg_missing integer := 0;
  n_publishers integer := 0;
  n_uses integer := 0;
  n_docs integer := 0;
BEGIN
  IF v_steward IS NULL THEN
    RAISE EXCEPTION 'v_steward est vide : indiquez en tête du script l''identifiant de profil (user_id) de la personne gardienne des fiches.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_steward) THEN
    RAISE EXCEPTION 'v_steward (%) ne correspond à aucun profil.', v_steward;
  END IF;
  IF to_regprocedure('public.import_methodology_card(uuid, text, jsonb, jsonb, jsonb, uuid, text, text, text[], uuid[], jsonb, uuid, uuid, text)') IS NULL THEN
    RAISE EXCEPTION 'import_methodology_card manque : appliquer la migration 20270118100000_methodology_translations.';
  END IF;
  IF (SELECT count(*) FROM public.methodology_facets WHERE kind = 'usage') < 4 THEN
    RAISE EXCEPTION 'Facettes « usage » absentes : appliquer la migration 20270118190000_methodology_facets_more.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'guilds'
                 AND column_name = 'created_by_user_id' AND is_nullable = 'YES') THEN
    RAISE EXCEPTION 'guilds.created_by_user_id est obligatoire : appliquer d''abord la migration 20270118120000_company_to_guild.';
  END IF;
  IF to_regprocedure('public.actor_entity_match(text, text, uuid)') IS NULL THEN
    RAISE EXCEPTION 'actor_entity_match manque : appliquer la migration 20270117235000_guild_network.';
  END IF;

  c_license := v_data->>'license';
  v_agent_id := (v_data->'agent'->>'id')::uuid;

  -- Correspondance clé de source → page (pour ce lancement seulement).
  CREATE TEMP TABLE agora_map (key text PRIMARY KEY, entity_type text, entity_id uuid, outcome text) ON COMMIT DROP;

  -- ─── 1. L'agent AGORA, géré par la personne gardienne (can_manage_agent : son créateur) ─────────────────────────
  IF NOT EXISTS (SELECT 1 FROM public.agents WHERE id = v_agent_id) THEN
    INSERT INTO public.agents (id, name, description, system_prompt, creator_user_id, owner_type, is_published,
      sync_enabled, agent_source)
    VALUES (v_agent_id, v_data->'agent'->>'name', v_data->'agent'->>'description', v_data->'agent'->>'system_prompt',
      v_steward, 'user', false, false, 'platform');
    RAISE NOTICE 'Agent AGORA créé (%), géré par la personne gardienne.', v_agent_id;
  END IF;

  -- ─── 2. Sources déjà sur changethegame ─────────────────────────────────────────────────────────────────────────
  FOR s IN SELECT value FROM jsonb_array_elements(v_data->'ctg') LOOP
    v_id := (s->>'id')::uuid;
    IF (s->>'type' = 'GUILD' AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = v_id AND NOT coalesce(g.is_deleted, false)))
       OR (s->>'type' = 'COMPANY' AND EXISTS (SELECT 1 FROM public.companies co WHERE co.id = v_id AND NOT coalesce(co.is_deleted, false))) THEN
      INSERT INTO agora_map VALUES (s->>'key', s->>'type', v_id, 'déjà sur changethegame');
      n_ctg_ok := n_ctg_ok + 1;
    ELSE
      INSERT INTO agora_map VALUES (s->>'key', s->>'type', NULL, 'introuvable');
      n_ctg_missing := n_ctg_missing + 1;
      RAISE NOTICE 'Source « % » : la page % est introuvable ou supprimée, aucun lien vers elle.', s->>'name', v_id;
    END IF;
  END LOOP;

  -- ─── 3. Autres sources : page existante (même nom normalisé ou même site), sinon page à revendiquer ────────────
  FOR s IN SELECT value FROM jsonb_array_elements(v_data->'sources') LOOP
    v_id := (s->>'id')::uuid;
    v_type := s->>'type';
    v_name := s->'names'->>0;
    v_site := s->>'website';

    -- Déjà créée par un lancement précédent (identifiant fixe).
    IF (v_type = 'COMPANY' AND EXISTS (SELECT 1 FROM public.companies WHERE id = v_id))
       OR (v_type = 'GUILD' AND EXISTS (SELECT 1 FROM public.guilds WHERE id = v_id)) THEN
      IF (v_type = 'COMPANY' AND EXISTS (SELECT 1 FROM public.companies WHERE id = v_id AND NOT coalesce(is_deleted, false)))
         OR (v_type = 'GUILD' AND EXISTS (SELECT 1 FROM public.guilds WHERE id = v_id AND NOT coalesce(is_deleted, false))) THEN
        INSERT INTO agora_map VALUES (s->>'key', v_type, v_id, 'déjà importée');
        n_src_again := n_src_again + 1;
    -- Pays seulement, jamais la ville (PA, 2026-12-14) ; aucun territoire créé ; une page qui a déjà un territoire
    -- (ajouté depuis, ou par sa revendication) n'est pas touchée. Les pages existantes reprises ne passent pas ici.
    IF s->>'country' IS NULL THEN
      n_country_unknown := n_country_unknown + 1;
      RAISE NOTICE 'Source « % » : pays inconnu dans les données, pas de territoire.', v_name;
    ELSE
      SELECT t.id INTO v_country_id FROM public.territories t
      WHERE t.official_code = s->>'country' AND NOT coalesce(t.is_deleted, false) LIMIT 1;
      IF v_country_id IS NULL THEN
        n_country_missing := n_country_missing + 1;
        RAISE NOTICE 'Source « % » : pays % absent des territoires (official_code), pas de lien.', v_name, s->>'country';
      ELSIF v_type = 'COMPANY' THEN
        IF NOT EXISTS (SELECT 1 FROM public.company_territories WHERE company_id = v_id) THEN
          INSERT INTO public.company_territories (company_id, territory_id, is_primary, relation_type)
          VALUES (v_id, v_country_id, true, 'LOCATED_IN');
          n_country_links := n_country_links + 1;
        END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM public.guild_territories WHERE guild_id = v_id) THEN
        INSERT INTO public.guild_territories (guild_id, territory_id, is_primary, relation_type)
        VALUES (v_id, v_country_id, true, 'LOCATED_IN')
        ON CONFLICT (guild_id, territory_id) DO NOTHING;
        n_country_links := n_country_links + 1;
      END IF;
    END IF;
      ELSE
        INSERT INTO agora_map VALUES (s->>'key', v_type, NULL, 'supprimée depuis l''import');
        n_src_gone := n_src_gone + 1;
        RAISE NOTICE 'Source « % » : sa page importée a été supprimée depuis, laissée de côté.', v_name;
      END IF;
      CONTINUE;
    END IF;

    -- Une page qui existe déjà : même nom normalisé, ou même site quand le site prouve l'identité.
    v_match_type := NULL;
    v_match_id := NULL;
    FOR v_name IN SELECT value FROM jsonb_array_elements_text(s->'names') LOOP
      SELECT am.entity_type, am.entity_id INTO v_match_type, v_match_id
      FROM public.actor_entity_match(v_name, CASE WHEN (s->>'match_site')::boolean THEN v_site END, NULL) am;
      EXIT WHEN v_match_id IS NOT NULL;
    END LOOP;
    -- Le nom grec seul, tel quel (sans casse) : actor_entity_match n'en garde aucune lettre.
    IF v_match_id IS NULL THEN
      FOR v_x IN SELECT value FROM jsonb_array_elements_text(coalesce(s->'exact_names', '[]'::jsonb)) LOOP
        SELECT x.etype, x.id INTO v_match_type, v_match_id FROM (
          SELECT 'GUILD'::text AS etype, g.id, g.created_at FROM public.guilds g
          WHERE lower(btrim(g.name)) = lower(btrim(v_x)) AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
          UNION ALL
          SELECT 'COMPANY', c.id, c.created_at FROM public.companies c
          WHERE lower(btrim(c.name)) = lower(btrim(v_x)) AND NOT coalesce(c.is_deleted, false)
        ) x ORDER BY (x.etype = 'GUILD') DESC, x.created_at LIMIT 1;
        EXIT WHEN v_match_id IS NOT NULL;
      END LOOP;
    END IF;
    v_name := s->'names'->>0;
    IF v_match_id IS NOT NULL THEN
      INSERT INTO agora_map VALUES (s->>'key', v_match_type, v_match_id, 'page existante reprise');
      n_src_reused := n_src_reused + 1;
      RAISE NOTICE 'Source « % » : page existante reprise (% %).', v_name, v_match_type, v_match_id;
      CONTINUE;
    END IF;

    IF v_type = 'COMPANY' THEN
      -- Comme create_actor_company : sans gestionnaire ni membre, à revendiquer ; ni image ni texte de remplissage.
      INSERT INTO public.companies (id, name, website_url, description, awaiting_claim)
      VALUES (v_id, v_name, v_site, nullif(s->>'description', ''), true);
      INSERT INTO public.actor_company_origins (company_id, user_id) VALUES (v_id, v_steward) ON CONFLICT DO NOTHING;
      INSERT INTO agora_map VALUES (s->>'key', 'COMPANY', v_id, 'organisation créée');
      n_src_created_company := n_src_created_company + 1;
    ELSE
      -- Comme agent-sync, mais sans compte : guilde importée par l'agent AGORA, à revendiquer (claimed_at vide), sans
      -- créateur ni membre (20270118120000) : personne n'en est responsable, ni admin, ni membre par
      -- ensure_guild_creator_membership. claim_auto_guild l'accepte (auto_created_by_agent_id) ; la personne qui
      -- gère l'agent et les admins de la plateforme décident (can_decide_guild_claim, decide_guild_claim).
      -- claim_origin_company_id reste vide : ce n'est pas une organisation transformée.
      INSERT INTO public.guilds (id, name, description, type, created_by_user_id, is_approved, is_draft,
        public_visibility, website_url, is_physical_place, auto_created_by_agent_id, claimed_at, claim_origin_company_id)
      VALUES (v_id, v_name, NULL, 'GUILD', NULL, true, false, 'public', v_site, true, v_agent_id, NULL, NULL);
      INSERT INTO public.agent_external_refs (agent_id, external_id, entity_type, entity_id)
      VALUES (v_agent_id, 'agora-source:' || (s->>'key'), 'guild', v_id)
      ON CONFLICT (agent_id, external_id, entity_type) DO NOTHING;
      INSERT INTO agora_map VALUES (s->>'key', 'GUILD', v_id, 'lieu créé');
      n_src_created_guild := n_src_created_guild + 1;
    END IF;
    -- Pays seulement, jamais la ville (PA, 2026-12-14) ; aucun territoire créé ; une page qui a déjà un territoire
    -- (ajouté depuis, ou par sa revendication) n'est pas touchée. Les pages existantes reprises ne passent pas ici.
    IF s->>'country' IS NULL THEN
      n_country_unknown := n_country_unknown + 1;
      RAISE NOTICE 'Source « % » : pays inconnu dans les données, pas de territoire.', v_name;
    ELSE
      SELECT t.id INTO v_country_id FROM public.territories t
      WHERE t.official_code = s->>'country' AND NOT coalesce(t.is_deleted, false) LIMIT 1;
      IF v_country_id IS NULL THEN
        n_country_missing := n_country_missing + 1;
        RAISE NOTICE 'Source « % » : pays % absent des territoires (official_code), pas de lien.', v_name, s->>'country';
      ELSIF v_type = 'COMPANY' THEN
        IF NOT EXISTS (SELECT 1 FROM public.company_territories WHERE company_id = v_id) THEN
          INSERT INTO public.company_territories (company_id, territory_id, is_primary, relation_type)
          VALUES (v_id, v_country_id, true, 'LOCATED_IN');
          n_country_links := n_country_links + 1;
        END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM public.guild_territories WHERE guild_id = v_id) THEN
        INSERT INTO public.guild_territories (guild_id, territory_id, is_primary, relation_type)
        VALUES (v_id, v_country_id, true, 'LOCATED_IN')
        ON CONFLICT (guild_id, territory_id) DO NOTHING;
        n_country_links := n_country_links + 1;
      END IF;
    END IF;
  END LOOP;

  -- ─── 4. Les fiches ─────────────────────────────────────────────────────────────────────────────────────────────
  FOR c IN SELECT value FROM jsonb_array_elements(v_data->'cards') LOOP
    v_note := 'import AGORA ' || (c->>'id');

    SELECT coalesce(array_agg(t.id ORDER BY t.id), '{}') INTO v_topics
    FROM public.topics t
    WHERE t.slug IN (SELECT jsonb_array_elements_text(c->'topics')) AND NOT coalesce(t.is_deleted, false);
    SELECT coalesce(array_agg(x.slug), '{}') INTO v_missing FROM jsonb_array_elements_text(c->'topics') AS x(slug)
    WHERE NOT EXISTS (SELECT 1 FROM public.topics t WHERE t.slug = x.slug AND NOT coalesce(t.is_deleted, false));
    IF cardinality(v_missing) > 0 THEN
      RAISE NOTICE 'Fiche % : maison(s) introuvable(s) dans topics : %', c->>'id', v_missing;
    END IF;
    v_audiences := ARRAY(SELECT jsonb_array_elements_text(c->'audiences'));

    v_pub_guild := NULL;
    v_pub_company := NULL;
    SELECT CASE WHEN am.entity_type = 'GUILD' THEN am.entity_id END, CASE WHEN am.entity_type = 'COMPANY' THEN am.entity_id END
      INTO v_pub_guild, v_pub_company
    FROM agora_map am WHERE am.key = c->>'publisher' AND am.entity_id IS NOT NULL;

    SELECT v.methodology_id INTO v_mid FROM public.methodology_versions v
    WHERE v.note = v_note ORDER BY v.created_at LIMIT 1;

    IF v_mid IS NULL THEN
      v_res := public.import_methodology_card(
        p_user => v_steward, p_source_language => c->>'source_language', p_title_i18n => c->'title',
        p_summary_i18n => c->'summary', p_description_i18n => c->'description', p_methodology_id => NULL,
        p_cover_image_url => NULL, p_license => c_license, p_audiences => v_audiences, p_topic_ids => v_topics,
        p_facets => c->'facets', p_publisher_guild_id => v_pub_guild, p_publisher_company_id => v_pub_company,
        p_note => v_note);
      v_mid := (v_res->>'id')::uuid;
      n_created := n_created + 1;
      IF v_pub_guild IS NOT NULL OR v_pub_company IS NOT NULL THEN n_publishers := n_publishers + 1; END IF;
    ELSE
      SELECT * INTO m FROM public.methodologies WHERE id = v_mid;
      IF m.id IS NULL OR m.is_deleted THEN
        n_deleted := n_deleted + 1;
        RAISE NOTICE 'Fiche % : retirée de changethegame depuis l''import, laissée telle quelle.', c->>'id';
        CONTINUE;
      END IF;
      SELECT v.note INTO v_last_note FROM public.methodology_versions v
      WHERE v.methodology_id = v_mid AND v.version = m.current_version;
      IF v_last_note IS DISTINCT FROM v_note THEN
        -- Quelqu'un a modifié la fiche après l'import : son texte n'est pas écrasé.
        n_edited := n_edited + 1;
        RAISE NOTICE 'Fiche % (%) : modifiée depuis l''import, texte laissé tel quel.', c->>'id', m.slug;
      ELSIF m.source_language = c->>'source_language' AND m.title_i18n = c->'title'
        AND m.summary_i18n = c->'summary' AND m.description_i18n = c->'description' AND m.license = c_license
        AND m.audiences = v_audiences
        AND coalesce((SELECT array_agg(mt.topic_id ORDER BY mt.topic_id) FROM public.methodology_topics mt
                      WHERE mt.methodology_id = v_mid), '{}') = v_topics
        AND coalesce((SELECT array_agg(fv.kind || ':' || fv.code ORDER BY fv.kind, fv.code) FROM public.methodology_facet_values fv
                      WHERE fv.methodology_id = v_mid), '{}')
          = coalesce((SELECT array_agg((e->>'kind') || ':' || (e->>'code') ORDER BY e->>'kind', e->>'code')
                      FROM jsonb_array_elements(c->'facets') e), '{}') THEN
        n_unchanged := n_unchanged + 1;
      ELSE
        PERFORM public.import_methodology_card(
          p_user => v_steward, p_source_language => c->>'source_language', p_title_i18n => c->'title',
          p_summary_i18n => c->'summary', p_description_i18n => c->'description', p_methodology_id => v_mid,
          p_cover_image_url => m.cover_image_url, p_license => c_license, p_audiences => v_audiences,
          p_topic_ids => v_topics, p_facets => c->'facets', p_publisher_guild_id => NULL,
          p_publisher_company_id => NULL, p_note => v_note);
        n_updated := n_updated + 1;
      END IF;
    END IF;

    -- Structure éditrice : posée à la création ; ajoutée plus tard seulement si la fiche n'en a toujours aucune
    -- (un lieu créé à un lancement suivant, par exemple). Une éditrice déjà posée n'est jamais remplacée.
    IF v_pub_guild IS NOT NULL OR v_pub_company IS NOT NULL THEN
      UPDATE public.methodologies SET publisher_guild_id = v_pub_guild, publisher_company_id = v_pub_company, updated_at = now()
      WHERE id = v_mid AND publisher_guild_id IS NULL AND publisher_company_id IS NULL;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      n_publishers := n_publishers + v_n;
    END IF;

    -- Structures qui l'utilisent (citées par la fiche), jamais l'éditrice elle-même.
    INSERT INTO public.methodology_entity_uses (methodology_id, entity_type, entity_id, note, declared_by)
    SELECT v_mid, am.entity_type, am.entity_id, 'Citée par la fiche AGORA (import)', NULL
    FROM agora_map am
    WHERE am.key IN (SELECT jsonb_array_elements_text(c->'uses')) AND am.entity_id IS NOT NULL
      AND am.entity_id IS DISTINCT FROM v_pub_guild AND am.entity_id IS DISTINCT FROM v_pub_company
      AND NOT EXISTS (SELECT 1 FROM public.methodologies mm WHERE mm.id = v_mid
                      AND am.entity_id IN (mm.publisher_guild_id, mm.publisher_company_id))
    ON CONFLICT (methodology_id, entity_type, entity_id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    n_uses := n_uses + v_n;

    -- Liens de la fiche : documents de la méthodologie (une fois ; un document retiré n'est pas remis).
    INSERT INTO public.methodology_documents (methodology_id, kind, url, title, license, added_by)
    SELECT v_mid, 'link', l->>'url', l->>'title', c_license, v_steward
    FROM jsonb_array_elements(c->'links') l
    WHERE NOT EXISTS (SELECT 1 FROM public.methodology_documents d
                      WHERE d.methodology_id = v_mid AND lower(rtrim(d.url, '/')) = lower(rtrim(l->>'url', '/')));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    n_docs := n_docs + v_n;
  END LOOP;

  RAISE NOTICE '──── Import AGORA ────';
  RAISE NOTICE 'Fiches : % créées, % mises à jour, % inchangées, % modifiées depuis l''import (laissées), % retirées (laissées).',
    n_created, n_updated, n_unchanged, n_edited, n_deleted;
  RAISE NOTICE 'Pages de sources : % organisations créées, % lieux créés, % déjà importées, % pages existantes reprises, % supprimées depuis.',
    n_src_created_company, n_src_created_guild, n_src_again, n_src_reused, n_src_gone;
  RAISE NOTICE 'Pays des pages importées : % liens posés, % pays absents des territoires, % pages sans pays dans les données.',
    n_country_links, n_country_missing, n_country_unknown;
  RAISE NOTICE 'Sources déjà sur changethegame : % reliées, % introuvables.', n_ctg_ok, n_ctg_missing;
  RAISE NOTICE 'Liens ajoutés par ce lancement : % structures éditrices, % usages, % documents.', n_publishers, n_uses, n_docs;
END $agora_import$;

