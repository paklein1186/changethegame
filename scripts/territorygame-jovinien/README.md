# Carte du chapitre jovinien (`public/territorygame/jov-data.js`)

Données ouvertes : IGN RGE ALTI (relief, service d'altimétrie de data.geopf.fr), IGN BD TOPO (eau, routes, voie ferrée, bois, vignes, vergers, lieux habités, bâtiments de Joigny, WFS data.geopf.fr), contours des communes (france-geojson, d'après IGN Admin Express), populations INSEE (geo.api.gouv.fr).

Refaire la carte, depuis ce dossier :

1. `mkdir raw` ; contours : `curl -o raw/communes-89.geojson https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements/89-yonne/communes-89-yonne.geojson`, puis garder les 19 codes INSEE de l'EPCI 248900938 dans `raw/jovinien-communes.geojson`.
2. `curl -o raw/communes-api.json "https://geo.api.gouv.fr/epcis/248900938/communes?fields=nom,code,population,centre,surface"`
3. `cd raw && python3 ../fetch_elevation.py && cd ..` puis `python3 fetch_bdtopo.py`
4. `python3 build.py` écrit `jov-data.js` (environ 330 Ko), à copier dans `public/territorygame/`.

1 unité de jeu = 200 m ; relief exagéré à l'affichage (`VK` dans `jovworld.js`).
