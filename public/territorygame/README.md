# La péninsule des territoires

Jeu découverte, bilingue français / anglais, de la plateforme [ChangeTheGame](https://changethegame.xyz) : six territoires fictifs sur une péninsule en 3D, deux chapitres, des rôles, une bourse des synergies, des projets ouverts, des groupes de pairs et des projets réels à la fin.

Conçu et développé par [Poiethic](https://poiethic.space). Licence [CC BY-SA 4.0](LICENSE.md).

## Lancer le jeu

Le jeu est un site statique : ouvrez `index.html` via n'importe quel serveur web (par exemple `npx serve .`), ou déployez le dossier sur Netlify, Vercel, Cloudflare Pages ou GitHub Pages.

## Organisation des fichiers

| Fichier | Contenu |
|---|---|
| `index.html` | Page, styles, réglages (`SHARE_URL`, `REPO_URL`) |
| `sc-a.js` … `sc-f.js` | Scénarios du chapitre 1 (rôles, étapes, imprévus, épreuves, fins) |
| `x-a.js` … `x-f.js` | Gouvernance, objectifs, bourse des synergies, choix débloquables, arcs |
| `ch2.js` | Chapitres 2 « tenir dans la durée » |
| `rolex.js` | Talents, objectifs personnels et options propres à chaque rôle |
| `platform.js` | Projets ouverts et groupes de pairs |
| `real.js` | Projets et méthodes réels de ChangeTheGame proposés en fin de partie |
| `world.js` | Péninsule 3D (three.js) |
| `game.js` | Moteur du jeu |

## Adapter le jeu à votre territoire

Copiez un fichier `sc-*.js` et son `x-*.js`, changez les textes, les rôles et les objectifs, puis ajoutez-les dans `index.html`. Merci de garder la licence et de citer la source.

## Palmarès et formulaire

Dans un artefact Claude, le palmarès et les formulaires utilisent la base de données intégrée. Sur un site autonome, ces fonctions se désactivent proprement : il faut brancher votre propre stockage (Supabase, par exemple) dans `game.js` (objet `NET`).
