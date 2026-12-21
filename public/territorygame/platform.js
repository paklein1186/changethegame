// ===== Dynamiques de la plateforme : projet ouvert, groupes de pairs =====
// Projet ouvert de chaque territoire : 4 besoins, chacun avec 2 contributeurs possibles (ici / ailleurs)
window.QUESTS={
a:{t:T("La légumerie coopérative d'Orvanne",'The Larkwell co-op vegetable hall'),why:T('Trier, cuire et conditionner les lentilles sur place, pour les cantines.','Sorting, cooking and packing lentils on site, for the canteens.'),
 needs:[{k:'lieu',t:T('Un local de 200 m²','A 200 m² building'),fill:[{who:T('Le hangar du Grand Moulin','The Great Mill shed'),from:'a'},{who:T('Un local vide repéré par la foncière des Volets Clos','An empty building found by the Shuttered Square land trust'),from:'e'}]},
  {k:'argent',t:T('25 000 € de matériel','€25,000 of equipment'),fill:[{who:T('34 familles, via la cagnotte commune','34 families, via the shared pot'),from:'a'},{who:T('Le fonds solidaire de Saint-Aubry','The Saint-Aubry impact fund'),from:'c'}]},
  {k:'competence',t:T('Un mécanicien pour la trieuse','A mechanic for the sorting machine'),fill:[{who:T('Un retraité de la coopérative laitière','A retiree from the dairy co-op'),from:'a'},{who:T("L'atelier de la Verrerie, un jour par semaine",'The Glassworks workshop, one day a week'),from:'c'}]},
  {k:'bras',t:T('6 bénévoles aux récoltes','6 volunteers at harvest'),fill:[{who:T('Les élèves du lycée agricole','The farming college students'),from:'a'},{who:T('Les binômes de Valmont, venus en renfort','Ashcombe\'s buddies, coming to help'),from:'d'}]}]},
b:{t:T('Les haies de la Sèvreline','The Wren hedges'),why:T('Replanter 12 km de haies pour retenir l\'eau dans les sols.','Replant 12 km of hedges to hold water in the soil.'),
 needs:[{k:'lieu',t:T('Des parcelles à replanter','Plots to replant'),fill:[{who:T('Trois éleveurs du bas de la vallée','Three farmers in the lower valley'),from:'b'},{who:T('Les terres de la coopérative d\'Orvanne','The Larkwell co-op\'s land'),from:'a'}]},
  {k:'argent',t:T('12 000 € de plants','€12,000 of saplings'),fill:[{who:T('La brasserie, sur chaque pinte vendue','The brewery, on every pint sold'),from:'b'},{who:T('Une épargnante des Volets Clos','A saver from the Shuttered Square'),from:'e'}]},
  {k:'competence',t:T('Un relevé des débits','Flow measurements'),fill:[{who:T('Le technicien de rivière','The river technician'),from:'b'},{who:T('Les capteurs citoyens du Cap Lumière','Halcyon\'s citizen sensors'),from:'f'}]},
  {k:'bras',t:T('40 planteurs un samedi','40 planters on a Saturday'),fill:[{who:T('Le club de pêche et les écoles','The angling club and the schools'),from:'b'},{who:T('Les apprentis de Saint-Aubry','Saint-Aubry\'s apprentices'),from:'c'}]}]},
c:{t:T('Le hub de la Verrerie','The Glassworks hub'),why:T('Un lieu où l\'on code, fabrique et forme, dans la friche.','A place to code, make and train, in the old factory.'),
 needs:[{k:'lieu',t:T('Une aile de la friche, remise aux normes','A wing of the factory, brought up to code'),fill:[{who:T('La mairie, via un bail à 1 €','The council, via a €1 lease'),from:'c'},{who:T('Les compagnons du chantier du couvent','The convent build craftspeople'),from:'e'}]},
  {k:'argent',t:T('40 000 € pour les machines','€40,000 for machines'),fill:[{who:T('Trois entreprises du bourg','Three local businesses'),from:'c'},{who:T('Le surplus de la coopérative d\'énergie de Valmont','The Ashcombe energy co-op surplus'),from:'d'}]},
  {k:'competence',t:T('Un formateur en numérique sobre','A frugal-tech trainer'),fill:[{who:T('Une développeuse revenue au pays','A developer back home'),from:'c'},{who:T("L'étudiant du fablab du Cap",'The Halcyon fablab student'),from:'f'}]},
  {k:'bras',t:T('10 jeunes pour la première promo','10 young people for the first cohort'),fill:[{who:T('La mission locale','The youth employment office'),from:'c'},{who:T('Le lycée agricole d\'Orvanne','The Larkwell farming college'),from:'a'}]}]},
d:{t:T('Le refuge énergétique de Valmont','The Ashcombe energy refuge'),why:T('La salle des fêtes, autonome en énergie, prête pour la prochaine tempête.','The village hall, energy self-sufficient, ready for the next storm.'),
 needs:[{k:'lieu',t:T('Un toit pour les panneaux','A roof for the panels'),fill:[{who:T('La salle des fêtes','The village hall'),from:'d'},{who:T("Le toit de l'école, prêté par la commune voisine",'The school roof, lent by the next village'),from:'d'}]},
  {k:'argent',t:T('30 000 € de batteries','€30,000 of batteries'),fill:[{who:T('80 adhérents de la coopérative','80 co-op members'),from:'d'},{who:T('Le fonds de solidarité de la péninsule','The peninsula solidarity fund'),from:'ext'}]},
  {k:'competence',t:T('Un électricien habilité','A certified electrician'),fill:[{who:T('Thomas, l\'électricien du village','Tom, the village electrician'),from:'d'},{who:T('Un technicien de la Verrerie','A Glassworks technician'),from:'c'}]},
  {k:'bras',t:T('12 binômes de veille','12 watch buddies'),fill:[{who:T('Le club des aînés','The seniors\' club'),from:'d'},{who:T('Les bénévoles de la Sèvreline','The Wren volunteers'),from:'b'}]}]},
e:{t:T('Le couvent ouvert','The open convent'),why:T('Faire du couvent un lieu de vie : ateliers, cantine, logements, festival.','Turn the convent into a living place: workshops, canteen, homes, festival.'),
 needs:[{k:'lieu',t:T("L'aile nord, hors d'eau",'The north wing, weatherproofed'),fill:[{who:T('Les compagnons charpentiers','The guild carpenters'),from:'e'},{who:T('Du verre récupéré à la Verrerie','Reclaimed glass from the Glassworks'),from:'c'}]},
  {k:'argent',t:T('60 000 € de parts','€60,000 in shares'),fill:[{who:T('120 épargnants du bourg','120 local savers'),from:'e'},{who:T('Un fonds régional de foncière solidaire','A regional land trust fund'),from:'ext'}]},
  {k:'competence',t:T('Une cheffe pour la cantine du lieu','A chef for the place\'s canteen'),fill:[{who:T('Une ancienne restauratrice du bourg','A former local restaurateur'),from:'e'},{who:T("La cheffe de cantine d'Orvanne, en formation",'The Larkwell canteen chef, as trainer'),from:'a'}]},
  {k:'bras',t:T('30 bénévoles pour le festival','30 festival volunteers'),fill:[{who:T('Les habitants de la ville basse','Lower-town residents'),from:'e'},{who:T('Les jeunes du hub de Saint-Aubry','The Saint-Aubry hub youth'),from:'c'}]}]},
f:{t:T("Le banc d'herbier augmenté",'The augmented seagrass bed'),why:T("Replanter l'herbier sous les bioréacteurs, et le mesurer.",'Replant seagrass under the bioreactors, and measure it.'),
 needs:[{k:'lieu',t:T('Une zone de baie protégée','A protected stretch of bay'),fill:[{who:T('La réserve votée par la ville','The reserve voted by the town'),from:'f'},{who:T('Une concession ostréicole prêtée','A loaned oyster concession'),from:'f'}]},
  {k:'argent',t:T('18 000 € de plants et de capteurs','€18,000 of shoots and sensors'),fill:[{who:T('BlueCarbon, sur ses crédits carbone','BlueCarbon, from its carbon credits'),from:'f'},{who:T('Le réseau européen des baies pilotes','The European pilot bays network'),from:'ext'}]},
  {k:'competence',t:T('Un biologiste marin','A marine biologist'),fill:[{who:T('La fondatrice de BlueCarbon','The BlueCarbon founder'),from:'f'},{who:T('Les naturalistes de la Sèvreline','The Wren naturalists'),from:'b'}]},
  {k:'bras',t:T('20 plongeurs bénévoles','20 volunteer divers'),fill:[{who:T('Le club de plongée du Cap','The Halcyon diving club'),from:'f'},{who:T('Des apprentis plongeurs de Saint-Aubry','Apprentice divers from Saint-Aubry'),from:'c'}]}]}
};
window.KIND_ICON={lieu:'🏠',argent:'💶',competence:'🛠',bras:'🙌'};
// Groupes de pairs : ils suivent le joueur d'un territoire à l'autre
window.GUILDS=[
 {id:'paysans',n:T('Paysans de demain','Tomorrow\'s farmers'),base:142,roles:['maya','sam','emma','clara'],method:{t:T('Un producteur du Gers partage son couvert anti-sécheresse','A Gascony grower shares his drought-proof cover crop'),k:'v'},meet:T('Visite de ferme mensuelle','Monthly farm visit')},
 {id:'cantines',n:T('Cantines locales','Local canteens'),base:51,roles:['clara','hannah','margaret'],method:{t:T('Un contrat-type cantine-producteurs, prêt à signer','A ready-to-sign canteen-grower contract'),k:'c'},meet:T('Échange de menus chaque trimestre','Quarterly menu swap')},
 {id:'finance',n:T('Finance solidaire','Impact finance'),base:67,roles:['hugo','margaret','adam','nia'],method:{t:T('Un co-investisseur rejoint votre tour de table','A co-investor joins your funding round'),k:'r'},meet:T('Comité d\'investissement ouvert','Open investment committee')},
 {id:'riviere',n:T('Gardiens de rivière','River keepers'),base:96,roles:['owen','finn','iris','emma','rosa'],method:{t:T('Un protocole de relevé citoyen, éprouvé ailleurs','A citizen monitoring protocol, proven elsewhere'),k:'v'},meet:T('Relevé collectif au lever du jour','Collective dawn survey')},
 {id:'lieux',n:T('Lieux qui vivent','Living places'),base:88,roles:['hannah','rufus','jamie','iris','ruth'],method:{t:T('Les portes ouvertes simultanées de 40 lieux','Simultaneous open days at 40 places'),k:'e'},meet:T('Visio mensuelle des lieux','Monthly places video call')},
 {id:'energie',n:T('Énergie citoyenne','Citizen energy'),base:73,roles:['grace','tom','paul','rose'],method:{t:T('Un plan d\'urgence type, déjà testé dans 12 villages','A template emergency plan, tested in 12 villages'),k:'c'},meet:T('Chantier solaire partagé','Shared solar build')},
 {id:'sobre',n:T('Numérique sobre','Frugal tech'),base:59,roles:['nina','felix','theo','jamie'],method:{t:T('Une IA légère et libre, prête à installer','A light, open AI, ready to install'),k:'e'},meet:T('Hackathon du dernier samedi','Last-Saturday hackathon')},
 {id:'elus',n:T('Élus en transition','Councillors in transition'),base:112,roles:['rose','paul','alan','theo','clara'],method:{t:T('Une délibération-type, déjà votée ailleurs','A template resolution, already passed elsewhere'),k:'r'},meet:T('Café des élus','Councillors\' café')},
 {id:'mer',n:T('Vivant marin','Marine life'),base:44,roles:['rosa','nia','finn'],method:{t:T('Une souche d\'herbier résistante à la chaleur','A heat-tolerant seagrass strain'),k:'v'},meet:T('Plongée de comptage','Counting dive')},
 {id:'aines',n:T('Aînés solidaires','Caring elders'),base:63,roles:['ruth','sam','margaret'],method:{t:T('Une chaîne téléphonique de veille, clé en main','A turnkey phone watch chain'),k:'c'},meet:T('Goûter des aînés','Elders\' tea')}
];
// Pays présents sur ChangeTheGame (pages territoire réelles)
window.COUNTRIES=[
 {c:'FR',n:T('France','France'),id:'fca5a8bc-86b6-4559-acc9-85996dfaa9ce'},
 {c:'BE',n:T('Belgique','Belgium'),id:'32f4a9f1-403d-4789-8526-4ab338157dc9'},
 {c:'CH',n:T('Suisse','Switzerland'),id:'91066816-800b-4910-a09f-f669a4cb1212'},
 {c:'ES',n:T('Espagne','Spain'),id:'405f91da-d54c-44c1-878c-aafa798e1dfa'},
 {c:'PT',n:T('Portugal','Portugal'),id:'bd7b36de-ff95-4847-9862-0338228dbf90'},
 {c:'DE',n:T('Allemagne','Germany'),id:'71666ec0-5bcb-447a-b879-7755db0549f7'},
 {c:'NL',n:T('Pays-Bas','Netherlands'),id:'d30c695a-0b46-4d0a-8dd9-f5b4e2940e67'},
 {c:'GB',n:T('Royaume-Uni','United Kingdom'),id:'a68ac5be-bb60-4237-bb29-827f191a3c54'},
 {c:'GR',n:T('Grèce','Greece'),id:'5d2bfc60-5a58-46ac-8fd4-b061559f8fba'}];
