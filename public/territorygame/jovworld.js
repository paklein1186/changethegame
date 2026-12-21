// ===== Le Jovinien : carte 3D réelle (IGN RGE ALTI, BD TOPO ; contours IGN Admin Express) =====
// Même interface que makeWorld (world.js) : le jeu l'appelle sans savoir quelle carte il anime.
window.makeWorld=function(ctx){
 const {S,L,$}=ctx;const D=window.JOV_DATA;
 const api={focus(){},select(){},fx(){},ending(){},link(){},clearLinks(){},env(){},refresh(){},overview(){return false},isOver(){return false},jump(){},snapshot(){return null},styles(){return []},setStyle(){}};
 if(!window.THREE||!D)return api;let R;
 try{R=new THREE.WebGLRenderer({canvas:$('#world'),antialias:true,alpha:true,preserveDrawingBuffer:true})}catch(e){return api}
 R.setPixelRatio(Math.min(devicePixelRatio,2));R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xf2e4cf,160,420);
 const cam=new THREE.PerspectiveCamera(36,1,0.5,1200);
 const hemi=new THREE.HemisphereLight(0xfff3e0,0x6b5a7a,0.6);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffdcae,1.0);sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);sun.shadow.bias=-0.0006;scene.add(sun,sun.target);
 const M=(c,o)=>new THREE.MeshLambertMaterial(Object.assign({color:c,flatShading:true},o||{}));
 const C3=h=>new THREE.Color(h);const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
 let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646};
 // ---------- relief ----------
 const [X0,Z0,X1,Z1]=D.ext,NX=D.nx,NY=D.ny,ZB=66,VK=0.06;
 const elev=(x,z)=>{const u=Math.max(0,Math.min(NX-1.001,(x-X0)/(X1-X0)*(NX-1))),v=Math.max(0,Math.min(NY-1.001,(z-Z0)/(Z1-Z0)*(NY-1)));const i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j;
  const a=D.z[j*NX+i],b=D.z[j*NX+i+1],c=D.z[(j+1)*NX+i],d=D.z[(j+1)*NX+i+1];return a*(1-fu)*(1-fv)+b*fu*(1-fv)+c*(1-fu)*fv+d*fu*fv};
 // landcover grid (0 champs, 1 bois, 2 vigne, 3 verger, 4 eau)
 const LC=new Uint8Array(D.gx*D.gy);{let k=0;D.lc.split('.').forEach(t=>{const v=+t[0],n=t.length>1?+t.slice(1):1;LC.fill(v,k,k+n);k+=n})}
 const lcAt=(x,z)=>{const i=Math.round((x-X0)/(X1-X0)*(D.gx-1)),j=Math.round((z-Z0)/(Z1-Z0)*(D.gy-1));return (i<0||j<0||i>=D.gx||j>=D.gy)?0:LC[j*D.gx+i]};
 const height=(x,z)=>{let h=(elev(x,z)-ZB)*VK;if(lcAt(x,z)===4)h-=0.25;return h};
 // ---------- terrain ----------
 const W=X1-X0,H=Z1-Z0,SX=(NX-1)*2,SZ=(NY-1)*2;
 const tg=new THREE.PlaneGeometry(W,H,SX,SZ);tg.rotateX(-Math.PI/2);tg.translate((X0+X1)/2,0,(Z0+Z1)/2);
 const tp=tg.attributes.position,cols=new Float32Array(tp.count*3);
 const PAL={field:[0x9cc46a,0xb8cf72,0xd6c77a,0x86bd5e,0xc9b56a,0x7fb35a],wood:[0x4f8a3e,0x5c9644,0x467f39],vine:0x8f8a4a,orch:0x86a95a,water:0x5aaec9,town:0xc9b8a0};
 const col=new THREE.Color();
 for(let i=0;i<tp.count;i++){const x=tp.getX(i),z=tp.getZ(i);const h=height(x,z);tp.setY(i,h);const c=lcAt(x,z);
  const pf=Math.floor(hash(Math.floor(x/2.2),Math.floor(z/1.6))*PAL.field.length);
  col.setHex(c===1?PAL.wood[(i*7)%3]:c===2?PAL.vine:c===3?PAL.orch:c===4?PAL.water:PAL.field[pf]);
  const shade=0.92+hash(x*3.1,z*2.7)*0.12;col.multiplyScalar(shade);cols[i*3]=col.r;cols[i*3+1]=col.g;cols[i*3+2]=col.b}
 tg.setAttribute('color',new THREE.BufferAttribute(cols,3));tg.computeVertexNormals();
 const terrain=new THREE.Mesh(tg,new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));terrain.receiveShadow=true;scene.add(terrain);
 // socle (diorama)
 {const sh=new THREE.Shape();sh.moveTo(X0,-Z0);sh.lineTo(X1,-Z0);sh.lineTo(X1,-Z1);sh.lineTo(X0,-Z1);sh.lineTo(X0,-Z0);
  [[-1.5,0x8a6a4a],[-5,0x6e5238],[-8.5,0x56402c]].forEach(([y,c],k)=>{const g=new THREE.ExtrudeGeometry(sh,{depth:3.4,bevelEnabled:true,bevelSize:0.6,bevelThickness:0.4,bevelSegments:2});g.rotateX(Math.PI/2);const m=new THREE.Mesh(g,M(c));m.position.y=y+0.6;scene.add(m)})}
 // ---------- eau ----------
 const waterM=new THREE.MeshLambertMaterial({color:0x48b3cc,transparent:true,opacity:0.9,side:THREE.DoubleSide});
 D.water.forEach(r=>{if(r.length<3)return;const sh=new THREE.Shape(r.map(p=>new THREE.Vector2(p[0],-p[1])));const g=new THREE.ShapeGeometry(sh);g.rotateX(-Math.PI/2);
  let y=1e9;for(let k=0;k<r.length;k+=Math.max(1,Math.floor(r.length/20)))y=Math.min(y,height(r[k][0],r[k][1]));const m=new THREE.Mesh(g,waterM);m.position.y=y+0.18;m.receiveShadow=true;scene.add(m)});
 // rubans : ruisseaux, routes, voie ferrée (une géométrie par famille)
 function ribbons(lines,w,lift){const pos=[],idx=[];lines.forEach(l=>{if(l.length<2)return;const base=pos.length/3;
  for(let k=0;k<l.length;k++){const a=l[Math.max(0,k-1)],b=l[Math.min(l.length-1,k+1)];let dx=b[0]-a[0],dz=b[1]-a[1];const n=Math.hypot(dx,dz)||1;dx/=n;dz/=n;const px=-dz*w/2,pz=dx*w/2;
   const x=l[k][0],z=l[k][1];pos.push(x+px,height(x+px,z+pz)+lift,z+pz,x-px,height(x-px,z-pz)+lift,z-pz);if(k>0){const q=base+(k-1)*2;idx.push(q,q+1,q+2,q+1,q+3,q+2)}}});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g}
 scene.add(new THREE.Mesh(ribbons(D.streams,0.32,0.06),M(0x5fb8d0)));
 scene.add(new THREE.Mesh(ribbons(D.yonne,0.9,0.1),waterM));
 scene.add(new THREE.Mesh(ribbons(D.r3,0.22,0.07),M(0xe6dcc2)));
 scene.add(new THREE.Mesh(ribbons(D.r1,0.38,0.09),M(0xf3ead6)));
 scene.add(new THREE.Mesh(ribbons(D.rail,0.26,0.1),M(0x7a6a5e)));
 // ---------- forêts et vignes (instances) ----------
 const dummy=new THREE.Object3D();
 {const cone=new THREE.ConeGeometry(0.3,0.85,6),ball=new THREE.IcosahedronGeometry(0.3,0);const spots=[];
  for(let j=0;j<D.gy;j+=1)for(let i=0;i<D.gx;i+=1){if(LC[j*D.gx+i]!==1)continue;if(hash(i*1.7,j*2.3)>0.62)continue;const x=X0+i/(D.gx-1)*W+(hash(i,j)-0.5)*0.5,z=Z0+j/(D.gy-1)*H+(hash(j,i)-0.5)*0.5;spots.push([x,z])}
  const n=spots.length;const tr=new THREE.InstancedMesh(ball,M(0x4f8f3e),n),tc=new THREE.InstancedMesh(cone,M(0x3f7a38),Math.ceil(n/5)),tk=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07,0.09,0.4,5),M(0x6b4a2e),n);let ci=0;
  const tint=new THREE.Color();
  spots.forEach(([x,z],k)=>{const y=height(x,z);const s=0.75+hash(x,z)*0.5;const conif=k%5===0;
   dummy.position.set(x,y+0.2*s,z);dummy.scale.set(s,s,s);dummy.rotation.set(0,hash(z,x)*6,0);dummy.updateMatrix();tk.setMatrixAt(k,dummy.matrix);
   dummy.position.set(x,y+(conif?0.75:0.62)*s,z);dummy.updateMatrix();if(conif&&ci<tc.count){tc.setMatrixAt(ci++,dummy.matrix)}else{tr.setMatrixAt(k,dummy.matrix);tint.setHex(0x4f8f3e).offsetHSL((hash(k,1)-0.5)*0.04,0,(hash(1,k)-0.5)*0.12);tr.setColorAt(k,tint)}});
  tc.count=ci;[tr,tc,tk].forEach(m=>{m.castShadow=true;m.receiveShadow=true;scene.add(m)});
  // vignes : rangs
  const vs=[];for(let j=0;j<D.gy;j++)for(let i=0;i<D.gx;i++){if(LC[j*D.gx+i]!==2)continue;const x=X0+i/(D.gx-1)*W,z=Z0+j/(D.gy-1)*H;for(let r=0;r<3;r++)vs.push([x,z-0.22+r*0.22])}
  const vm=new THREE.InstancedMesh(new THREE.BoxGeometry(0.55,0.14,0.06),M(0x6f8a3a),vs.length);vs.forEach(([x,z],k)=>{dummy.position.set(x,height(x,z)+0.08,z);dummy.scale.set(1,1,1);dummy.rotation.set(0,0,0);dummy.updateMatrix();vm.setMatrixAt(k,dummy.matrix)});scene.add(vm)}
 // ---------- bâti ----------
 const WALLS=[0xf1e6d2,0xe8d3b0,0xf4efe6,0xe2c9a6,0xd9c2a0],ROOFS=[0xb5533b,0xa9472f,0x8a5a44,0x9c6b4f,0x6e6a70];
 const houses=[];
 // Joigny : vraies emprises (BD TOPO), hauteurs réelles
 D.bld.forEach(b=>houses.push({x:b[0],z:b[1],l:Math.max(0.12,b[2]),w:Math.max(0.1,b[3]),a:b[4],h:Math.min(1.4,Math.max(0.16,b[5]*0.035)),real:1}));
 // villages et hameaux : maisons tirées dans les emprises habitées
 const inPoly=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const xi=r[i][0],zi=r[i][1],xj=r[j][0],zj=r[j][1];if(((zi>z)!==(zj>z))&&(x<(xj-xi)*(z-zi)/(zj-zi)+xi))c=!c}return c};
 const jb=[Math.min(...D.bld.map(b=>b[0])),Math.min(...D.bld.map(b=>b[1])),Math.max(...D.bld.map(b=>b[0])),Math.max(...D.bld.map(b=>b[1]))];
 D.sets.forEach((s,si)=>{const r=s.r;if(r.length<3)return;const xs=r.map(p=>p[0]),zs=r.map(p=>p[1]);const bx0=Math.min(...xs),bx1=Math.max(...xs),bz0=Math.min(...zs),bz1=Math.max(...zs);
  if(bx0>jb[0]&&bx1<jb[2]&&bz0>jb[1]&&bz1<jb[3])return;
  const area=(bx1-bx0)*(bz1-bz0);const dens=s.i<=2?2.4:s.i===3?1.6:1.1;const n=Math.min(260,Math.max(2,Math.round(area*dens)));seed=1000+si;
  for(let k=0,t=0;k<n&&t<n*6;t++){const x=bx0+rnd()*(bx1-bx0),z=bz0+rnd()*(bz1-bz0);if(!inPoly(x,z,r)||lcAt(x,z)===4)continue;houses.push({x,z,l:0.34+rnd()*0.16,w:0.26+rnd()*0.08,a:rnd()*Math.PI,h:0.22+rnd()*0.12});k++}});
 {const n=houses.length;const wallG=new THREE.BoxGeometry(1,1,1);wallG.translate(0,0.5,0);
  const roofG=new THREE.CylinderGeometry(0.62,0.62,1,3,1);roofG.rotateZ(Math.PI/2);roofG.rotateX(Math.PI/2);roofG.rotateY(Math.PI/2);roofG.scale(1,0.55,1);roofG.translate(0,0.16,0);
  const wm=new THREE.InstancedMesh(wallG,M(0xffffff),n),rm=new THREE.InstancedMesh(roofG,M(0xffffff),n);const c=new THREE.Color();
  houses.forEach((b,k)=>{const y=height(b.x,b.z);dummy.position.set(b.x,y,b.z);dummy.rotation.set(0,-b.a,0);dummy.scale.set(b.l,b.h,b.w);dummy.updateMatrix();wm.setMatrixAt(k,dummy.matrix);
   c.setHex(WALLS[k%5]);wm.setColorAt(k,c);dummy.position.set(b.x,y+b.h,b.z);dummy.scale.set(b.l*1.04,Math.min(b.l,b.w)*0.9,b.w*1.02);dummy.updateMatrix();rm.setMatrixAt(k,dummy.matrix);c.setHex(ROOFS[(k*3)%5]);rm.setColorAt(k,c)});
  [wm,rm].forEach(m=>{m.castShadow=true;m.receiveShadow=true;scene.add(m)})}
 // ---------- communes : limites et noms ----------
 {const segs=[];D.comm.forEach(c=>c.r.forEach(r=>{for(let k=0;k<r.length-1;k++){const a=r[k],b=r[k+1];segs.push(a[0],height(a[0],a[1])+0.35,a[1],b[0],height(b[0],b[1])+0.35,b[1])}}));
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(segs,3));const lm=new THREE.LineDashedMaterial({color:0xffffff,dashSize:0.8,gapSize:0.6,transparent:true,opacity:0.75});const ls=new THREE.LineSegments(g,lm);ls.computeLineDistances();scene.add(ls)}
 const labels=D.comm.map(c=>{const d=document.createElement('div');d.className='callout';d.style.fontSize=c.p>2000?'14px':'11.5px';d.textContent=c.n;d.hidden=true;document.body.appendChild(d);return {d,p:new THREE.Vector3(c.x,height(c.x,c.z)+(c.p>2000?5:3),c.z),big:c.p>2000}});
 // ---------- repères pour le récit ----------
 const C=n=>{const c=D.comm.find(x=>x.n===n);return c?new THREE.Vector3(c.x,height(c.x,c.z),c.z):new THREE.Vector3()};
 const town=(()=>{let x=0,z=0,n=0;D.bld.forEach(b=>{if(b[5]>=7){x+=b[0];z+=b[1];n++}});return n?new THREE.Vector3(x/n,0,z/n):C('Joigny')})();
 const nearY=(()=>{let best=null,bd=1e9;D.yonne.forEach(l=>l.forEach(p=>{const d=(p[0]-town.x)**2+(p[1]-town.z)**2;if(d<bd){bd=d;best=p}}));return best?new THREE.Vector3(best[0],0,best[1]):town.clone()})();
 const lm={joigny:town.clone(),quais:nearY,centre:town.clone().add(nearY).multiplyScalar(0.5).lerp(town,0.4),stjulien:C('Saint-Julien-du-Sault'),cezy:C('Cézy'),champlay:C('Champlay'),villecien:C('Villecien'),othe:C('Bussy-en-Othe'),coteaux:C('Joigny').clone().add(new THREE.Vector3(-3,0,-3)),vallee:C('Chamvres')};
 {const jl=labels.find((o,i)=>D.comm[i].n==='Joigny');if(jl)jl.p=new THREE.Vector3(town.x,height(town.x,town.z)+5,town.z)}Object.values(lm).forEach(v=>v.y=height(v.x,v.z));lm.coteaux=town.clone().add(new THREE.Vector3(-2.5,0,-3));lm.coteaux.y=height(lm.coteaux.x,lm.coteaux.z);
 const center=lm.joigny.clone();
 // ---------- caméra ----------
 const tgt=center.clone();let dist=210,want={p:new THREE.Vector3(0,0,0),d:210},ang=1.2,zoomMul=1,over=false,lastFocus='j',shake=0,flash=0,flashC=0xffffff;
 api.isOver=()=>over;
 api.overview=()=>{over=!over;if(over)want={p:new THREE.Vector3(0,0,0),d:210};else api.focus(lastFocus);return over};
 api.select=()=>{over=false;zoomMul=1};
 api.focus=k=>{if(k&&k!=='region')lastFocus=k;if(over&&k!=='region')return;zoomMul=1;
  if(!k||k==='region'){want={p:new THREE.Vector3(0,0,0),d:210};return}
  if(lm[k]){want={p:lm[k].clone(),d:k==='joigny'||k==='centre'||k==='quais'?16:28};return}
  want={p:center.clone(),d:42}};
 api.jump=()=>{tgt.copy(want.p);dist=Math.min(260,want.d*zoomMul)};
 // ---------- effets ----------
 const call={el:$('#callout'),t:0,pos:null};
 const pg=new THREE.BufferGeometry(),PN=160,pa=new Float32Array(PN*3),pv=new Float32Array(PN*3);pg.setAttribute('position',new THREE.BufferAttribute(pa,3));
 const pmat=new THREE.PointsMaterial({size:0.45,color:0xffd36a,transparent:true,opacity:0});const parts=new THREE.Points(pg,pmat);scene.add(parts);let plife=0,pkind='',pbase=0;
 const FXC={good:0xffd36a,combo:0xffd36a,crowd:0xff8a5a,banners:0xe2552b,link:0x8a6bd1,storm:0x7d8ca3,rain:0x7fb8e0,leaves:0x6fae4b,smoke:0x777777};
 api.fx=(kind,at,text)=>{const p=(at&&lm[at])?lm[at].clone():center.clone().add(new THREE.Vector3((rnd()-0.5)*3,0,(rnd()-0.5)*3));pbase=p.y;pkind=kind;
  for(let i=0;i<PN;i++){pa[i*3]=p.x+(rnd()-0.5)*2;pa[i*3+1]=p.y+0.5+rnd()*1.5;pa[i*3+2]=p.z+(rnd()-0.5)*2;const rain=kind==='rain'||kind==='storm';pv[i*3]=(rnd()-0.5)*(rain?0.4:2.4);pv[i*3+1]=rain?-3-rnd()*2:1.5+rnd()*2.5;pv[i*3+2]=(rnd()-0.5)*(rain?0.4:2.4);if(rain)pa[i*3+1]+=6}
  pg.attributes.position.needsUpdate=true;pmat.color.setHex(FXC[kind]||0xffd36a);plife=2.2;
  if(kind==='storm'){shake=1;flash=1;flashC=0x9fb4ff}if(kind==='combo'){flash=0.8;flashC=0xffe08a}
  if(text){call.el.textContent=text;call.pos=p.clone().setY(p.y+2.5);call.t=3.2}};
 // liens vers les voisins réels (bourse des synergies)
 const NB={auxerrois:new THREE.Vector3(80,0,50),senonais:new THREE.Vector3(-70,0,-48),puisaye:new THREE.Vector3(-80,0,52),othe:new THREE.Vector3(80,0,-44),paris:new THREE.Vector3(-86,0,-54)};
 const links=[];
 api.link=(a,b)=>{const A=NB[a]||NB[b]||NB.auxerrois;const B=center.clone();const s=A.clone();s.y=height(Math.max(X0,Math.min(X1,s.x)),Math.max(Z0,Math.min(Z1,s.z)))+1;const mid=s.clone().add(B).multiplyScalar(0.5);mid.y=Math.max(s.y,B.y)+18;
  const cv=new THREE.QuadraticBezierCurve3(s,mid,B.clone().setY(B.y+1));const tube=new THREE.Mesh(new THREE.TubeGeometry(cv,40,0.18,6,false),M(0x8a6bd1,{transparent:true,opacity:0.8}));scene.add(tube);
  const dots=[0,0.33,0.66].map(t=>{const s2=new THREE.Mesh(new THREE.SphereGeometry(0.35,8,6),M(0xf2c45a));scene.add(s2);return {s:s2,t}});links.push({cv,tube,dots,born:performance.now()})};
 api.clearLinks=()=>{links.splice(0).forEach(l=>{scene.remove(l.tube);l.dots.forEach(d=>scene.remove(d.s))})};
 api.ending=k=>{if(k==='tri'){['auxerrois','senonais','puisaye','othe'].forEach(n=>api.link(n,'j'))}};
 api.env=()=>{if(!S.role){$('#haze').style.opacity=0;return}$('#haze').style.opacity=Math.max(0,(45-S.g.v)/45)*0.3};
 api.snapshot=()=>{try{return R.domElement.toDataURL('image/png')}catch(e){return null}};
 // ---------- boucle ----------
 function resize(){const w=innerWidth,h=innerHeight;R.setSize(w,h,false);cam.aspect=w/h;if(w>900){const pw=Math.min(460,w-32)+16;cam.setViewOffset(w,h,pw/2,0,w,h)}else{cam.setViewOffset(w,h,0,h*0.22,w,h)}cam.updateProjectionMatrix()}
 addEventListener('resize',resize);resize();
 R.domElement.addEventListener('wheel',ev=>{ev.preventDefault();zoomMul=Math.max(0.35,Math.min(260/Math.max(10,want.d),zoomMul*(ev.deltaY>0?1.12:0.89)))},{passive:false});
 {let drag=null;R.domElement.addEventListener('pointerdown',ev=>{drag={x:ev.clientX,a:ang}});addEventListener('pointerup',()=>drag=null);addEventListener('pointermove',ev=>{if(drag)ang=drag.a+(ev.clientX-drag.x)*0.006})}
 let last=performance.now();const t0=last;
 function loop(now){const dt=Math.min(0.05,(now-last)/1000);last=now;
  const day=((now-t0)/1000/240+0.18)%1;const el=['end','real','home'].includes(S.flow[S.step])?Math.max(0.55,Math.sin(day*Math.PI*2)):Math.sin(day*Math.PI*2);const nightK=Math.max(0,Math.min(1,(-el+0.1)*2.2));
  const dayL=0.6+0.4*Math.max(0,Math.min(1,el*1.6+0.4));sun.intensity=0.3+0.55*dayL;hemi.intensity=0.32+0.2*dayL;sun.color.setHex(0xffe2a8).lerp(C3(0x9fb0e0),nightK*0.5);document.body.style.setProperty('--night',nightK.toFixed(3));
  if(S.sc&&S.role){const k=Math.max(0,Math.min(1,(S.g.v-10)/90));waterM.color.lerp(C3(0x8a7a5a).lerp(C3(0x3fa9c9),k),0.04)}
  if(plife>0){plife-=dt;for(let i=0;i<PN;i++){pa[i*3]+=pv[i*3]*dt;pa[i*3+1]+=pv[i*3+1]*dt;pa[i*3+2]+=pv[i*3+2]*dt;if(pkind!=='rain'&&pkind!=='storm')pv[i*3+1]-=dt*0.9;if(pa[i*3+1]<pbase)pa[i*3+1]=pbase+0.05}pg.attributes.position.needsUpdate=true;pmat.opacity=Math.min(1,plife)}else pmat.opacity=0;
  links.forEach(l=>l.dots.forEach(d=>{d.t=(d.t+dt*0.18)%1;d.s.position.copy(l.cv.getPoint(d.t))}));
  tgt.lerp(want.p,0.045);dist+=(Math.min(260,want.d*zoomMul)-dist)*0.045;if(!reduce)ang+=dt*0.025;
  let sx=0,sz=0;if(shake>0){shake-=dt*1.5;sx=(Math.random()-0.5)*shake*0.6;sz=(Math.random()-0.5)*shake*0.6}
  const top=dist>120?0.85:0.62,hor=dist>120?0.5:0.72;cam.position.set(tgt.x+Math.cos(ang)*dist*hor+sx,tgt.y+dist*top,tgt.z+Math.sin(ang)*dist*hor+sz);cam.lookAt(tgt);
  const half=Math.max(18,Math.min(120,dist*0.62));Object.assign(sun.shadow.camera,{left:-half,right:half,top:half,bottom:-half,near:1,far:half*4});sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(tgt.x+Math.cos(day*Math.PI*2)*half*1.4,Math.max(8,el*half*1.8+10),tgt.z+half*0.6);sun.target.position.copy(tgt);
  scene.fog.near=Math.max(100,dist*1.7);scene.fog.far=scene.fog.near+480;scene.fog.color.setHex(0xe9dcc0).lerp(C3(0x4a5578),nightK*0.5);
  if(flash>0){flash-=dt*0.9;sun.color.lerp(C3(flashC),flash*0.6)}
  if(call.t>0&&call.pos){call.t-=dt;const p=call.pos.clone().project(cam);call.el.style.left=((p.x+1)/2*innerWidth)+'px';call.el.style.top=((1-p.y)/2*innerHeight)+'px';call.el.style.opacity=Math.min(1,call.t);call.el.hidden=false}else call.el.hidden=true;
  const showL=S.flow[S.step]==='home'||over||dist>60;labels.forEach(o=>{if(!showL||(!o.big&&dist>230)){o.d.hidden=true;return}const p=o.p.clone().project(cam);if(p.z>1){o.d.hidden=true;return}o.d.hidden=false;o.d.style.left=((p.x+1)/2*innerWidth)+'px';o.d.style.top=((1-p.y)/2*innerHeight)+'px'});
  R.render(scene,cam);requestAnimationFrame(loop)}
 requestAnimationFrame(loop);
 return api};
