// ===== Peninsula 3D world =====
window.makeWorld=function(ctx){
 const {S,L,$}=ctx;const SC=window.SCENARIOS;
 const api={focus(){},select(){},fx(){},ending(){},link(){},env(){},refresh(){},snapshot(){return null}};
 if(!window.THREE)return api;let R;
 try{R=new THREE.WebGLRenderer({canvas:$('#world'),antialias:true,alpha:true,preserveDrawingBuffer:true})}catch(e){return api}
 R.setPixelRatio(Math.min(devicePixelRatio,2));R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xf2e4cf,140,320);
 const cam=new THREE.PerspectiveCamera(36,1,0.5,900);
 const hemi=new THREE.HemisphereLight(0xfff3e0,0x6b5a7a,0.6);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffdcae,1.0);sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);sun.shadow.bias=-0.0006;scene.add(sun,sun.target);
 const M=(c,o)=>new THREE.MeshLambertMaterial(Object.assign({color:c,flatShading:true},o||{}));
 const C3=h=>new THREE.Color(h);
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 // ---------- noise ----------
 const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
 const vnoise=(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  const a=hash(xi,yi),b=hash(xi+1,yi),c=hash(xi,yi+1),d=hash(xi+1,yi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
 const fbm=(x,y)=>{let s=0,a=0.5,f=1;for(let i=0;i<4;i++){s+=a*vnoise(x*f,y*f);f*=2;a*=0.5}return s};
 const smooth=(e0,e1,x)=>{const t=Math.max(0,Math.min(1,(x-e0)/(e1-e0)));return t*t*(3-2*t)};
 // ---------- river ----------
 const RP=[[8,-62],[7,-46],[1,-30],[-6,-14],[-3,0],[-5,10],[1,20],[-3,30],[-6,40],[-9,52],[-11,62]].map(p=>new THREE.Vector3(p[0],0,p[1]));
 const rcurve=new THREE.CatmullRomCurve3(RP);const RS=rcurve.getSpacedPoints(260);
 const riverInfo=(x,z)=>{let best=1e9,bi=0;for(let i=0;i<RS.length;i+=2){const dx=RS[i].x-x,dz=RS[i].z-z,d=dx*dx+dz*dz;if(d<best){best=d;bi=i}}return {d:Math.sqrt(best),t:bi/(RS.length-1)}};
 const bedH=t=>Math.max(-0.6,9.5*(1-t)*(1-t)-0.4);
 // ---------- land shape ----------
 const halfW=z=>z<-42?95:Math.max(10,58-(z+42)*0.36);
 const spine=z=>5*Math.sin(z*0.05)+2*Math.sin(z*0.13);
 const coast=(x,z)=>halfW(z)-Math.abs(x-spine(z))+(fbm(x*0.045+3,z*0.045)-0.5)*10;
 const zones=SC.map(s=>({id:s.id,x:s.zone.c[0],z:s.zone.c[1],h:s.zone.h}));
 function height(x,z){const d=coast(x,z);if(d<0)return Math.max(-7,-1-(-d)*0.18);
  let h=Math.min(d*0.32,1.6);
  h+=fbm(x*0.06,z*0.06)*3.2;
  h+=Math.min(11,Math.max(0,(-z-22))*0.24)*(0.7+fbm(x*0.03,z*0.03));
  h+=9*Math.exp(-((x-26)**2+(z+30)**2)/420);
  h+=2.5*Math.exp(-((x+30)**2+(z+8)**2)/500);
  const ri=riverInfo(x,z);if(ri.d<9){const bh=bedH(ri.t);const k=smooth(9,1.2,ri.d);h=h*(1-k)+(bh+ri.d*0.18)*k;if(ri.d<1.6)h=Math.min(h,bh-0.25)}
  for(const zn of zones){const dz=Math.hypot(x-zn.x,z-zn.z);const w=smooth(17,11,dz);if(w>0)h=h*(1-w)+zn.h*w}
  if(d<3)h=Math.min(h,d*0.5);
  else if(h>0.9&&ri.d>3.2){let zw2=0;for(const zn of zones)zw2=Math.max(zw2,smooth(17,11,Math.hypot(x-zn.x,z-zn.z)));if(zw2<0.5)h=h*0.25+Math.round(h/0.8)*0.8*0.75}
  return h}
 // ---------- terrain ----------
 const TW=200,TD=150,SX=260,SZ=196;
 const geo=new THREE.PlaneGeometry(TW,TD,SX,SZ);geo.rotateX(-Math.PI/2);
 const pos=geo.attributes.position;const N=pos.count;const cols=new Float32Array(N*3);const baseCol=new Float32Array(N*3);const zw=new Float32Array(N*2);
 const sand=C3(0xe2cf98),grassA=C3(0x86bd5e),grassB=C3(0x6fa651),rock=C3(0xb8a68c),snow=C3(0xf0e8dc),seab=C3(0x7fbfba),deep=C3(0x2f7f98),forestC=C3(0x6aa451);
 const tmp=new THREE.Color();
 for(let i=0;i<N;i++){const x=pos.getX(i),z=pos.getZ(i);const h=height(x,z);pos.setY(i,h);
  const d=coast(x,z);let c;
  if(h<0)c=seab.clone().lerp(deep,Math.min(1,-h/6));
  else if(h<0.9&&d<5)c=sand.clone();
  else{c=grassA.clone().lerp(grassB,fbm(x*0.08,z*0.08));c.offsetHSL(0,0,(hash(x*3,z*3)-0.5)*0.05);if(h>5)c.lerp(C3(0xa9b26c),smooth(5,8,h)*0.6);if(h>9)c.lerp(rock,smooth(9,13,h));if(h>15)c.lerp(snow,smooth(15,18,h));if(fbm(x*0.05+9,z*0.05)>0.56&&h>1.5&&h<12)c.lerp(forestC,0.6)}
  baseCol[i*3]=c.r;baseCol[i*3+1]=c.g;baseCol[i*3+2]=c.b;
  let bz=-1,bw=0;zones.forEach((zn,k)=>{const w=smooth(22,9,Math.hypot(x-zn.x,z-zn.z));if(w>bw){bw=w;bz=k}});zw[i*2]=bz;zw[i*2+1]=bw}
 cols.set(baseCol);geo.setAttribute('color',new THREE.BufferAttribute(cols,3));geo.computeVertexNormals();
 const terrain=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));terrain.receiveShadow=true;terrain.castShadow=true;scene.add(terrain);
 {const rr=(w,d,r)=>{const s=new THREE.Shape();s.moveTo(-w/2+r,-d/2);s.lineTo(w/2-r,-d/2);s.quadraticCurveTo(w/2,-d/2,w/2,-d/2+r);s.lineTo(w/2,d/2-r);s.quadraticCurveTo(w/2,d/2,w/2-r,d/2);s.lineTo(-w/2+r,d/2);s.quadraticCurveTo(-w/2,d/2,-w/2,d/2-r);s.lineTo(-w/2,-d/2+r);s.quadraticCurveTo(-w/2,-d/2,-w/2+r,-d/2);return s};
  [[TW+3,TD+3,1.2,0x8cc265,-8.6],[TW+2,TD+2,3,0xa0714a,-12],[TW,TD,3,0x7c5537,-15.4]].forEach(([w,d,h,c,y])=>{const g=new THREE.ExtrudeGeometry(rr(w,d,5),{depth:h,bevelEnabled:true,bevelSize:0.8,bevelThickness:0.8,bevelSegments:3,curveSegments:8});g.rotateX(-Math.PI/2);const m=new THREE.Mesh(g,M(c,{flatShading:false}));m.position.y=y;m.receiveShadow=true;scene.add(m)});
  const gm=new THREE.MeshLambertMaterial({color:0x5fb7cf,transparent:true,opacity:0.6,side:THREE.DoubleSide});[[TW+1,0,(TD+1)/2,0],[TW+1,0,-(TD+1)/2,0],[TD+1,(TW+1)/2,0,Math.PI/2],[TD+1,-(TW+1)/2,0,Math.PI/2]].forEach(([w,x,z,ry])=>{const pl=new THREE.Mesh(new THREE.PlaneGeometry(w,7.2),gm);pl.position.set(x,-3.8,z);pl.rotation.y=ry;scene.add(pl)})}
 // sea
 const seaG=new THREE.PlaneGeometry(TW+2,TD+2,110,84);seaG.rotateX(-Math.PI/2);const seaBase=Float32Array.from(seaG.attributes.position.array);
 const sea=new THREE.Mesh(seaG,new THREE.MeshPhongMaterial({color:0x3fa9c9,transparent:true,opacity:0.9,shininess:70,specular:0xbfe8f0,flatShading:true}));sea.position.y=-0.15;scene.add(sea);
 // river ribbon
 const rv=[],ri=[];RS.forEach((p,i)=>{const t=i/(RS.length-1);const tan=rcurve.getTangentAt(Math.min(0.999,t));const nx=-tan.z,nz=tan.x;const y=bedH(t)+0.05;const w=0.9+t*2.2;
  rv.push(p.x+nx*w,y,p.z+nz*w,p.x-nx*w,y,p.z-nz*w);if(i<RS.length-1){const a=i*2;ri.push(a,a+1,a+2,a+1,a+3,a+2)}});
 const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(rv,3));rg.setIndex(ri);rg.computeVertexNormals();
 const foam=(o)=>{const v=[],ix=[];RS.forEach((p,i)=>{const t=i/(RS.length-1);const tan=rcurve.getTangentAt(Math.min(0.999,t));const nx=-tan.z,nz=tan.x;const y=bedH(t)+0.09;const w=(0.9+t*2.2)*o;const a=w-0.12*Math.sign(o),b=w+0.1*Math.sign(o);v.push(p.x+nx*a,y,p.z+nz*a,p.x+nx*b,y,p.z+nz*b);if(i<RS.length-1){const k=i*2;ix.push(k,k+1,k+2,k+1,k+3,k+2)}});const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(ix);scene.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xf4fbf8,transparent:true,opacity:0.8,side:THREE.DoubleSide})))};foam(1);foam(-1);
 const riverM=new THREE.MeshPhongMaterial({color:0x48b3cc,transparent:true,opacity:0.9,shininess:60,side:THREE.DoubleSide});const river=new THREE.Mesh(rg,riverM);scene.add(river);const riverBase=Float32Array.from(rv);
 // instanced forest
 {const cr=new THREE.ConeGeometry(0.7,2,6),tr=new THREE.CylinderGeometry(0.1,0.14,0.6,5);const pts=[];
  for(let i=0;i<4200&&pts.length<1500;i++){const x=(hash(i,1)-0.5)*TW,z=(hash(i,2)-0.5)*TD;const h=height(x,z);if(h<1.5||h>13)continue;if(fbm(x*0.05+9,z*0.05)<0.54)continue;if(zones.some(zn=>Math.hypot(x-zn.x,z-zn.z)<15))continue;if(riverInfo(x,z).d<2.5)continue;pts.push([x,h,z,0.7+hash(i,3)*0.7])}
  const hi=pts.filter(p=>p[1]>4.5),lo=pts.filter(p=>p[1]<=4.5);const m4=new THREE.Matrix4();
  const c1=new THREE.InstancedMesh(new THREE.ConeGeometry(0.85,1.2,7),M(0x3f6e45),hi.length),c2=new THREE.InstancedMesh(new THREE.ConeGeometry(0.62,1.1,7),M(0x5e9358),hi.length);
  hi.forEach((p,i)=>{m4.makeScale(p[3],p[3],p[3]);m4.setPosition(p[0],p[1]+0.8*p[3],p[2]);c1.setMatrixAt(i,m4);m4.setPosition(p[0],p[1]+1.45*p[3],p[2]);c2.setMatrixAt(i,m4)});
  const b1=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.75,1),M(0x6aa84f),lo.length),b2=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55,1),M(0x82bd5c),lo.length);
  lo.forEach((p,i)=>{m4.makeScale(p[3],p[3],p[3]);m4.setPosition(p[0],p[1]+1.35*p[3],p[2]);b1.setMatrixAt(i,m4);m4.setPosition(p[0]+0.35*p[3],p[1]+1.85*p[3],p[2]+0.2*p[3]);b2.setMatrixAt(i,m4)});
  const it=new THREE.InstancedMesh(tr,M(0x6e4a30),pts.length);pts.forEach((p,i)=>{m4.makeScale(p[3],p[3]*1.4,p[3]);m4.setPosition(p[0],p[1]+0.35*p[3],p[2]);it.setMatrixAt(i,m4)});
  [c1,c2,b1,b2].forEach(m=>{m.castShadow=true;m.receiveShadow=true});scene.add(c1,c2,b1,b2,it)}
 // roads between zones
 const roadM=M(0xc2a878);
 zones.forEach((a,i)=>{const b=zones[(i+1)%zones.length];const n=40;const pts=[];for(let k=0;k<=n;k++){const t=k/n;const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t+Math.sin(t*Math.PI)*6;pts.push(new THREE.Vector3(x,height(x,z)+0.12,z))}
  const cv=new THREE.CatmullRomCurve3(pts);const tube=new THREE.Mesh(new THREE.TubeGeometry(cv,80,0.35,4,false),roadM);tube.scale.y=0.3;tube.position.y=0.1;tube.receiveShadow=true;scene.add(tube)});
 // ---------- zone builders ----------
 const maps={};const TSZ=2.2;
 function box(g,w,h,d,c,x,y,z,mat){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat||M(c));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m}
 function tree(g,x,y,z,o){const t=new THREE.Group();const trk=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.09,0.45,6),M(0x6b4a2e));trk.position.y=0.22;
  const crn=new THREE.Mesh(new THREE.IcosahedronGeometry(0.42,1),M(0x5f9e4a));crn.position.y=0.85;crn.castShadow=true;const c2=new THREE.Mesh(new THREE.IcosahedronGeometry(0.28,1),crn.material);c2.position.set(0.22,0.28,0.1);c2.castShadow=true;crn.add(c2);t.add(trk,crn);t.position.set(x,y,z);g.add(t);o.trees.push({t,cr:crn,base:0.85+Math.random()*0.3});return t}
 const WALLS=[0xf3e6d0,0xeed4bd,0xe4ebdc,0xf2dfb4,0xdde4ea],ROOFS=[0xc8634a,0x557b98,0x6a8f55,0xc08440,0x7f5a80];let hN=0;
 const roofGeo=(w,d)=>{const rs=new THREE.Shape();rs.moveTo(-w/2-0.08,-0.02);rs.lineTo(0,0.34);rs.lineTo(w/2+0.08,-0.02);rs.lineTo(w/2+0.01,-0.02);rs.lineTo(0,0.26);rs.lineTo(-w/2-0.01,-0.02);return new THREE.ExtrudeGeometry(rs,{depth:d+0.16,bevelEnabled:false})};
 function house(g,x,y,z,wall,roof,o,s=1){const i=hN++;const h=new THREE.Group();const w=0.72*s,d=0.6*s,ht=(0.48+((i*37)%5)*0.05)*s;const wc=WALLS[i%5],rc=ROOFS[(i*3)%5];
  box(h,w,ht,d,wc,0,ht/2,0);box(h,w+0.04,0.07,d+0.04,0xb9a48a,0,0.035,0);
  const r=new THREE.Mesh(roofGeo(w,d),M(rc));r.position.set(0,ht,-d/2-0.08);r.castShadow=true;h.add(r);
  const gab=new THREE.Shape();gab.moveTo(-w/2,0);gab.lineTo(0,0.26);gab.lineTo(w/2,0);const gg=new THREE.ShapeGeometry(gab);[d/2+0.001,-d/2-0.001].forEach((zz,k)=>{const gm=new THREE.Mesh(gg,M(wc));gm.position.set(0,ht,zz);if(k)gm.rotation.y=Math.PI;h.add(gm)});
  const fr=new THREE.Mesh(new THREE.PlaneGeometry(0.2*s,0.2*s),M(0xfdfaf2));fr.position.set(-w/4,ht*0.58,d/2+0.004);h.add(fr);const wn=new THREE.Mesh(new THREE.PlaneGeometry(0.14*s,0.14*s),o.win);wn.position.set(-w/4,ht*0.58,d/2+0.008);h.add(wn);
  const dr=new THREE.Mesh(new THREE.PlaneGeometry(0.16*s,0.28*s),M(0x6e452a));dr.position.set(w/4,0.14*s+0.03,d/2+0.006);h.add(dr);
  const ch=box(h,0.1*s,0.28*s,0.1*s,0xa89580,-w/4,ht+0.2*s,-0.05);o.chim.push(ch);
  if(i%2===0){const fl=new THREE.Mesh(new THREE.IcosahedronGeometry(0.06*s,0),M([0xe0607a,0xf0c04e,0xffffff][i%3]));fl.position.set(-w/2+0.1,0.06,d/2+0.08);h.add(fl)}
  h.rotation.y=((i*53)%7-3)*0.06;h.position.set(x,y,z);g.add(h);return h}
 function landmark(o,l,P,y){const g=new THREE.Group();g.position.set(P.x,y,P.z);o.g.add(g);const w=o.win;const t=l.type;
  const winRow=(n,wid,hy,z0)=>{for(let i=0;i<n;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(0.2,0.22),w);m.position.set(-wid/2+wid/(n+1)*(i+1),hy,z0);g.add(m)}};
  const gable=(wid,dep,hy,c)=>{const r=new THREE.Mesh(new THREE.CylinderGeometry(0.01,Math.max(wid,dep)*0.56,0.5,4),M(c));r.rotation.y=Math.PI/4;r.scale.set(wid/Math.max(wid,dep)*1.2,1,dep/Math.max(wid,dep)*1.2);r.position.y=hy+0.25;r.castShadow=true;g.add(r);return r};
  if(t==='barn'){box(g,1.7,0.9,1.2,0xf1ece0,0,0.45,0);gable(1.7,1.2,0.9,0xb5452a);box(g,0.18,0.5,0.18,0x9c3a24,0.5,1.25,0.2);winRow(4,1.6,0.5,0.61);o.smokers.push(new THREE.Vector3(0.5,1.5,0.2).add(g.position))}
  else if(t==='school'){box(g,1.6,0.8,1,0xe8d9c0,0,0.4,0);box(g,1.75,0.12,1.12,0x4a5560,0,0.86,0);winRow(4,1.5,0.45,0.51);box(g,0.04,1,0.04,0x777777,0.9,0.9,0.4);o.flags.push(box(g,0.36,0.22,0.02,0xe2552b,1.08,1.28,0.4))}
  else if(t==='market'){[0xe2552b,0xe7b84a,0x3b82c4].forEach((c,i)=>{box(g,0.5,0.3,0.35,0x8c6a48,-0.6+i*0.6,0.15,-0.3);const a=box(g,0.6,0.06,0.45,c,-0.6+i*0.6,0.55,-0.3);a.rotation.x=0.15})}
  else if(t==='mill'){box(g,1,1.1,1,0xd8cfbf,0,0.55,0);gable(1,1,1.1,0x7a5a3a);winRow(2,0.9,0.6,0.51);const wh=new THREE.Mesh(new THREE.TorusGeometry(0.45,0.07,6,14),M(0x6b4a2e));wh.position.set(0.62,0.5,0);wh.rotation.y=Math.PI/2;g.add(wh);
   for(let k=0;k<6;k++){const sp=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.86,0.06),M(0x6b4a2e));sp.rotation.x=k*Math.PI/6;wh.add(sp)}o.wheel=wh}
  else if(t==='factory'){box(g,1.9,1.1,1.5,0xa4553a,0,0.55,0);for(let i=0;i<3;i++){const s=box(g,0.62,0.3,1.5,0x7a3a28,-0.62+i*0.62,1.25,0);s.rotation.z=0.4}box(g,0.28,2.4,0.28,0x8a3f2c,0.75,1.2,-0.5);winRow(5,1.8,0.55,0.76);o.smokers.push(new THREE.Vector3(0.75,2.5,-0.5).add(g.position))}
  else if(t==='hall'){box(g,1.7,0.8,1.1,0xf3efe6,0,0.4,0);gable(1.7,1.1,0.8,0x5a6470);winRow(4,1.6,0.45,0.56);const sp=new THREE.Group();for(let i=0;i<4;i++){const s=box(sp,0.34,0.03,0.5,0x1f3b6e,-0.6+i*0.4,1.12,0.18);s.rotation.x=-0.5}g.add(sp);sp.visible=false;o.solar.push(sp)}
  else if(t==='convent'){box(g,1.8,0.9,0.8,0xe9e0cf,0,0.45,-0.4);box(g,0.8,0.9,1.6,0xe9e0cf,-0.5,0.45,0.2);gable(1.8,0.8,0.9,0x8a4a32).position.z=-0.4;box(g,0.35,1.7,0.35,0xd9cfbc,0.75,0.85,0.45);const c=new THREE.Mesh(new THREE.ConeGeometry(0.28,0.5,4),M(0x5a6470));c.position.set(0.75,1.95,0.45);c.rotation.y=Math.PI/4;g.add(c);winRow(4,1.7,0.5,0.01);
   const sp=new THREE.Group();for(let i=0;i<4;i++){const s=box(sp,0.34,0.03,0.45,0x1f3b6e,-0.6+i*0.4,1.2,-0.25);s.rotation.x=-0.45}g.add(sp);sp.visible=false;o.solar.push(sp)}
  else if(t==='houses'){house(g,-0.5,0,-0.4,0xefe6d6,0xa9472c,o);house(g,0.45,0,-0.3,0xe8dcc6,0x8a4a32,o);house(g,0,0,0.5,0xf2ece0,0x5a6470,o)}
  else if(t==='shops'){for(let i=0;i<4;i++){const x=-0.75+i*0.5;box(g,0.45,0.6,0.5,0xe9dfcb,x,0.3,0);const sh=box(g,0.36,0.32,0.02,0x8a8a86,x,0.25,0.26);o.shutters.push({m:sh,col:C3([0xe2552b,0x3b82c4,0xe7b84a,0x5c9a3a][i])})}}
  else if(t==='station'){box(g,1.6,0.12,0.6,0xb8ab8c,0,0.06,-0.4);box(g,0.9,0.55,0.4,0xd8cfbf,0,0.35,-0.45);box(g,2,0.05,0.08,0x555555,0,0.03,0.2);box(g,2,0.05,0.08,0x555555,0,0.03,0.45)}
  else if(t==='brewery'){box(g,1.3,0.8,1,0xd9c7a5,-0.2,0.4,0);gable(1.3,1,0.8,0x6b4a2e).position.x=-0.2;const s=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.28,1.4,10),M(0xb0b6b8));s.position.set(0.65,0.7,0);s.castShadow=true;g.add(s);winRow(3,1.1,0.45,0.51)}
  else if(t==='bioreactor'){for(let i=0;i<6;i++){const tb=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,1.2,10),new THREE.MeshPhongMaterial({color:0x5fd18a,emissive:0x1f6a3a,transparent:true,opacity:0.8,shininess:90}));tb.position.set(-0.75+(i%3)*0.75,0.6,i<3?-0.35:0.35);tb.castShadow=true;g.add(tb);o.tubes=(o.tubes||[]).concat(tb)}box(g,2,0.08,1.2,0xd8dde0,0,0.04,0);box(g,2,0.06,0.06,0x8a9aa0,0,1.22,0)}
  else if(t==='datacenter'){box(g,1.8,0.8,1.1,0xcfd6da,0,0.4,0);for(let i=0;i<5;i++)box(g,0.22,0.08,0.22,0x7a8790,-0.7+i*0.35,0.84,0);winRow(6,1.7,0.4,0.56);const sp=new THREE.Group();for(let i=0;i<4;i++){const s=box(sp,0.4,0.03,0.5,0x1f3b6e,-0.6+i*0.42,0.95,-0.2);s.rotation.x=-0.4}g.add(sp);o.solar.push(sp);sp.visible=false}
  else if(t==='lab'){box(g,1.6,0.4,1.2,0xe9eef0,0,0.2,0);[[-0.4,0],[0.45,0.1]].forEach(([x,z],i)=>{const d=new THREE.Mesh(new THREE.SphereGeometry(0.5-i*0.1,14,8,0,Math.PI*2,0,Math.PI/2),new THREE.MeshPhongMaterial({color:0xbfeadf,transparent:true,opacity:0.55,shininess:100}));d.position.set(x,0.4,z);g.add(d);const pl=new THREE.Mesh(new THREE.ConeGeometry(0.18,0.4,6),M(0x4f9a35));pl.position.set(x,0.6,z);g.add(pl)});winRow(3,1.4,0.2,0.61)}
  else if(t==='turbine'){const mast=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.1,3.4,8),M(0xf2f2f0));mast.position.y=1.7;mast.castShadow=true;g.add(mast);const hub=new THREE.Group();hub.position.set(0,3.4,0.12);for(let k=0;k<3;k++){const bl=new THREE.Mesh(new THREE.BoxGeometry(0.08,1.4,0.03),M(0xf7f7f5));bl.position.y=0.7;const arm=new THREE.Group();arm.rotation.z=k*Math.PI*2/3;arm.add(bl);hub.add(arm)}g.add(hub);o.rotor=hub}
  else if(t==='college'){box(g,1.8,1,0.9,0xd9d2c4,0,0.5,0);box(g,1.9,0.1,1,0x4a5560,0,1.04,0);winRow(5,1.7,0.35,0.46);winRow(5,1.7,0.72,0.46)}
  const sc=new THREE.Group();const sm=M(0x8a7a5a);for(let i=0;i<5;i++){const pl=new THREE.Mesh(new THREE.BoxGeometry(0.05,1.3,0.05),sm);pl.position.set(-0.9+i*0.45,0.65,0.8);sc.add(pl)}
  for(let j=0;j<2;j++){const pk=new THREE.Mesh(new THREE.BoxGeometry(1.9,0.05,0.2),sm);pk.position.set(0,0.4+j*0.5,0.82);sc.add(pk)}const crane=new THREE.Group();const mast=new THREE.Mesh(new THREE.BoxGeometry(0.08,2.4,0.08),M(0xe7b84a));mast.position.y=1.2;const jib=new THREE.Mesh(new THREE.BoxGeometry(1.8,0.07,0.07),M(0xe7b84a));jib.position.set(0.6,2.4,0);crane.add(mast,jib);crane.position.set(-1.1,0,-0.6);sc.add(crane);o.cranes.push(crane);
  sc.visible=false;g.add(sc);o.scaff.push({g:sc,flag:l.on});
  const ban=new THREE.Group();const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.025,0.025,0.9,5),M(0x555555));pole.position.y=0.45;const fl=new THREE.Mesh(new THREE.PlaneGeometry(0.4,0.25),new THREE.MeshLambertMaterial({color:0xe2552b,side:THREE.DoubleSide}));fl.position.set(0.2,0.78,0);ban.add(pole,fl);ban.position.set(-0.9,0,-0.6);ban.visible=false;g.add(ban);o.banners.push({g:ban,fl,flag:l.on});
  return g}
 const has=(a,x,z)=>a&&a.some(p=>p[0]===x&&p[1]===z);
 function build(sc){const m=sc.map;const zn=zones.find(z=>z.id===sc.id);const off=new THREE.Vector3(zn.x,zn.h,zn.z);
  const g=new THREE.Group();g.position.copy(off);scene.add(g);
  const o={sc,g,center:off,fields:[],rows:[],trees:[],hedges:[],ponds:[],people:[],flags:[],solar:[],shutters:[],scaff:[],banners:[],cranes:[],lm:{},chim:[],smokers:[],win:new THREE.MeshLambertMaterial({color:0x2c3236,emissive:0x000000}),wheel:null,extra:[],cows:[],planted:[]};
  const lmAt={};(m.lm||[]).forEach(l=>lmAt[l.x+','+l.z]=l);
  for(let x=0;x<10;x++)for(let z=0;z<8;z++){const P=new THREE.Vector3((x-4.5)*TSZ,0,(z-3.5)*TSZ);const wx=off.x+P.x,wz=off.z+P.z;const l=lmAt[x+','+z];
   if(!l&&(riverInfo(wx,wz).d<2.6||coast(wx,wz)<4))continue;
   const type=l?'lm':has(m.forest,x,z)?'forest':has(m.town,x,z)?'town':has(m.pond,x,z)?'pond':(m.base==='mix'?((x*3+z*5)%4===0?'meadow':'field'):m.base);
   if(type==='field'){const pt=new THREE.Mesh(new THREE.BoxGeometry(TSZ*0.92,0.06,TSZ*0.92),M(0xb59a52));pt.position.set(P.x,0.03,P.z);pt.receiveShadow=true;g.add(pt);o.fields.push(pt);if((x+z)%2===1){const fm=M(0xf4eedf);for(let k=0;k<5;k++){const fp=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.22,0.05),fm);fp.position.set(P.x-TSZ*0.45+k*TSZ*0.225,0.11,P.z-TSZ*0.47);g.add(fp)}const rl=new THREE.Mesh(new THREE.BoxGeometry(TSZ*0.92,0.03,0.03),fm);rl.position.set(P.x,0.18,P.z-TSZ*0.47);g.add(rl)}
    for(let r=0;r<3;r++){const rw=new THREE.Mesh(new THREE.BoxGeometry(TSZ*0.8,0.12,0.16),M(0xc79f45));rw.position.set(P.x,0.1,P.z-0.6+r*0.6);rw.castShadow=true;g.add(rw);o.rows.push(rw)}}
   if(type==='pond'){const pd=new THREE.Mesh(new THREE.CylinderGeometry(0.8,0.8,0.06,18),new THREE.MeshPhongMaterial({color:0x3d8fc4,shininess:70}));pd.position.set(P.x,0.04,P.z);g.add(pd);o.ponds.push(pd)}
   if(type==='forest'){for(let k=0;k<4;k++)tree(g,P.x-0.6+k*0.4,0,P.z+(k%2?0.45:-0.4),o)}
   if(type==='town'){const pv=new THREE.Mesh(new THREE.BoxGeometry(TSZ*0.95,0.05,TSZ*0.95),M(0xc8bb9a));pv.position.set(P.x,0.02,P.z);pv.receiveShadow=true;g.add(pv);house(g,P.x-0.5,0,P.z-0.35,0xefe6d6,0xa9472c,o);house(g,P.x+0.45,0,P.z+0.4,0xe8dcc6,0x8a4a32,o)}
   if(type==='meadow'&&(x+z)%3===0){for(let k=0;k<2;k++){const cw=new THREE.Group();const b=box(cw,0.36,0.2,0.18,k?0x3a3a3a:0xf2ede4,0,0.2,0);box(cw,0.12,0.12,0.12,0xf2ede4,0.22,0.27,0);[[-0.12,-0.06],[0.12,-0.06],[-0.12,0.06],[0.12,0.06]].forEach(([a,c])=>box(cw,0.04,0.12,0.04,0x3a3a3a,a,0.06,c));cw.position.set(P.x+(k-0.5)*0.8,0,P.z);cw.userData={a:Math.random()*6.28,home:new THREE.Vector3(P.x,0,P.z)};g.add(cw);o.cows.push(cw)}}
   if((type==='field'||type==='meadow')&&(x+z)%2===0){const hd=new THREE.Mesh(new THREE.BoxGeometry(TSZ*0.9,0.34,0.22),M(0x4a7a34));hd.position.set(P.x,0.17,P.z+TSZ*0.47);hd.castShadow=true;g.add(hd);o.hedges.push(hd);if((x*5+z)%3===0)tree(g,P.x+0.9,0,P.z+0.9,o)}
   if(l){o.lm[l.k]=new THREE.Vector3(wx,zn.h,wz);landmark(o,l,P,0)}}
  for(let i=0;i<6;i++){const a=i*1.1,r=5+i*1.3;const pd=new THREE.Mesh(new THREE.CylinderGeometry(0.45,0.45,0.05,14),new THREE.MeshPhongMaterial({color:0x4aa0d0,shininess:70}));pd.position.set(Math.cos(a)*r,0.04,Math.sin(a)*r*0.7);pd.scale.set(0.01,1,0.01);if(coast(off.x+pd.position.x,off.z+pd.position.z)<4||riverInfo(off.x+pd.position.x,off.z+pd.position.z).d<3){continue}g.add(pd);o.extra.push(pd)}
  const fg=new THREE.BufferGeometry();const fp=[],fc=[];const pal=[[1,.85,.2],[1,.45,.6],[.95,.95,1],[.7,.5,1]];for(let k=0;k<420;k++){const a=Math.random()*6.28,r=Math.sqrt(Math.random())*13;if(coast(off.x+Math.cos(a)*r,off.z+Math.sin(a)*r*0.8)<4)continue;fp.push(Math.cos(a)*r,0.08,Math.sin(a)*r*0.8);fc.push(...pal[k%4])}
  fg.setAttribute('position',new THREE.Float32BufferAttribute(fp,3));fg.setAttribute('color',new THREE.Float32BufferAttribute(fc,3));o.flowers=new THREE.Points(fg,new THREE.PointsMaterial({size:0.16,vertexColors:true,transparent:true,opacity:0}));g.add(o.flowers);
  const pcols=[0xe0714f,0x3b82c4,0x5c9a3a,0xd9a521,0x8a6bd1,0xf1ece0];const hubs=Object.values(o.lm).map(v=>v.clone().sub(off).setY(0));if(!hubs.length)hubs.push(new THREE.Vector3());
  for(let i=0;i<30;i++){const pg=new THREE.Group();const b=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.1,0.28,6),M(pcols[i%6]));b.position.y=0.14;const hd=new THREE.Mesh(new THREE.SphereGeometry(0.075,8,6),M(0xf0c9a0));hd.position.y=0.36;pg.add(b,hd);pg.children.forEach(c=>c.castShadow=true);
   pg.userData={hub:hubs[i%hubs.length],a:Math.random()*6.28,rad:0.9+Math.random()*0.8,sp:0.2+Math.random()*0.4};pg.visible=false;g.add(pg);o.people.push(pg)}
  o.birds=[];for(let i=0;i<12;i++){const bd=new THREE.Group();const wm=new THREE.MeshBasicMaterial({color:0x2a2a2a,side:THREE.DoubleSide});const w1=new THREE.Mesh(new THREE.PlaneGeometry(0.28,0.08),wm);w1.position.x=-0.13;const w2=w1.clone();w2.position.x=0.13;bd.add(w1,w2);bd.userData={a:Math.random()*6.28,r:3+Math.random()*8,h:4+Math.random()*3,s:0.3+Math.random()*0.3,w1,w2};bd.visible=false;g.add(bd);o.birds.push(bd)}
  const NP=160;const pgm=new THREE.BufferGeometry();pgm.setAttribute('position',new THREE.BufferAttribute(new Float32Array(NP*3),3));o.pmat=new THREE.PointsMaterial({size:0.24,transparent:true,opacity:0,color:0xffffff});o.parts=new THREE.Points(pgm,o.pmat);o.parts.frustumCulled=false;scene.add(o.parts);o.pv=new Float32Array(NP*3);o.plife=0;o.pkind='';
  // smoke puffs
  o.smoke=[];o.smokers.forEach(sp=>{for(let k=0;k<5;k++){const s=new THREE.Mesh(new THREE.IcosahedronGeometry(0.18,0),new THREE.MeshLambertMaterial({color:0xdddddd,transparent:true,opacity:0.6}));s.position.copy(sp);s.userData={base:sp.clone(),t:k/5};g.add(s);o.smoke.push(s)}});
  o.state={...sc.start};o.dispV=sc.start.v;
  return o}
 SC.forEach(s=>maps[s.id]=build(s));
 // ---------- clouds, boats, gulls ----------
 const clouds=[];for(let i=0;i<16;i++){const c=new THREE.Group();const n=3+Math.floor(hash(i,9)*3);for(let k=0;k<n;k++){const s=new THREE.Mesh(new THREE.IcosahedronGeometry(2+hash(i,k)*2,0),new THREE.MeshLambertMaterial({color:0xffffff,transparent:true,opacity:0.92,flatShading:true}));s.position.set(k*2.6-n,hash(k,i)*1.2,hash(i+k,3)*2);s.castShadow=true;c.add(s)}
  c.position.set((hash(i,4)-0.5)*220,24+hash(i,5)*8,(hash(i,6)-0.5)*170);c.userData={sp:1+hash(i,7)*1.5};scene.add(c);clouds.push(c)}
 const boats=[];for(let i=0;i<6;i++){const b=new THREE.Group();const hull=new THREE.Mesh(new THREE.BoxGeometry(1.6,0.4,0.6),M(0x8a4a32));hull.position.y=0.1;const sail=new THREE.Mesh(new THREE.ConeGeometry(0.5,1.6,3),M(0xf5f1e3));sail.position.set(0,1,0);sail.scale.z=0.15;b.add(hull,sail);b.children.forEach(c=>c.castShadow=true);
  b.userData={a:i/6*Math.PI*2,rx:84+hash(i,1)*10,rz:62+hash(i,2)*6,sp:0.02+hash(i,3)*0.02};scene.add(b);boats.push(b)}
 const gulls=[];for(let i=0;i<14;i++){const bd=new THREE.Group();const wm=new THREE.MeshBasicMaterial({color:0xf7f7f7,side:THREE.DoubleSide});const w1=new THREE.Mesh(new THREE.PlaneGeometry(0.6,0.14),wm);w1.position.x=-0.28;const w2=w1.clone();w2.position.x=0.28;bd.add(w1,w2);bd.userData={a:Math.random()*6.28,r:60+Math.random()*30,h:8+Math.random()*6,s:0.05+Math.random()*0.05,w1,w2};scene.add(bd);gulls.push(bd)}
 // ---------- links between zones ----------
 const linkG=new THREE.Group();scene.add(linkG);const links=[];
 const zc=id=>{if(id==='ext')return new THREE.Vector3(0,0,-75);const z=zones.find(q=>q.id===id);return new THREE.Vector3(z.x,z.h+1,z.z)};
 api.link=(a,b,strong)=>{if(a===b)return;const A=zc(a),B=zc(b);const mid=A.clone().add(B).multiplyScalar(0.5);mid.y=Math.max(A.y,B.y)+14+A.distanceTo(B)*0.08;
  const cv=new THREE.QuadraticBezierCurve3(A,mid,B);const tube=new THREE.Mesh(new THREE.TubeGeometry(cv,50,strong?0.16:0.1,6,false),new THREE.MeshBasicMaterial({color:strong?0xffb23a:0xe2552b,transparent:true,opacity:strong?0.7:0.5}));linkG.add(tube);
  const dots=[];for(let k=0;k<(strong?6:3);k++){const s=new THREE.Mesh(new THREE.SphereGeometry(strong?0.32:0.24,10,8),new THREE.MeshBasicMaterial({color:0xfff2b3}));linkG.add(s);dots.push({s,t:k/6})}links.push({cv,dots,tube,born:performance.now()})};
 api.clearLinks=()=>{linkG.clear();links.length=0};
 // ---------- camera/focus ----------
 let active=null;const tgt=new THREE.Vector3(0,0,6);let dist=175,want={p:new THREE.Vector3(0,0,4),d:175},ang=0.9;
 let over=false,zoomMul=1,lastFocus=null;
 api.select=id=>{active=id?maps[id]:null;over=false;zoomMul=1};
 api.isOver=()=>over;
 api.overview=()=>{over=!over;if(over){want={p:new THREE.Vector3(0,0,4),d:175}}else api.focus(lastFocus||(active&&active.sc.id));return over};
 api.focus=k=>{if(k!=='region')lastFocus=k;if(over&&k!=='region')return;zoomMul=1;if(k==='region'||(!k&&!active)){want={p:new THREE.Vector3(0,0,4),d:175};return}
  if(maps[k]){want={p:maps[k].center.clone(),d:40};return}
  if(active){const v=active.lm[k];if(v){want={p:v.clone(),d:15};return}want={p:active.center.clone().add(new THREE.Vector3(k==='river'?-3:2,0,k==='town'?3:-2)),d:24}}};
 // ---------- fx ----------
 let call={el:$('#callout'),pos:null,t:0};let flash=0,flashC=0xffffff,shake=0;
 api.fx=(kind,at,text)=>{if(!active)return;const o=active;const p=(at&&o.lm[at])?o.lm[at].clone():o.center.clone().add(new THREE.Vector3((Math.random()-0.5)*8,0,(Math.random()-0.5)*6));
  o.pkind=kind;o.plife=reduce?0.01:2.6;const a=o.parts.geometry.attributes.position.array;const rain=kind==='rain'||kind==='storm';
  o.pmat.color.setHex({bloom:0x6fd14a,wither:0x9a6a35,crowd:0xffffff,lights:0xffd24a,banners:0xffe08a,build:0xd9c7a5,dust:0xb08a55,rain:0x8fc8ff,storm:0x6a7a8a,solar:0x4a7adf,open:0xff8a5a,smoke:0xdddddd,combo:0xffd24a,link:0xffb23a}[kind]||0xffffff);o.pmat.size=rain?0.13:0.26;
  for(let i=0;i<a.length/3;i++){const an=Math.random()*6.28,r=Math.random()*(rain?9:1.8);a[i*3]=p.x+Math.cos(an)*r;a[i*3+1]=p.y+(rain?5+Math.random()*5:0.4+Math.random()*0.5);a[i*3+2]=p.z+Math.sin(an)*r;
   o.pv[i*3]=(Math.random()-0.5)*(kind==='dust'?3:1.3);o.pv[i*3+1]=rain?-6-Math.random()*3:(kind==='wither'?0.6:1.3+Math.random()*1.8);o.pv[i*3+2]=(Math.random()-0.5)*(kind==='dust'?3:1.3)}
  o.parts.geometry.attributes.position.needsUpdate=true;o.pbase=p.y;
  if(kind==='crowd')o.people.forEach(pp=>{pp.userData.rush=p.clone().sub(o.center).setY(0);pp.userData.rushT=4.5});
  if(kind==='bloom'&&o.planted.length<40){for(let k=0;k<3;k++){const an=Math.random()*6.28,r=3+Math.random()*9;const t=tree(o.g,Math.cos(an)*r,0,Math.sin(an)*r*0.8,o);t.scale.setScalar(0.01);o.planted.push(t)}}
  if(kind==='wither'&&o.planted.length){const t=o.planted.pop();t.userData.fall=1}
  if(kind==='build')o.cranes.forEach(c=>c.userData.spin=3);
  if(kind==='storm'||kind==='wither'){flash=1;flashC=0xff9a7a}else if(kind==='combo'||kind==='lights'||kind==='link'){flash=1;flashC=0xffe9a8}
  if(kind==='storm')shake=1;
  if(text){call.pos=p.clone().setY(p.y+2.8);call.t=3.4;call.el.textContent=text;call.el.hidden=false}};
 api.ending=k=>{if(k==='tri'&&active){['a','b','c','d','e'].filter(x=>x!==active.sc.id).forEach(x=>api.link(active.sc.id,x,true))}};

 // ---------- styles graphiques ----------
 let STY='lowpoly',forceNight=false;const toonGrad=(()=>{const d=new Uint8Array([90,170,255]);const t=new THREE.DataTexture(d,3,1,THREE.LuminanceFormat);t.minFilter=t.magFilter=THREE.NearestFilter;t.needsUpdate=true;return t})();
 const origMat=new Map();const edgeGroup=new THREE.Group();scene.add(edgeGroup);let edgesBuilt=false;
 function toToon(on){scene.traverse(o=>{if(!o.isMesh||o===terrain||o===sea||o===river)return;const m=o.material;if(!m||Array.isArray(m))return;
  if(on){if(m.isMeshLambertMaterial&&!origMat.has(o)){origMat.set(o,m);const t=new THREE.MeshToonMaterial({color:m.color,gradientMap:toonGrad,transparent:m.transparent,opacity:m.opacity,emissive:m.emissive||0x000000});o.material=t}}
  else if(origMat.has(o)){o.material=origMat.get(o);origMat.delete(o)}})}
 function buildEdges(){if(edgesBuilt)return;edgesBuilt=true;const mat=new THREE.LineBasicMaterial({color:0x2a2420,transparent:true,opacity:0.55});
  Object.values(maps).forEach(o=>o.g.traverse(m=>{if(m.isMesh&&m.geometry&&(m.geometry.type==='BoxGeometry'||m.geometry.type==='CylinderGeometry')&&m.geometry.parameters&&((m.geometry.parameters.height||0)>0.25)){const e=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry,30),mat);m.add(e);e.userData.edge=1}}))}
 function showEdges(v){Object.values(maps).forEach(o=>o.g.traverse(m=>{if(m.userData&&m.userData.edge)m.visible=v}))}
 const STYLES={
  lowpoly:{css:'',pr:Math.min(devicePixelRatio,2)},
  aquarelle:{css:'saturate(.72) brightness(1.08) contrast(.9) blur(.35px)',paper:true,pr:Math.min(devicePixelRatio,2)},
  maquette:{css:'saturate(1.15) contrast(1.05)',toon:true,edges:true,pr:Math.min(devicePixelRatio,2)},
  nuit:{css:'saturate(1.25) contrast(1.08)',night:true,pr:Math.min(devicePixelRatio,2)},
  carte:{css:'sepia(.9) saturate(.8) contrast(1.12) brightness(1.02)',paper:true,vignette:true,toon:true,edges:true,pr:Math.min(devicePixelRatio,2)},
  pixel:{css:'saturate(1.2) contrast(1.05)',pr:0.28,pixel:true},
  plan:{css:'grayscale(1) invert(1) sepia(1) hue-rotate(175deg) saturate(2.4) brightness(.85) contrast(1.2)',toon:true,edges:true,pr:Math.min(devicePixelRatio,2)}};
 api.styles=Object.keys(STYLES);
 api.setStyle=name=>{const st=STYLES[name]||STYLES.lowpoly;STY=STYLES[name]?name:'lowpoly';const cv=R.domElement;cv.style.filter=st.css||'';cv.style.imageRendering=st.pixel?'pixelated':'';
  R.setPixelRatio(st.pr);resize();if(st.edges)buildEdges();showEdges(!!st.edges);toToon(!!st.toon);forceNight=!!st.night;
  document.body.classList.toggle('paper',!!st.paper);document.body.classList.toggle('vignette',!!st.vignette);document.body.dataset.style=STY;try{localStorage.setItem('ctg-style',STY)}catch(e){}};
 api.jump=()=>{tgt.copy(want.p);dist=Math.min(200,want.d*zoomMul)};
 api.snapshot=()=>{try{return R.domElement.toDataURL('image/jpeg',0.85)}catch(e){return null}};
 // ---------- labels ----------
 const labels=SC.map(s=>{const d=document.createElement('div');d.className='callout zl';document.body.appendChild(d);return {d,s}});
 api.refresh=()=>{};
 // ---------- paint ----------
 const COL={fieldA:C3(0x8f7442),fieldB:C3(0x5f8f35),rowA:C3(0x7a6430),rowB:C3(0x3f6b25),crownA:C3(0x8a7a42),crownB:C3(0x3a6c2e),hedgeA:C3(0x7a6a3a),hedgeB:C3(0x3f7230),dry:C3(0xbfae7a),lush:C3(0x8cc265)};
 const lerpC=(m,a,b,t,s)=>m.color.lerp(a.clone().lerp(b,t),s);
 const zoneIdx={};zones.forEach((z,k)=>zoneIdx[z.id]=k);
 function recolor(){let dirty=false;const targ=zones.map(zn=>{const o=maps[zn.id];const g=(o===active&&S.role)?S.g:(ctx.stateOf(zn.id)||o.sc.start);return g.v});
  zones.forEach((zn,k)=>{const o=maps[zn.id];const t=targ[k];if(Math.abs(o.dispV-t)>0.2){o.dispV+=(t-o.dispV)*0.06;dirty=true}});
  if(!dirty&&recolor.done)return;recolor.done=true;
  const vz=zones.map(zn=>(maps[zn.id].dispV-10)/90);
  for(let i=0;i<N;i++){const k=zw[i*2],w=zw[i*2+1];if(k<0||w<=0||pos.getY(i)<0.4)continue;const v=vz[k];tmp.copy(COL.dry).lerp(COL.lush,Math.max(0,Math.min(1,v)));const ww=w*0.6;
   cols[i*3]=baseCol[i*3]*(1-ww)+tmp.r*ww;cols[i*3+1]=baseCol[i*3+1]*(1-ww)+tmp.g*ww;cols[i*3+2]=baseCol[i*3+2]*(1-ww)+tmp.b*ww}
  geo.attributes.color.needsUpdate=true}
 function paint(o,g,sp,now,dt,isA){const v=(g.v-10)/90,c=(g.c-10)/90,r=(g.r-10)/90,e=(g.e-10)/90;
  o.fields.forEach(m=>lerpC(m.material,COL.fieldA,COL.fieldB,v,sp));o.rows.forEach(m=>{lerpC(m.material,COL.rowA,COL.rowB,v,sp);m.scale.y+=((0.3+v*1.8)-m.scale.y)*sp});
  o.trees.forEach((tr,i)=>{if(tr.t.userData.fall){tr.t.rotation.z+=dt*1.5;if(tr.t.rotation.z>1.5){tr.t.visible=false}return}
   const bare=v<0.25&&i%2===0;const scl=bare?0.05:(0.5+v*0.75)*tr.base;tr.cr.scale.setScalar(tr.cr.scale.x+(scl-tr.cr.scale.x)*sp);lerpC(tr.cr.material,COL.crownA,COL.crownB,v,sp);if(tr.t.scale.x<1)tr.t.scale.setScalar(Math.min(1,tr.t.scale.x+dt*0.6))});
  const nh=Math.round(o.hedges.length*Math.min(1,v*1.15));o.hedges.forEach((h,i)=>{const on=i<nh;h.scale.y+=((on?1:0.02)-h.scale.y)*sp;h.visible=h.scale.y>0.05;lerpC(h.material,COL.hedgeA,COL.hedgeB,v,sp)});
  o.ponds.forEach(pd=>{const t=0.25+v*0.85;pd.scale.x+=(t-pd.scale.x)*sp;pd.scale.z=pd.scale.x});
  o.extra.forEach((pd,i)=>{const t=v>0.42+i*0.08?1:0.01;pd.scale.x+=(t-pd.scale.x)*sp;pd.scale.z=pd.scale.x});
  o.flowers.material.opacity+=((Math.max(0,(v-0.45)*1.8))-o.flowers.material.opacity)*sp;
  const nb=Math.round(o.birds.length*Math.max(0,(v-0.35)/0.65));o.birds.forEach((b,i)=>{b.visible=i<nb;if(!b.visible)return;const u=b.userData;u.a+=dt*u.s;b.position.set(Math.cos(u.a)*u.r,u.h+Math.sin(u.a*3)*0.3,Math.sin(u.a)*u.r);b.rotation.y=-u.a;const f=Math.sin(now/120+i)*0.6;u.w1.rotation.z=f;u.w2.rotation.z=-f});
  o.cows.forEach(cw=>{const u=cw.userData;u.a+=dt*0.15*(reduce?0:1);cw.position.x=u.home.x+Math.cos(u.a)*0.5;cw.position.z=u.home.z+Math.sin(u.a*0.7)*0.4;cw.rotation.y=-u.a;cw.visible=v>0.15});
  const darkMap=o.sc.map.dark&&!(S.flags[o.sc.map.dark]||S.combo)&&isA;const lit=darkMap?0.03:Math.max(nightK*0.8,(isA&&S.combo)?1:Math.max(0.05,r-0.15));o.win.emissive.lerp(C3(0xffc861).multiplyScalar(lit),sp);
  o.solar.forEach(s=>s.visible=isA&&!!(S.flags.solar||S.flags.energy||S.flags.syn_solar_e||(o.sc.id==='d'&&S.combo)));
  o.shutters.forEach((sh,i)=>{const open=isA&&((r+e)/2>0.3+i*0.12||S.flags.shops);sh.m.material.color.lerp(open?sh.col:C3(0x8a8a86),sp);sh.m.scale.y+=((open?0.35:1)-sh.m.scale.y)*sp;sh.m.position.y=0.25+(1-sh.m.scale.y)*0.16});
  const cri=S.flow.indexOf('crisis');o.scaff.forEach(x=>x.g.visible=isA&&!!(x.flag&&S.flags[x.flag])&&S.step<cri);
  o.cranes.forEach(cr=>{cr.rotation.y+=dt*(cr.userData.spin>0?1.2:0.15);if(cr.userData.spin>0)cr.userData.spin-=dt});
  o.banners.forEach((b,i)=>{const on=isA&&((b.flag&&S.flags[b.flag])||e>0.55);b.g.visible=on;if(on)b.fl.rotation.y=Math.sin(now/300+i)*0.4});
  o.flags.forEach(f=>f.rotation.y=Math.sin(now/400)*0.3);
  if(o.wheel)o.wheel.rotation.x+=dt*(0.2+v*2.5)*(reduce?0:1);
  if(o.rotor)o.rotor.rotation.z+=dt*(0.8+e*2)*(reduce?0:1);
  if(o.tubes)o.tubes.forEach((tb,i)=>{const on=isA?!!(S.flags.algae):true;tb.visible=on||i<2;tb.material.emissive.setHex(v>0.4?0x1f6a3a:0x5a5a1a);tb.material.emissiveIntensity=0.6+Math.sin(now/400+i)*0.3});
  o.smoke.forEach(s=>{const u=s.userData;u.t+=dt*0.25;if(u.t>1)u.t=0;s.position.set(u.base.x+u.t*0.6,u.base.y+u.t*1.6,u.base.z);s.scale.setScalar(0.5+u.t*1.5);s.material.opacity=(isA&&e>0.35?0.55:0.25)*(1-u.t)});
  const np=Math.round((0.12+c*0.88)*o.people.length);o.people.forEach((pp,i)=>{pp.visible=i<np&&(isA||i<8);const u=pp.userData;u.a+=dt*u.sp*(reduce?0:1);let hx=u.hub.x,hz=u.hub.z,rad=u.rad;
   if(u.rushT>0){u.rushT-=dt;hx=u.rush.x;hz=u.rush.z;rad=0.7}pp.position.x+=((hx+Math.cos(u.a)*rad)-pp.position.x)*Math.min(1,dt*2);pp.position.z+=((hz+Math.sin(u.a)*rad*0.7)-pp.position.z)*Math.min(1,dt*2);pp.position.y=0.02});
 }
 api.env=()=>{if(!active||!S.role){$('#haze').style.opacity=0;return}$('#haze').style.opacity=Math.max(0,(45-S.g.v)/45)*0.3};
 function resize(){const w=innerWidth,h=innerHeight;R.setSize(w,h,false);cam.aspect=w/h;if(w>900){const pw=Math.min(460,w-32)+16;cam.setViewOffset(w,h,pw/2,0,w,h)}else{cam.setViewOffset(w,h,0,h*0.22,w,h)}cam.updateProjectionMatrix()}
 addEventListener('resize',resize);resize();
 R.domElement.addEventListener('wheel',ev=>{ev.preventDefault();zoomMul=Math.max(0.45,Math.min(200/Math.max(10,want.d),zoomMul*(ev.deltaY>0?1.12:0.89)))},{passive:false});
 {let drag=null;R.domElement.addEventListener('pointerdown',ev=>{drag={x:ev.clientX,a:ang}});addEventListener('pointerup',()=>drag=null);addEventListener('pointermove',ev=>{if(drag)ang=drag.a+(ev.clientX-drag.x)*0.006})}
 // ---------- day/night ----------
 let nightK=0;const t0=performance.now();
 let last=performance.now(),frame=0;
 function loop(now){const dt=Math.min(0.05,(now-last)/1000);last=now;frame++;
  const day=((now-t0)/1000/200+0.12)%1;const sunA=day*Math.PI*2;const fd=['end','real','home'].includes(S.flow[S.step])&&!forceNight;const el=forceNight?-0.6:fd?Math.max(0.55,Math.sin(sunA)):Math.sin(sunA);nightK=Math.max(0,Math.min(1,(-el+0.1)*2.2));
  const dayL=0.6+0.4*Math.max(0,Math.min(1,el*1.6+0.4));sun.intensity=0.3+0.55*dayL;hemi.intensity=0.32+0.2*dayL;if(forceNight){sun.intensity=0.22;hemi.intensity=0.3;sun.color.setHex(0x9fb4ff)}
  sun.color.setHex(0xffe2a8).lerp(C3(0xff9a5a),Math.max(0,1-Math.abs(el)*3)*0.6).lerp(C3(0x9fb0e0),nightK*0.5);
  document.body.style.setProperty('--night',nightK.toFixed(3));
  Object.values(maps).forEach(o=>{const isA=o===active&&!!S.role;const g=isA?S.g:(ctx.stateOf(o.sc.id)||o.sc.start);paint(o,g,isA?0.05:0.15,now,dt,isA);
   if(o.plife>0){o.plife-=dt;const a=o.parts.geometry.attributes.position.array;const rain=o.pkind==='rain'||o.pkind==='storm';for(let i=0;i<a.length/3;i++){a[i*3]+=o.pv[i*3]*dt;a[i*3+1]+=o.pv[i*3+1]*dt;a[i*3+2]+=o.pv[i*3+2]*dt;if(!rain)o.pv[i*3+1]-=dt*0.9;if(a[i*3+1]<o.pbase)a[i*3+1]=o.pbase+0.05}
    o.parts.geometry.attributes.position.needsUpdate=true;o.pmat.opacity=Math.min(1,o.plife)}else o.pmat.opacity=0});
  if(frame%2===0)recolor();
  // river level from valley state
  {const gv=(ctx.stateOf('b')||maps.b.sc.start).v;const v=((maps.b===active&&S.role)?S.g.v:gv);const k=(v-10)/90;riverM.color.lerp(C3(0x8a7a5a).lerp(C3(0x3d8fc4),k),0.04);riverM.opacity=0.55+k*0.4;
   const a=river.geometry.attributes.position.array;for(let i=0;i<a.length;i+=3){a[i+1]=riverBase[i+1]-0.35+k*0.38+(reduce?0:Math.sin(now/600+i)*0.02)}river.geometry.attributes.position.needsUpdate=true}
  if(!reduce&&frame%2===0){const a=seaG.attributes.position.array;const tt=now/1000;for(let i=0;i<a.length;i+=3){const x=seaBase[i],z=seaBase[i+2];a[i+1]=Math.sin(x*0.18+tt*1.1)*0.18+Math.cos(z*0.22+tt*0.8)*0.15}seaG.attributes.position.needsUpdate=true}
  clouds.forEach(c=>{c.visible=dist>90;c.position.x+=dt*c.userData.sp*(reduce?0:1);if(c.position.x>120)c.position.x=-120});
  boats.forEach(b=>{const u=b.userData;u.a+=dt*u.sp*(reduce?0:1);b.position.set(Math.cos(u.a)*u.rx,-0.1+Math.sin(now/500+u.a*10)*0.06,Math.sin(u.a)*u.rz+4);b.rotation.y=-u.a+Math.PI/2;b.rotation.z=Math.sin(now/700+u.a)*0.06});
  gulls.forEach((b,i)=>{const u=b.userData;u.a+=dt*u.s;b.position.set(Math.cos(u.a)*u.r,u.h,Math.sin(u.a)*u.r*0.8+10);b.rotation.y=-u.a;const f=Math.sin(now/180+i)*0.5;u.w1.rotation.z=f;u.w2.rotation.z=-f});
  links.forEach(l=>{l.dots.forEach(d=>{d.t=(d.t+dt*0.18)%1;d.s.position.copy(l.cv.getPoint(d.t))});const age=(now-l.born)/1000;if(age<2)l.tube.scale.setScalar(1+Math.sin(age*8)*0.08*(2-age))});
  tgt.lerp(want.p,0.045);dist+=(Math.min(200,want.d*zoomMul)-dist)*0.045;if(!reduce)ang+=dt*(active?0.045:0.03);
  let sx=0,sz=0;if(shake>0){shake-=dt*1.5;sx=(Math.random()-0.5)*shake*0.6;sz=(Math.random()-0.5)*shake*0.6}
  const top=dist>120?0.85:0.6,hor=dist>120?0.5:0.72;cam.position.set(tgt.x+Math.cos(ang)*dist*hor+sx,tgt.y+dist*top,tgt.z+Math.sin(ang)*dist*hor+sz);cam.lookAt(tgt);
  const half=Math.max(18,Math.min(105,dist*0.62));Object.assign(sun.shadow.camera,{left:-half,right:half,top:half,bottom:-half,near:1,far:half*4});sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(tgt.x+Math.cos(sunA)*half*1.4,Math.max(8,el*half*1.8+10),tgt.z+half*0.6);sun.target.position.copy(tgt);
  scene.fog.near=Math.max(80,dist*1.7);scene.fog.far=scene.fog.near+420;scene.fog.color.setHex(0xe9dcc0).lerp(C3(0x4a5578),nightK*0.5);
  if(active&&S.role){const v=S.g.v/100;scene.fog.color.lerp(C3(0xd8b98a),(1-v)*0.25)}
  if(flash>0){flash-=dt*0.9;sun.color.lerp(C3(flashC),flash*0.6)}
  if(call.t>0&&call.pos&&active&&S.flow[S.step]!=='real'){call.t-=dt;const p=call.pos.clone().project(cam);call.el.style.left=((p.x+1)/2*innerWidth)+'px';call.el.style.top=((1-p.y)/2*innerHeight)+'px';call.el.style.opacity=Math.min(1,call.t);call.el.hidden=false}else call.el.hidden=true;
  const home=S.flow[S.step]==='home'||over;labels.forEach(({d,s})=>{if(!home){d.hidden=true;return}d.hidden=false;const st=ctx.stateOf(s.id);d.textContent=L(s.title)+' · '+L(s.gov.label);const p=maps[s.id].center.clone().setY(maps[s.id].center.y+6).project(cam);d.style.left=((p.x+1)/2*innerWidth)+'px';d.style.top=((1-p.y)/2*innerHeight)+'px';d.style.opacity=1});
  R.render(scene,cam);requestAnimationFrame(loop)}
 requestAnimationFrame(loop);
 {let st='lowpoly';try{st=new URLSearchParams(location.search).get('style')||localStorage.getItem('ctg-style')||'lowpoly'}catch(e){}if(st!=='lowpoly')setTimeout(()=>api.setStyle(st),0)}
 return api};
