import json,math
from PIL import Image,ImageDraw
R='raw/'
LON0,LAT0=3.35,47.9975
KX,KZ=74.6*5,111.2*5   # units per degree (1 unit = 200 m)
def P(lon,lat): return ((lon-LON0)*KX, -(lat-LAT0)*KZ)
E=json.load(open(R+'elev.json'))
W,S,EE,N=E['bbox'];nx,ny=E['nx'],E['ny']
x0,z0=P(W,N);x1,z1=P(EE,S)
print('extent',round(x0,1),round(z0,1),round(x1,1),round(z1,1))
# landcover raster 2x the elevation grid
GX,GY=(nx-1)*2+1,(ny-1)*2+1
def toG(lon,lat): return ((lon-W)/(EE-W)*(GX-1),(N-lat)/(N-S)*(GY-1))
img=Image.new('L',(GX,GY),0);d=ImageDraw.Draw(img)
def rings(g):
  polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
  return polys
veg=json.load(open(R+'bd-vegetation.json'))
cls={'Vigne':2,'Verger':3}
for f in veg['features']:
  c=cls.get(f['properties']['nature'],1)
  for poly in rings(f['geometry']):
    d.polygon([toG(*p[:2]) for p in poly[0]],fill=c)
    for hole in poly[1:]: d.polygon([toG(*p[:2]) for p in hole],fill=0)
hyd=json.load(open(R+'bd-surface_hydro.json'))
def area(poly):
  r=poly[0];t=0
  for i in range(len(r)-1): t+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1]
  return abs(t)/2*74400*111000
water=[]
for f in hyd['features']:
  nat=f['properties'].get('nature')
  for poly in rings(f['geometry']):
    a=area(poly)
    if nat in ('Ecoulement naturel','Canal') or a>60000:
      d.polygon([toG(*p[:2]) for p in poly[0]],fill=4)
      if a>20000: water.append(poly[0])
px=img.load()
# RLE of landcover
flat=[px[i,j] for j in range(GY) for i in range(GX)]
rle=[];prev=flat[0];n=0
for v in flat:
  if v==prev and n<35: n+=1
  else: rle.append(chr(48+prev*36+n) if False else (prev,n)); prev=v;n=1
rle.append((prev,n))
enc=''.join(chr(40+v*16+min(k,15)) for v,k in [(v,k) for v,k in rle for _ in [0]] ) if False else None
# simpler: string of class digits RLE as "c:len," pairs
s=[]
prev=flat[0];n=0
for v in flat+[None]:
  if v==prev: n+=1
  else:
    s.append(f'{prev}{n}' if n>1 else f'{prev}'); prev=v;n=1
lc='.'.join(s)
# DP simplify
def dp(pts,eps):
  if len(pts)<3: return pts
  a,b=pts[0],pts[-1];dx,dy=b[0]-a[0],b[1]-a[1];L=math.hypot(dx,dy) or 1e-9
  best=-1;bi=0
  for i in range(1,len(pts)-1):
    p=pts[i];dd=abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/L
    if dd>best: best,bi=dd,i
  if best>eps: return dp(pts[:bi+1],eps)[:-1]+dp(pts[bi:],eps)
  return [a,b]
def proj(line,eps=0.25): return [[round(x,2),round(z,2)] for x,z in dp([P(*p[:2]) for p in line],eps)]
waterP=[proj(r,0.12) for r in water]
def lines(fc,keep=lambda p:True,eps=0.3):
  out=[]
  for f in fc['features']:
    if not keep(f['properties']): continue
    g=f['geometry'];ls=g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]
    for l in ls:
      q=proj(l,eps)
      if len(q)>1: out.append(q)
  return out
roads=json.load(open(R+'bd-routes.json'))
R1=lines(roads,lambda p:p['importance'] in ('1','2'),0.3)
R3=lines(roads,lambda p:p['importance']=='3',0.4)
rail=lines(json.load(open(R+'bd-rail.json')),eps=0.3)
streams=lines(json.load(open(R+'bd-cours_eau.json')),lambda p:p.get('cpx_toponyme_de_cours_d_eau') not in (None,"l'Yonne"),0.3)
yonneL=lines(json.load(open(R+'bd-cours_eau.json')),lambda p:p.get('cpx_toponyme_de_cours_d_eau')=="l'Yonne",0.3)
# settlements
hab=json.load(open(R+'bd-habitat.json'));sets=[]
for f in hab['features']:
  pr=f['properties']
  if pr.get('nature') not in ('Lieu-dit habité','Quartier','Château','Moulin'): continue
  for poly in rings(f['geometry']):
    sets.append({'n':pr.get('toponyme'),'i':int(pr.get('importance') or 5),'k':pr.get('nature'),'r':proj(poly[0],0.2)})
# communes
com=json.load(open(R+'jovinien-communes.geojson'));api={c['code']:c for c in json.load(open(R+'communes-api.json'))}
comm=[]
for f in com['features']:
  code=f['properties']['code'];a=api.get(code,{})
  rs=[proj(poly[0],0.3) for poly in rings(f['geometry'])]
  cx,cz=P(*a['centre']['coordinates']) if a.get('centre') else (0,0)
  comm.append({'c':code,'n':a.get('nom',f['properties']['nom']),'p':a.get('population'),'x':round(cx,2),'z':round(cz,2),'r':rs})
# buildings Joigny
bl=json.load(open(R+'bd-batiments-joigny.json'));B=[]
for b in bl:
  pts=[P(*c) for c in b['r']]
  if len(pts)<3: continue
  xs=[p[0] for p in pts];zs=[p[1] for p in pts]
  cx,cz=sum(xs)/len(xs),sum(zs)/len(zs)
  # oriented size from longest edge
  best=0;ang=0
  for i in range(len(pts)-1):
    dx,dz=pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1];l=math.hypot(dx,dz)
    if l>best: best,ang=l,math.atan2(dz,dx)
  a2=0
  for i in range(len(pts)-1): a2+=pts[i][0]*pts[i+1][1]-pts[i+1][0]*pts[i][1]
  ar=abs(a2)/2
  if ar<0.0015: continue   # < 60 m2
  w=max(ar/max(best,0.05),0.04)
  h=b['h'] or 6
  B.append([round(cx,2),round(cz,2),round(best,2),round(w,2),round(ang,2),round(h,1)])
out={'ext':[round(x0,2),round(z0,2),round(x1,2),round(z1,2)],'nx':nx,'ny':ny,'z':[int(round(v)) for v in E['z']],'gx':GX,'gy':GY,'lc':lc,'water':waterP,'yonne':yonneL,'streams':streams,'r1':R1,'r3':R3,'rail':rail,'sets':sets,'comm':comm,'bld':B}
js='window.JOV_DATA='+json.dumps(out,separators=(',',':'),ensure_ascii=False)+';\n'
open('jov-data.js','w').write(js)
print('bytes',len(js),'water',len(waterP),'roads',len(R1),len(R3),'streams',len(streams),'sets',len(sets),'bld',len(B))
img.point(lambda v:v*60).save('lc.png')
