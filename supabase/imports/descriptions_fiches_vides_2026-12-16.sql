-- Présentations des fiches sans un mot de description (demande de PA, 2026-12-16). Script de données, à exécuter une fois.
-- Textes courts écrits d'après le site de chaque structure, ou une source publique nommée en fin de texte.
-- N'écrit que si la description est encore vide et la fiche non supprimée : rejouable, n'écrase jamais un texte saisi.
-- 52 guildes, 44 organisations et 9 quêtes. Les textes des quêtes ne reprennent que leurs propres tâches et besoins.
-- Les fiches sans source fiable restent vides (aucune phrase type).
-- Aucune autre colonne n'est modifiée.
BEGIN;

UPDATE public.guilds g SET description = v.texte
FROM (VALUES
  -- Nod Makerspace
  ('300d1a29-be39-5be4-81e7-fa7f95de9037'::uuid, 'Premier makerspace de Roumanie, ouvert à Bucarest en 2015 dans une ancienne filature de coton par un groupe de créatifs. Le lieu réunit espaces de coworking, ateliers bois et métal, studios privés, salles d’événements et une bibliothèque de matériaux, pour les makers et entrepreneurs des industries créatives.

Source : nodmakerspace.ro'),
  -- La Friche la Belle de Mai
  ('3b71dc1a-c938-5346-84e8-faa4a2e286ba'::uuid, 'Fabrique d’art et de culture et espace de vie de 45 000 m² à Marseille. Des structures résidentes y créent, produisent et montrent leur travail, et le public y vient pour les spectacles, les expositions et la vie du lieu.

Source : lafriche.org'),
  -- ΚΠΕ Βελβεντού (KPE Velvento)
  ('36d76202-ca3e-5bea-ae58-7b73d6a8c084'::uuid, 'Centre d’éducation à l’environnement de Velvento, en Macédoine occidentale (Grèce), aujourd’hui réuni avec celui de Siatista. Il propose aux élèves du primaire et du secondaire, et à leurs enseignants, des programmes d’un ou plusieurs jours sur l’environnement et le développement durable.

Source : kpe.inedivim.gr (programme 2022-2023)'),
  -- ΚΠΕ Σιάτιστας (KPE Siatista)
  ('c2e488b7-b651-56da-bdca-2c24dc57075b'::uuid, 'Centre d’éducation à l’environnement de Siatista, en Macédoine occidentale (Grèce), aujourd’hui réuni avec celui de Velvento. Il propose aux élèves du primaire et du secondaire, et à leurs enseignants, des programmes d’un ou plusieurs jours sur l’environnement et le développement durable.

Source : kpe.inedivim.gr (programme 2022-2023)'),
  -- ΚΠΕ Ελευθερίου-Κορδελιού (KPE Eleftherio-Kordelio)
  ('453eb170-8070-5bf6-9b54-6f2050eddf4d'::uuid, 'Centre public d’éducation à l’environnement d’Eleftherio-Kordelio et Vertiskos, dans l’agglomération de Thessalonique (Grèce). Il conçoit des programmes pour les élèves et des formations pour les enseignants, et coordonne le réseau national « Ville durable », qui réunit des écoles primaires et secondaires.

Source : kpe.inedivim.gr, dipeira.gov.gr'),
  -- Team for the Planet
  ('3528c467-3997-4fd6-90cd-8f1de8c08667'::uuid, 'Entreprise citoyenne créée en 2019, d’abord sous le nom de Time for the Planet. Des particuliers et des entreprises y investissent pour financer cent innovations contre les gaz à effet de serre. Chaque actionnaire a une voix, quel que soit son apport, et le retour attendu se compte d’abord en émissions évitées ou captées.

Source : team-planet.com, maddyness.com'),
  -- Terre de Liens
  ('23581197-cde1-41a8-a5b7-93cde2ecb861'::uuid, 'Mouvement citoyen qui préserve les terres agricoles et aide des paysans à s’installer en bio. Il associe un réseau associatif présent partout en France, une entreprise d’investissement solidaire et une fondation reconnue d’utilité publique.

Source : terredeliens.org'),
  -- GERME
  ('b9e3b3c0-6dd4-468b-a631-4e5d2ac96d8e'::uuid, 'Réseau de managers, dont le nom signifie Groupes d’entraînement et de réflexion au management des entreprises. Ses membres se forment et progressent en groupe, par l’intelligence collective, pour concilier performance économique et progrès humain dans leur entreprise.

Source : germe.com'),
  -- Communauté CEC
  ('dddf0d16-71c8-4731-9df9-fa7462fc3a84'::uuid, 'Association d’intérêt général qui accompagne des collectifs de dirigeantes et de dirigeants : ensemble, ils transforment le modèle d’affaires de leur entreprise face aux défis environnementaux et sociaux du siècle.

Source : cec-impact.org'),
  -- La Fresque du Climat
  ('f9b9568b-6eb4-4c02-b139-729cd147e527'::uuid, 'Association qui diffuse l’atelier du même nom : en trois heures, un groupe reconstitue les causes et les conséquences du changement climatique, puis parle de ce qu’il peut faire. Des animatrices et animateurs formés le proposent au grand public, aux écoles et aux organisations.

Source : fresqueduclimat.org'),
  -- Institut des futurs souhaitables
  ('9ec98ae8-b296-4bd7-97d2-e6f09f9ee520'::uuid, 'École de prospective qui aide chacun à imaginer et à construire des futurs souhaitables. L’institut propose des formations, des accompagnements sur mesure et des activités d’intérêt général, avec des clés de lecture du présent et une place donnée à l’inspiration du vivant.

Source : futurs-souhaitables.org'),
  -- The Shifters
  ('cd9667d3-8616-47e6-9670-28d9db6cd6d4'::uuid, 'Association de bénévoles qui soutient le Shift Project, groupe de réflexion engagé pour la décarbonation de la société. Ses membres diffusent ses analyses, sensibilisent le public, animent des ateliers et agissent dans des groupes locaux partout en France.

Source : theshifters.org'),
  -- La Fresque de la Biodiversité
  ('87ac43e5-b43b-4dd8-b836-488c8ab7012b'::uuid, 'Atelier ludique et collaboratif pour comprendre la biodiversité : ce qu’elle est, ce qu’elle permet et ce qui la dégrade. Il s’appuie sur les travaux de l’IPBES, la plateforme scientifique internationale sur la biodiversité.

Source : fresquedelabiodiversite.org'),
  -- LPO
  ('f7e58eff-cb74-4931-80f4-a12f77f13b26'::uuid, 'Ligue pour la protection des oiseaux, association créée en 1912. Elle étudie et protège la biodiversité, gère des espaces naturels et mène des actions d’éducation à l’environnement, avec des refuges de jardin, des sorties et des sciences participatives.

Source : lpo.fr'),
  -- CJD
  ('bcb0359a-9a3f-4348-829f-f2f3f56c6507'::uuid, 'Centre des jeunes dirigeants, mouvement d’entrepreneurs fondé en 1938. Ses membres s’y forment entre pairs, expérimentent de nouvelles façons de diriger et défendent des entreprises plus responsables et plus durables.

Source : cjd.net'),
  -- makesense
  ('6b1fa460-23f5-463b-b7b3-81dcc095ceba'::uuid, 'Mouvement né en 2010 pour aider citoyens, entrepreneurs et organisations à passer à l’action. makesense crée des outils et des programmes de mobilisation collective au service d’une société inclusive et durable.

Source : makesense.org'),
  -- APM
  ('00ef0b56-f204-4078-b0a6-2396eff71a9c'::uuid, 'Association progrès du management, réseau de dirigeants d’entreprise fondé en 1987. Ses membres se retrouvent en clubs d’une vingtaine de personnes, une journée par mois, pour travailler un thème avec un expert.

Source : lejournaldesentreprises.com'),
  -- La Fresque des Nouveaux Récits
  ('a439dbdf-ee19-45e0-8213-bd72d70ad44b'::uuid, 'Atelier collaboratif et ludique qui aide à imaginer un futur désirable et compatible avec les limites planétaires. Il part du rôle des récits dans nos comportements et existe en version grand public et professionnelle.

Source : fresquedesnouveauxrecits.org'),
  -- Ticket for Change
  ('7b3e8cba-45b9-48bc-90a3-a8490355ca10'::uuid, 'École des pionniers du monde de demain. Depuis plus de dix ans, Ticket for Change accompagne des entrepreneurs, étudiants, dirigeants et salariés dans la réalisation de projets qui rendent la société plus juste et plus durable.

Source : ticketforchange.org'),
  -- Les AMAP (réseau Miramap)
  ('ca5f6652-9a15-4bc9-a2be-d50d1a344c32'::uuid, 'Mouvement interrégional des AMAP, les associations pour le maintien d’une agriculture paysanne. Une AMAP relie des habitants et des fermes locales autour d’une agriculture écologique et solidaire ; le réseau relie les AMAP, partage leurs expériences et porte leur parole.

Source : miramap.org'),
  -- Colibris
  ('85853e94-df55-4b69-9c80-161b494349cd'::uuid, 'Mouvement citoyen qui œuvre pour une société plus écologique et solidaire. Il soutient des initiatives locales, crée du lien et de la coopération dans les territoires et propose des ressources et des rencontres pour passer à l’action.

Source : colibris-lemouvement.org'),
  -- Des Enfants et des Arbres
  ('761136c2-99b3-4cfc-b4e1-b8de52ec77b4'::uuid, 'Association créée en 2019 qui fait planter des haies et des arbres champêtres à des élèves de CM1, CM2 et sixième, aux côtés d’agriculteurs voisins de leur établissement. Elle relie ainsi l’école, les fermes et la transition agroécologique.

Source : desenfantsetdesarbres.org'),
  -- Intériorité et Changements
  ('f454a8e5-1588-43d4-9ff2-159dacc0c1cc'::uuid, 'Collectif de personnes convaincues que le changement commence par la rencontre avec soi-même. Il relie connaissance de soi et transformation de la société, et propose notamment des stages de communication non violente.

Source : interioritechangements.org'),
  -- Banlieues Climat
  ('3fe07ffb-1461-4242-8b35-57f021b00c55'::uuid, 'Association lancée en 2022 pour que les quartiers populaires prennent toute leur place dans l’écologie. Elle forme gratuitement des jeunes aux enjeux climatiques et a ouvert en octobre 2024 une École populaire du climat à Saint-Ouen.

Source : politis.fr, carenews.com'),
  -- Dirigeants Responsables
  ('29056be5-bbf1-4575-be89-2b03b3a536c1'::uuid, 'Collectif de dirigeants et de réseaux d’entreprises qui veut développer la responsabilité sociétale (RSE) dans les organisations. Il construit une vision commune et la déploie en créant et en accompagnant des territoires Dirigeants Responsables.

Source : dirigeants-responsables.fr'),
  -- GenAct
  ('dad365f6-04b4-4b4e-aa1c-268f9a0067bf'::uuid, 'Communauté qui rassemble et accompagne celles et ceux qui veulent transformer leur organisation pour faire émerger une économie à visée régénérative. Sa plateforme met en commun des pratiques de durabilité.

Source : genact.org'),
  -- Sea Shepherd France
  ('42954218-fd76-4918-975c-b7de7de202f5'::uuid, 'Association de défense de l’océan créée en 2006, branche française d’un mouvement né en 1977. Elle lutte contre le braconnage en mer et sensibilise le grand public à la préservation de la vie marine.

Source : seashepherd.fr'),
  -- Pour un réveil écologique
  ('363deb27-f3ec-4b6b-8bab-69689e3cc8ed'::uuid, 'Collectif né en 2018 avec un manifeste signé par plus de 30 000 étudiants. Il donne aux jeunes diplômés des outils pour choisir un employeur engagé dans la transition, et aux étudiants de quoi faire évoluer les formations de leurs écoles et universités.

Source : pour-un-reveil-ecologique.org'),
  -- u-school for Transformation (Presencing Institute)
  ('ea25c210-3dfa-4ec2-a9ca-3b177fa0ff7c'::uuid, 'Le Presencing Institute et son u-school aident à conduire des transformations sociales, écologiques et systémiques à partir du futur qui émerge. Sa démarche, la Théorie U, se pratique dans des programmes et avec des partenaires régionaux en Afrique, en Asie-Pacifique, en Europe et dans les Amériques.

Source : presencing.org'),
  -- Cleantech Open France
  ('76c08ad4-aa0d-4dd3-a670-3c4cd2b85e08'::uuid, 'Association qui organise depuis 2010 un concours national pour les jeunes entreprises et PME françaises de l’éco-innovation : énergie, eau, déchets, mobilité… Les lauréats gagnent en visibilité, en accompagnement et en accès au financement.

Source : maddyness.com, cbinsights.com'),
  -- Fermes d'Avenir
  ('392ff87a-7221-4bb9-a325-a00a7a23092f'::uuid, 'Fermes d’Avenir soutient le développement des fermes agroécologiques en France : réseau de fermes, formations et accompagnements pour une agriculture viable.

Source : fermesdavenir.org'),
  -- Heart Leadership University
  ('3ef1a963-111c-4f35-be9e-ec8ae37e9938'::uuid, 'Association d’intérêt général à caractère éducatif et scientifique. Elle étudie et outille un leadership lucide, courageux et altruiste, et propose aux dirigeants des parcours pour se transformer et faire évoluer leur organisation.

Source : heartleadershipuniversity.org'),
  -- La Fresque de l'eau
  ('42844412-9b60-4d0d-a963-5a4c514fa079'::uuid, 'Atelier ludique et collaboratif pour comprendre les enjeux de l’eau. Il est porté par Eau’Dyssée, association née en 2021 qui partage avec tous les publics des connaissances scientifiques sur l’eau, le climat et la biodiversité.

Source : eaudyssee.org'),
  -- La Fresque de l'économie circulaire
  ('5e103430-3590-4bf0-92e6-813461737ca3'::uuid, 'Association créée en 2021 qui fait découvrir l’économie circulaire par un atelier collectif et ludique de trois heures, en petits groupes. Il s’adresse au grand public, aux entreprises, aux collectivités et aux écoles.

Source : lafresquedeleconomiecirculaire.com, helloasso.com'),
  -- La Fresque du Numérique
  ('649c41a3-2cc3-4446-ad3d-a8a10a7ed919'::uuid, 'Association qui diffuse un jeu sérieux d’une demi-journée sur les effets du numérique sur l’environnement. Les participants, en équipe, en découvrent les mécanismes puis les actions possibles.

Source : fresquedunumerique.org'),
  -- Surfrider Foundation Europe
  ('3e14316c-af6f-44e6-b346-c7f02f7d8b2d'::uuid, 'Association fondée en 1990 par des passionnés de surf pour protéger l’océan, ses vagues et son littoral. Elle réunit une communauté internationale qui agit sur le terrain et fait entendre la voix de l’océan.

Source : surfrider.eu'),
  -- ACTES Annecy
  ('78e1e233-f2a6-430c-94c3-1954a9f4e953'::uuid, 'ACTES, pour Annecy Collectif pour la transition écologique et solidaire, est une association annécienne déclarée en 2021.

Source : helloasso.com, répertoire Sirene'),
  -- Ceebios
  ('0037f0c2-4fcf-46ab-b24c-9b76fc9e213a'::uuid, 'Centre d’expertise du biomimétisme : s’inspirer du vivant pour repenser produits, services, organisations et territoires. Ceebios mène des projets avec des entreprises, des chercheurs et des territoires pour accélérer la transition socio-écologique.

Source : ceebios.com'),
  -- Climate Reality Project
  ('95e1595e-d579-4921-b5f6-0a6760fdce82'::uuid, 'Organisation internationale fondée par un ancien vice-président des États-Unis. Depuis 2006, elle forme des personnes du monde entier à expliquer la crise climatique et à agir, puis les relie en réseau.

Source : climaterealityproject.org'),
  -- Communauté des entreprises à mission
  ('5673b369-189b-4098-bcb5-918fb993c711'::uuid, 'Réseau qui fait connaître et progresser le modèle de la société à mission. Il rassemble dirigeants, chercheurs et décideurs publics, et accompagne les organisations qui inscrivent une mission sociale ou environnementale au cœur de leur activité.

Source : entreprisesamission.org'),
  -- Demain-Vendée
  ('60c2dd96-3e30-4f41-9457-17741c3aec18'::uuid, 'Média local qui met en lumière les initiatives positives de Vendée et donne envie d’agir. Au-delà des reportages, le réseau relie les acteurs de terrain qui œuvrent au service du vivant et facilite leur coopération.

Source : demain-vendee.fr'),
  -- Démocratie Ouverte / Hedgehog Initiative
  ('8a4f948f-1703-472c-9657-9f2ec3b6e9bd'::uuid, 'Démocratie Ouverte est une association qui promeut et expérimente des modes de gouvernance plus transparents, participatifs et collaboratifs. Elle a créé un incubateur de projets d’innovation démocratique et un centre de ressources pour les professionnels, les citoyens et les collectivités.

Source : banquedesterritoires.fr, helloasso.com'),
  -- Femmes de Bretagne et de Loire-Atlantique
  ('65d9c3ef-f8af-4a1a-b9b4-106600588d6f'::uuid, 'Réseau associatif créé en 2014 qui accompagne les femmes à chaque étape de leur parcours professionnel et entrepreneurial. Entraide, ateliers et rencontres sont animés par des coordinatrices bénévoles en Bretagne et en Loire-Atlantique.

Source : femmesdebretagne.fr'),
  -- L'ADN Le Shift
  ('18e86557-4bb5-4118-84e3-3e124b4a44a6'::uuid, 'L’ADN est un média qui décrypte les tendances et les mutations de l’époque : technologies, économie, société, écologie. Le groupe s’engage pour une économie fondée sur la régénération des ressources naturelles et de l’énergie humaine.

Source : ladn.eu'),
  -- L'Université de la Terre
  ('b84adc3d-1105-41a9-90f5-5aa3262a53f8'::uuid, 'Rendez-vous créé en 2005 à l’UNESCO, à Paris. Pendant deux jours ouverts à tous, citoyens, chercheurs et acteurs de terrain y débattent des grands défis pour la planète, le vivant et la cohésion sociale.

Source : universitedelaterre.com'),
  -- La Fresque Océane
  ('9c6858ba-ff58-4151-838f-343348b55137'::uuid, 'Atelier ludique et collaboratif sur l’océan. Il montre comment nos activités agissent sur cet écosystème et donne des clés pour agir, aux citoyens, aux entreprises, aux collectivités et aux écoles.

Source : fresqueoceane.org'),
  -- La Solaire du Lac
  ('54696553-4535-432f-b4f6-96fdb443abe7'::uuid, 'Coopérative créée par des citoyens du bassin annécien pour développer les énergies renouvelables et la sobriété énergétique. Elle finance et exploite des installations solaires photovoltaïques, et sa démarche citoyenne est labellisée par Énergie Partagée.

Source : lasolairedulac.fr, energie-partagee.org'),
  -- Les Petites Cantines
  ('74c06282-1894-4f8f-b251-9ca5de0b2663'::uuid, 'Réseau non lucratif de cantines de quartier. Les convives y cuisinent et partagent des repas durables, participatifs et à prix libre, pour se rencontrer et renforcer les liens de proximité.

Source : lespetitescantines.org'),
  -- Maraîchage Sol Vivant
  ('ddecefce-2bd8-496e-9e1b-37ff87f76d06'::uuid, 'Réseau de maraîchers né en 2012, qui cultivent sur sol vivant : ils limitent ou arrêtent le travail du sol pour en préserver la vie. L’association partage librement ses connaissances avec les professionnels et les jardiniers, et des groupes régionaux organisent formations et rencontres.

Source : helloasso.com, chambres d’agriculture'),
  -- Nékoé
  ('4e75939f-02c9-4bcf-bf5e-f914cec9cb59'::uuid, 'Nékoé aide les dirigeants de PME et les directeurs de service à faire évoluer leur offre de service : repérer ce qui la bloque, puis bâtir un plan d’action réaliste.

Source : nekoe.fr'),
  -- Opération Milliard
  ('79cdbc1c-67db-4c2b-a36f-f275f9624e9e'::uuid, 'Association de citoyens et d’acteurs de la transition juste. Son objectif : réunir un milliard d’euros pour les organisations qui portent l’innovation sociale, démocratique et écologique dans les territoires, et transformer avec les acteurs financiers les conditions d’accès aux financements.

Source : operation-milliard.org'),
  -- Regenesis
  ('39091183-1d07-496a-8d87-304e33afa9b6'::uuid, 'Cabinet de conseil et groupe de réflexion établi à Santa Fe, au Nouveau-Mexique, consacré au développement régénératif. Il accompagne des projets d’aménagement et de développement local, et forme des groupes aux États-Unis, en Europe, en Nouvelle-Zélande et en Australie.

Source : regenesisgroup.com, theobservatory.volans.com')
) AS v(id, texte)
WHERE g.id = v.id AND coalesce(btrim(g.description), '') = '' AND NOT coalesce(g.is_deleted, false);

UPDATE public.companies c SET description = v.texte
FROM (VALUES
  -- ACTED
  ('fec6e06a-ffc4-408b-91ad-d638ad36ee92'::uuid, 'Association de solidarité internationale qui répond aux besoins des populations dans les situations de crise. À l’aide d’urgence s’ajoutent des projets de long terme, comme l’éducation, la formation et l’adaptation au changement climatique.

Source : acted.org'),
  -- Ashoka
  ('62f85e59-e629-483d-bb76-3a9ba28b51ab'::uuid, 'Organisation à but non lucratif fondée en 1980. Elle repère et soutient des entrepreneurs sociaux dans le monde entier, les relie en réseau et défend l’idée que chacun peut devenir acteur du changement.

Source : ashoka.org'),
  -- Fédération Wallonie-Bruxelles
  ('e156d9d1-d8e6-4c00-85a4-fd5cc6e55ce1'::uuid, 'L’une des trois communautés de Belgique, aussi appelée Communauté française. Elle agit pour les francophones de Wallonie et de Bruxelles, avant tout dans l’enseignement et la culture, ainsi que dans la jeunesse et les médias.

Source : wallonie.be, bx1.be'),
  -- EPALE
  ('e05a90c3-8bf4-4d72-ae76-374d99a3a0a7'::uuid, 'Plateforme en ligne de la Commission européenne pour les professionnels de l’éducation et de la formation des adultes. Multilingue et gratuite, financée par Erasmus+, elle sert depuis 2015 à partager ressources, actualités et pratiques.

Source : epale.ec.europa.eu'),
  -- Culture•Wapi
  ('dcfdea89-d643-4f36-a9ab-1b4c13e37926'::uuid, 'Réseau des acteurs culturels de Wallonie picarde, en Belgique.

Source : culturepointwapi.be'),
  -- La Compagnie des Tiers-Lieux
  ('13bef3d7-f707-46f1-a1cd-7f2928b531e0'::uuid, 'Réseau des tiers-lieux des Hauts-de-France, né des lieux eux-mêmes. La Compagnie relie plus de 300 lieux en activité, en cercles territoriaux et en communautés thématiques, et accompagne celles et ceux qui portent un projet de tiers-lieu.

Source : compagnie.tiers-lieux.org'),
  -- La Caserne Bascule
  ('3a378087-ed7b-458c-8e6f-43f6390780dc'::uuid, 'Tiers-lieu associatif installé dans une ancienne caserne militaire à Joigny, dans l’Yonne. Il accueille des personnes et des collectifs qui travaillent aux transformations écologiques, sociales, démocratiques et intérieures, et se vit comme une communauté apprenante.

Source : helloasso.com'),
  -- Conserverie La Jovinienne
  ('dd492227-0fda-4513-bd64-542a19924f20'::uuid, 'Conserverie artisanale de fruits et légumes installée à Saint-Julien-du-Sault, près de Joigny, dans l’Yonne, depuis 2021.

Source : ankorstore.com'),
  -- CFPPA de l'Yonne
  ('18d43dd9-ecaa-4000-8680-ba5834f726a7'::uuid, 'Centre public de formation professionnelle agricole pour adultes, installé à Venoy, près d’Auxerre, sur le site de La Brosse. Il propose notamment des formations à la viticulture et à la maintenance du matériel agricole.

Source : onisep.fr'),
  -- École de la 2e Chance
  ('d92d492e-59e2-4895-9e1e-ec38703e328a'::uuid, 'L’École de la 2e chance de l’Yonne accueille à Joigny des jeunes sortis du système scolaire et sans emploi. Le parcours, gratuit, mêle remise à niveau et périodes en entreprise. Il est porté par la Ligue de l’enseignement de Bourgogne-Franche-Comté.

Source : intercariforef.org, justice.fr'),
  -- ADEME
  ('18d43dd9-4835-4bf3-bb3d-3c5b465b5c83'::uuid, 'Agence de la transition écologique, établissement public français créé par une loi de 1990. Elle conseille les citoyens, les entreprises et les collectivités, finance des projets et diffuse son expertise sur l’énergie, le climat et les ressources.

Source : vie-publique.fr, connaissancedesenergies.org'),
  -- Vision Suroeste
  ('005ec3a0-0ce8-4a41-b1e0-f7b3dc0e8d8f'::uuid, 'Initiative du Suroeste antioqueño, en Colombie, qui réunit communautés, entreprises locales, culture et écosystèmes autour d’une approche régénérative du territoire, avec notamment un tourisme régénératif.

Source : elcolombiano.com'),
  -- Empreintes asbl
  ('18894c84-d4ee-5bd8-ad41-6d461bb82ce7'::uuid, 'Organisation de jeunesse reconnue par la Fédération Wallonie-Bruxelles, active dans l’éducation à l’environnement et la transition. Elle propose animations, formations et outils pédagogiques aux enfants, aux jeunes et aux professionnels qui les accompagnent.

Source : empreintes.be'),
  -- BEP – Bureau économique de la province de Namur
  ('8cc040b6-e152-5bd1-a21d-f1402b580f04'::uuid, 'Créé en 1963, le BEP est chargé du développement économique, social et environnemental de la province de Namur, en Belgique. Il a pour actionnaires historiques la Province et ses 38 communes, et coordonne quatre intercommunales, dont celle des déchets.

Source : bep.be'),
  -- écoconso asbl
  ('af06a359-9253-5297-ac85-28ab580e9b28'::uuid, 'Association namuroise de conseil en écoconsommation, reconnue en environnement et en éducation permanente. Indépendante des intérêts commerciaux, elle répond aux questions des particuliers et des professionnels, décrypte le greenwashing et mène des campagnes.

Source : ecoconso.be (rapport 2023)'),
  -- Écotopie asbl
  ('6cd672d3-35ff-5677-9783-9e7121d34628'::uuid, 'Laboratoire d’écopédagogie : une association belge de recherche et de formation en éducation relative à l’environnement. Elle aide les professionnels à accompagner le changement dans une perspective éducative, écologique et émancipatrice.

Source : ecotopie.be'),
  -- Université du Nous
  ('eeed4782-f53c-5cfc-a426-24e65353608c'::uuid, 'Association qui explore le « faire ensemble » : gouvernance partagée, posture de coopération et intelligence collective. Elle propose des séminaires, des accompagnements et des ressources à celles et ceux qui veulent s’organiser autrement.

Source : universite-du-nous.org'),
  -- Asociația Ivan Patzaichin – Mila 23
  ('995edf56-afd0-5930-b07e-f37848dfeee0'::uuid, 'Association créée en 2010 par le champion olympique de canoë dont elle porte le nom et un architecte. Elle soutient un développement respectueux du delta du Danube : tourisme lent, canotcas du mouvement Rowmania et route « Delta lui Ivan », entre Tulcea et Mila 23.

Source : forbes.ro, prizes.new-european-bauhaus.europa.eu'),
  -- Universitatea din București
  ('91f167ce-1e6c-592d-8691-ce79ba2cfc98'::uuid, 'Université publique de recherche fondée en 1864, l’une des plus anciennes de Roumanie. Ses facultés couvrent les sciences, les lettres, les sciences sociales et la théologie.

Source : unibuc.ro'),
  -- Orange Romania
  ('4ed55d13-4f03-5b7e-9c78-d9c127a02a8e'::uuid, 'Opérateur de télécommunications en Roumanie : téléphonie mobile et fixe, internet par fibre et télévision.

Source : orange.ro'),
  -- REPER21
  ('8841e6fd-96d8-58f5-b8cf-30213130108f'::uuid, 'Réseau roumain qui œuvre depuis vingt ans pour une société équitable dans les limites de la planète. Campagnes, formations et projets locaux aident citoyens, écoles et organisations à comprendre les défis écologiques et sociaux et à agir.

Source : reper21.org'),
  -- Asociația HaicuBicla
  ('19926e15-d414-5984-83ac-767ae88ffae9'::uuid, 'Association des cyclistes de Bucarest. Depuis 2013, elle défend leurs intérêts auprès des autorités, contribue aux aménagements cyclables et à la sécurité routière, et anime une communauté autour du vélo en ville.

Source : haicubicla.ro'),
  -- Asociația De-a Arhitectura
  ('1c07dc6e-8467-5cab-9062-10fc41921bf6'::uuid, 'Communauté d’architectes et d’enseignants qui apporte l’éducation à l’architecture et au cadre bâti dans les écoles de Roumanie. Les cours sont donnés en classe, à deux voix, pour aider les enfants à observer leur ville et à proposer.

Source : de-a-arhitectura.ro'),
  -- Ordinul Arhitecților din România – Filiala București
  ('5d4aeecc-a42b-5b4e-890f-f27a1937f31a'::uuid, 'Filiale de Bucarest de l’Ordre des architectes de Roumanie. Elle soutient la profession par la formation continue, le dialogue avec les institutions de la capitale et les liens avec les autres métiers et la société civile.

Source : oar-bucuresti.ro'),
  -- Fundația Comunitară București
  ('972a3ad9-49f5-5e9a-9834-7d4a5e812aa5'::uuid, 'Fondation communautaire qui mobilise des personnes, des entreprises et des idées pour améliorer la vie à Bucarest. Elle collecte des dons et finance des projets et des bourses à Bucarest et dans le département d’Ilfov.

Source : fundatiacomunitarabucuresti.ro'),
  -- L'éclap éditions
  ('d3be01d9-4e4b-5095-9861-cfba5855071f'::uuid, 'Maison d’édition de jeux de société engagés, créée en 2021. Ses jeux, conçus avec des spécialistes, ouvrent la discussion avec humour sur l’écologie, le sexisme et d’autres sujets de société.

Source : eclap.fr'),
  -- 2tonnes
  ('87bb557c-b356-5a1c-9f28-6bc0ece20efd'::uuid, '2tonnes conçoit des expériences pédagogiques immersives et des formations pour comprendre la transition écologique et apprendre à agir ensemble, dans les organisations comme entre particuliers.

Source : 2tonnes.org'),
  -- La Fresque de l'Alimentation
  ('f391130c-db52-5114-bdf1-8214edb97b40'::uuid, 'Atelier scientifique, ludique et collaboratif sur nos choix alimentaires, de l’assiette aux champs. Il montre leurs effets sur le climat, la biodiversité, la santé et la société, et explore des solutions avec les particuliers, entreprises, associations et collectivités.

Source : fresquealimentation.org'),
  -- Ma Petite Planète
  ('43f9b6dd-414b-5983-9b78-fc6915699339'::uuid, 'Challenge de défis écologiques à relever pendant trois semaines, avec ses collègues, son établissement, sa collectivité ou ses proches. Une version scolaire existe de la maternelle au lycée.

Source : mapetiteplanete.org'),
  -- Fédération nationale d'agriculture biologique (FNAB)
  ('03c98411-39d9-5cfc-8410-2cee33e4c1cc'::uuid, 'Fédération nationale d’agriculture biologique, association de paysannes et de paysans bio en France. Elle défend une agriculture biologique durable et solidaire auprès des pouvoirs publics et accompagne son développement.

Source : fnab.org'),
  -- IFPEB – Institut français pour la performance du bâtiment
  ('54b9f124-74e8-5ca4-8500-ed59bfa9aae6'::uuid, 'Institut créé en 2007 par de grands acteurs de l’immobilier, de la construction et de l’énergie. Il repère, teste et outille de nouvelles pratiques, et anime des actions collectives pour accélérer la transition du secteur vers la neutralité carbone.

Source : ifpeb.fr'),
  -- Cité des Transitions
  ('8c00fe4f-f14f-55a7-94f6-30fb8548a5c3'::uuid, 'Réseau marseillais qui fédère les acteurs de la transition écologique et socio-économique. Il donne de la visibilité aux initiatives locales, recense les besoins et anime la coopération entre acteurs et lieux.

Source : citedestransitions.org'),
  -- Work That Reconnects Network
  ('d766431c-bd3c-5106-a225-c55e9bd73e96'::uuid, 'Communauté mondiale de facilitatrices et facilitateurs, et de personnes inspirées par le « Travail qui relie » (Work That Reconnects). Le réseau leur offre soutien, rencontres et formations.

Source : workthatreconnects.org'),
  -- Nos Vies Bas Carbone
  ('15975b77-ac2f-592d-96ad-237226888031'::uuid, 'Association née d’un engagement bénévole pour le climat. Son atelier participatif « Inventons nos vies bas carbone » donne les ordres de grandeur essentiels et fait imaginer des actions possibles et désirables, individuelles et collectives.

Source : nosviesbascarbone.org'),
  -- Stichting Repair Café
  ('78dc2983-9566-5a5c-949b-427f856bd76a'::uuid, 'Fondation néerlandaise à l’origine des Repair Cafés, des lieux de rencontre gratuits où l’on répare ensemble vêtements, meubles, vélos ou appareils avec l’aide de bénévoles. Elle aide à en ouvrir de nouveaux ; il en existe des milliers dans le monde.

Source : repaircafe.org'),
  -- ΔΙΑΔΥΜΑ ΑΕ (DIADYMA SA)
  ('f1d376e4-b025-5c88-90b8-26294c6890b0'::uuid, 'Société publique de gestion des déchets de Macédoine occidentale, en Grèce, créée en 1998. Elle met en œuvre le système intégré de gestion des déchets voulu par les collectivités de la région.

Source : diadyma.gr'),
  -- CluBE – Cluster Βιοοικονομίας και Περιβάλλοντος Δυτικής Μακεδονίας (Cluster Viooikonomias kai Perivallontos Dytikis Makedonias)
  ('db815b51-92cf-50d7-8c4d-30698ed8edc4'::uuid, 'Pôle de la bioéconomie et de l’environnement de Macédoine occidentale, en Grèce. Il fait coopérer institutions publiques, recherche, entreprises, acteurs de l’environnement et société civile.

Source : clube.gr'),
  -- GO Alive
  ('6ea6b9a2-5e13-55e3-b1eb-ff62c382a4ae'::uuid, 'Organisation de jeunesse à but non lucratif créée en 2020 à Kozani, en Grèce. Elle soutient les jeunes, y compris ceux qui ont moins d’opportunités, par la pleine conscience, la créativité, les échanges Erasmus+ et le volontariat européen.

Source : goalive.eu'),
  -- Πανεπιστήμιο Δυτικής Μακεδονίας (Panepistimio Dytikis Makedonias)
  ('38075b13-c721-54b0-9c7b-e6e2b08f8281'::uuid, 'Université publique grecque fondée en 2003, dont le siège est à Kozani. Elle a aussi des campus à Kastoria, Florina, Grevena et Ptolemaida, et a fusionné en 2019 avec l’institut technologique de la région.

Source : uowm.gr, en.wikipedia.org'),
  -- Association Biovallée
  ('a32ba9e5-ec6d-4389-ba3e-8ad6bc2240ca'::uuid, 'Association qui réunit habitants, collectivités, associations et entreprises de la vallée de la Drôme engagés dans la transition écologique et sociale. Elle anime des réseaux, fait émerger des projets d’intérêt territorial et transmet les savoirs utiles.

Source : biovallee.net'),
  -- Cerema
  ('eef31a6e-d25b-4a2a-b0ce-bba0297701e2'::uuid, 'Établissement public français de référence en aménagement. Il met son expertise au service de l’État, des collectivités et des entreprises pour adapter les territoires au défi climatique.

Source : cerema.fr'),
  -- DREAL Auvergne-Rhône-Alpes
  ('d92d492e-9a00-4ad2-b779-8839dbdbfaba'::uuid, 'Direction régionale de l’environnement, de l’aménagement et du logement, service de l’État placé sous l’autorité du préfet de région. Elle met en œuvre les politiques publiques de transition écologique, d’aménagement et de logement en Auvergne-Rhône-Alpes.

Source : auvergne-rhone-alpes.developpement-durable.gouv.fr'),
  -- Festival Agir pour le vivant
  ('195a8148-7699-40c6-8085-a1aa440fa48b'::uuid, 'Festival pluridisciplinaire lancé en 2020 à Arles autour des éditions Actes Sud. Fin août, débats, ateliers, performances et projections y croisent enjeux écologiques, économiques et démocratiques.

Source : livreshebdo.fr, ofb.gouv.fr'),
  -- Ulteria
  ('dd492227-1e43-48c6-83c5-a2d502582c7c'::uuid, 'Écosystème installé depuis 2017 à Saint-Bris-le-Vineux, dans l’Yonne, pour entreprendre et apprendre au service du vivant. Il réunit une entreprise d’agencement, un centre de formation à la transition et une chèvrerie, autour de l’économie régénérative.

Source : ulteria.fr')
) AS v(id, texte)
WHERE c.id = v.id AND coalesce(btrim(c.description), '') = '' AND NOT coalesce(c.is_deleted, false);

UPDATE public.quests q SET description = v.texte
FROM (VALUES
  -- Nourrir capitalisation SPW
  ('77268306-7fcf-4f47-988a-330c75a7c54f'::uuid, 'Rédiger une fiche de capitalisation pour le Service public de Wallonie (SPW) : rassembler notes, retours de terrain et indicateurs, en tirer les apprentissages clés, mettre le document en forme, puis le faire valider et archiver. La quête suit aussi la clôture de l’appel à projets « Tiers-lieux ruraux wallons », dans lequel Trois-Tiers a accompagné 22 tiers-lieux.'),
  -- Make SfL 2026 happen, preparatory sprint
  ('71e6cf43-4914-4a8f-bb0b-9bad60a34325'::uuid, 'Preparatory sprint for Spaces for Life 2026: review the budget and conditions, plan the event (access, schedule), secure sponsoring, and update the website and presentation deck.'),
  -- Sponsoring leads
  ('f8223a02-c9a3-4605-b1b2-520664f199ed'::uuid, 'Find sponsors for Spaces for Life, the European learning network on viable impact real estate: gather leads and contact potential partners, including in Belgium.'),
  -- Onboard an agent to help us
  ('f36a6549-d523-4fab-8a02-882b8393d3fc'::uuid, 'Set up a digital agent to support the daily work of Trois-Tiers: identify the main friction points it should solve, build and host it, give it a voice that fits the guild’s values, then test it with a small group.'),
  -- Reach out to more potential guilds
  ('ce23f450-0d9f-4cee-910c-5bde2244b592'::uuid, 'Contact networks and organisations that could have their guild on Changethegame, and add them to the platform. Each subtask follows one of them.'),
  -- Debug existing features
  ('40b2da4e-55f6-4021-8386-456fed022be8'::uuid, 'Fix and clarify what already exists on Changethegame: onboarding, XP and credits, e-mail sending and settings, Google Calendar sync, and the ways to support quests with credits or money.'),
  -- Reach out to stakeholders for 5th of March and build up
  ('fe418005-6688-4098-8ac9-755e4c87b046'::uuid, 'Contact Spaces for Life stakeholders ahead of 5 March 2026: an e-mail to the whole list to announce the date and ask three questions, then individual messages inviting people to fill in the form.'),
  -- 10 POC & Protoyping
  ('9d9ccdd8-8c99-460b-ae4c-aec353d6637f'::uuid, 'Try Changethegame in real conditions through ten proofs of concept and prototypes: present the tool to networks and organisations, and find a territorial actor (NGO, foundation or local authority) ready to host a pilot.'),
  -- Kick-off a school for storytellers and scenarists with biophilic practices
  ('14a4ab8d-9c82-45e6-b2d0-e62d5f55dc13'::uuid, 'An idea looking for someone to carry it: a school for storytellers and scriptwriters with biophilic practices. Its initiator has no room to lead it for now and is looking for a person or collective ready to take it on.')
) AS v(id, texte)
WHERE q.id = v.id AND coalesce(btrim(q.description), '') = '' AND NOT coalesce(q.is_deleted, false);

COMMIT;

-- Contrôle : fiches non supprimées encore sans description.
SELECT 'guildes' AS fiches, count(*) FILTER (WHERE coalesce(btrim(description), '') = '') AS encore_vides, count(*) AS total
FROM public.guilds WHERE NOT coalesce(is_deleted, false)
UNION ALL
SELECT 'organisations', count(*) FILTER (WHERE coalesce(btrim(description), '') = ''), count(*)
FROM public.companies WHERE NOT coalesce(is_deleted, false)
UNION ALL
SELECT 'quêtes', count(*) FILTER (WHERE coalesce(btrim(description), '') = ''), count(*)
FROM public.quests WHERE NOT coalesce(is_deleted, false);
