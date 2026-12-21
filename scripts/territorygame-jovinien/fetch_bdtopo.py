# Télécharge les couches IGN BD TOPO du Jovinien (WFS data.geopf.fr) dans raw/, pour build.py.
# Contours des communes : france-geojson (GitHub) ; populations : geo.api.gouv.fr/epcis/248900938/communes.
import json,urllib.request,urllib.parse,time,sys
BB="47.900,3.115,48.095,3.585,urn:ogc:def:crs:EPSG::4326"
def get(layer,keep=lambda p:True,bbox=BB):
  feats=[];start=0
  while True:
    p={'SERVICE':'WFS','VERSION':'2.0.0','REQUEST':'GetFeature','typeNames':layer,'outputFormat':'application/json','srsName':'EPSG:4326','count':'2000','startIndex':str(start),'BBOX':bbox}
    d=json.load(urllib.request.urlopen('https://data.geopf.fr/wfs/ows?'+urllib.parse.urlencode(p),timeout=180))
    f=d.get('features',[]);start+=len(f);feats+=[x for x in f if keep(x['properties'])]
    if len(f)<2000: return feats
L={'surface_hydro':('BDTOPO_V3:surface_hydrographique',lambda p:True),
 'cours_eau':('BDTOPO_V3:troncon_hydrographique',lambda p:p.get('persistance')=='Permanent' and not p.get('fictif')),
 'routes':('BDTOPO_V3:troncon_de_route',lambda p:p.get('importance') in ('1','2','3')),
 'rail':('BDTOPO_V3:troncon_de_voie_ferree',lambda p:True),
 'vegetation':('BDTOPO_V3:zone_de_vegetation',lambda p:p.get('nature') in ('Forêt fermée de feuillus','Forêt fermée mixte','Forêt fermée de conifères','Forêt ouverte','Vigne','Verger','Bois')),
 'habitat':('BDTOPO_V3:zone_d_habitation',lambda p:True)}
for k,(lay,keep) in L.items():
  json.dump({'type':'FeatureCollection','features':get(lay,keep)},open(f'raw/bd-{k}.json','w'));print(k)
# bâtiments de Joigny (emprises et hauteurs)
out=[]
for x in get('BDTOPO_V3:batiment',bbox="47.965,3.365,47.998,3.425,urn:ogc:def:crs:EPSG::4326"):
  g=x['geometry'];r=(g['coordinates'][0][0] if g['type']=='MultiPolygon' else g['coordinates'][0])
  out.append({'r':[[round(c[0],6),round(c[1],6)] for c in r],'h':x['properties'].get('hauteur'),'u':x['properties'].get('usage_1'),'n':x['properties'].get('nature')})
json.dump(out,open('raw/bd-batiments-joigny.json','w'))
