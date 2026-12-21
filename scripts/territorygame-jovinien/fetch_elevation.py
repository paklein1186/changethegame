import json,urllib.request,time,sys
W,E_,S,N=3.115,3.585,47.900,48.095
nx,ny=141,88
pts=[(W+(E_-W)*i/(nx-1),N-(N-S)*j/(ny-1)) for j in range(ny) for i in range(nx)]
out=[]
B=180
for k in range(0,len(pts),B):
  chunk=pts[k:k+B]
  lon='%7C'.join('%.5f'%p[0] for p in chunk);lat='%7C'.join('%.5f'%p[1] for p in chunk)
  u=f"https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon={lon}&lat={lat}&resource=ign_rge_alti_wld&zonly=true"
  for t in range(4):
    try:
      r=json.load(urllib.request.urlopen(u,timeout=60));out+=r['elevations'];break
    except Exception as e:
      print('retry',k,e,file=sys.stderr);time.sleep(2)
  else: sys.exit('fail')
  time.sleep(0.15)
json.dump({'bbox':[W,S,E_,N],'nx':nx,'ny':ny,'z':[round(v,1) for v in out]},open('elev.json','w'))
print(len(out),min(out),max(out))
