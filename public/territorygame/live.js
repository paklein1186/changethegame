// ===== Audience en direct : le public rejoint par QR code et vote, l'animateur modère =====
// Protocole entièrement fondé sur la « présence » : l'animateur publie l'état de la question,
// chaque participant publie son vote. Trois transports : salle Claude (artefact), Supabase Realtime (site), BroadcastChannel (local).
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fr=()=>(document.documentElement.lang||'fr').startsWith('fr');
const rid=()=>Math.random().toString(36).slice(2,10);
const me=(()=>{try{let v=sessionStorage.getItem('ctg-live-me');if(!v){v=rid();sessionStorage.setItem('ctg-live-me',v)}return v}catch(e){return rid()}})();
const CODE_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode=()=>Array.from({length:5},()=>CODE_CHARS[Math.floor(Math.random()*CODE_CHARS.length)]).join('');

// ---------- transports ----------
async function openTransport(code,onPeers){
 // 1. Salle Claude (artefact)
 try{const use=window.claude&&window.claude.use;if(use){const room=await Promise.race([use('room'),new Promise(r=>setTimeout(()=>r(null),4000))]);
  if(room){const r=await room.join('ctg-'+code.toLowerCase());r.onPeers(ch=>onPeers((ch.peers||[]).map(p=>({id:p.peer,state:p.presence||{},self:!!p.sameTab}))),e=>console.warn('room',e&&e.code));
   return {kind:'room',set:st=>r.presence(st),close:()=>{try{r.leave()}catch(e){}}}}}}catch(e){}
 // 2. Supabase Realtime (site)
 const cfg=window.LIVE_SUPABASE;
 if(cfg&&window.supabase&&window.supabase.createClient){try{const sb=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false}});
  const ch=sb.channel('territorygame:'+code,{config:{presence:{key:me}}});let cur={};
  ch.on('presence',{event:'sync'},()=>{const st=ch.presenceState();onPeers(Object.entries(st).map(([id,arr])=>({id,state:(arr[arr.length-1]||{}).s||{},self:id===me})))});
  await new Promise((res,rej)=>{ch.subscribe(s=>{if(s==='SUBSCRIBED')res();else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')rej(new Error(s))});setTimeout(()=>rej(new Error('timeout')),8000)});
  return {kind:'supabase',set:st=>{cur=st;ch.track({s:st})},close:()=>{try{sb.removeChannel(ch)}catch(e){}}}}catch(e){console.warn('live supabase',e)}}
 // 3. BroadcastChannel (même appareil, démonstration et tests)
 if('BroadcastChannel' in window){const bc=new BroadcastChannel('ctg-live-'+code);const peers={};let mine={};
  const emit=()=>onPeers(Object.entries(peers).map(([id,v])=>({id,state:v.s,self:id===me})));
  bc.onmessage=e=>{const m=e.data||{};if(m.t==='p'){peers[m.id]={s:m.s,at:Date.now()};emit()}if(m.t==='hello')bc.postMessage({t:'p',id:me,s:mine});if(m.t==='bye'){delete peers[m.id];emit()}};
  setInterval(()=>{const now=Date.now();let ch=false;Object.keys(peers).forEach(k=>{if(k!==me&&now-peers[k].at>12000){delete peers[k];ch=true}});bc.postMessage({t:'p',id:me,s:mine});if(ch)emit()},4000);
  bc.postMessage({t:'hello'});addEventListener('pagehide',()=>bc.postMessage({t:'bye',id:me}));
  return {kind:'local',set:st=>{mine=st;peers[me]={s:st,at:Date.now()};bc.postMessage({t:'p',id:me,s:st});emit()},close:()=>bc.close()}}
 return null}

// ---------- animateur ----------
const H={on:false,code:null,tr:null,peers:[],q:null,open:true,obs:null,deb:null};
function joinUrl(code){const base=(window.SHARE_URL||location.href.split('?')[0]).split('#')[0];return base+(base.includes('?')?'&':'?')+'join='+code}
function qrSvg(text,cell){try{const q=qrcode(0,'M');q.addData(text);q.make();return q.createSvgTag({cellSize:cell||4,margin:2,scalable:true})}catch(e){return ''}}
function readQuestion(){const p=$('#panel');if(!p)return null;const cards=[...p.querySelectorAll('.card[data-i]:not([disabled]),.card[data-g]:not([disabled])')].filter(c=>c.offsetParent!==null);
 const title=(p.querySelector('h2,h1')||{}).textContent||'';const kick=(p.querySelector('.kick')||{}).textContent||'';
 return {qid:rid(),kick:kick.trim().slice(0,80),title:title.trim().slice(0,160),opts:cards.map((c,i)=>({k:c.dataset.i??c.dataset.g,l:String.fromCharCode(65+i),t:optText(c)}))}}
function optText(c){const b=c.querySelector('b');let t;if(b){const nx=b.nextSibling;t=b.textContent+(nx&&nx.nodeType===3?nx.textContent:'')}else{const n=[...c.childNodes].find(x=>x.nodeType===3&&x.textContent.trim());t=n?n.textContent:c.textContent}return t.trim().replace(/\s+/g,' ').slice(0,140)}
function sig(q){return q?q.title+'|'+q.opts.map(o=>o.t).join('|'):''}
function pushQ(force){const q=readQuestion();if(!q)return;if(!force&&H.q&&sig(q)===sig(H.q))return;H.q=q;H.open=q.opts.length>0;publish();drawHost()}
function publish(){if(H.tr)H.tr.set({role:'host',q:H.q,open:H.open})}
function tally(){const c={};let n=0;H.peers.forEach(p=>{const s=p.state||{};if(s.role==='player'){n++;if(s.vote&&H.q&&s.vote.qid===H.q.qid)c[s.vote.k]=(c[s.vote.k]||0)+1}});return {c,n,v:Object.values(c).reduce((a,b)=>a+b,0)}}
function drawHost(){const box=$('#liveHost');if(!box||!H.on)return;const t=tally();
 box.querySelector('.lh-n').textContent=`${t.n} ${fr()?(t.n>1?'participants':'participant'):(t.n===1?'player':'players')} · ${t.v} ${fr()?(t.v>1?'votes':'vote'):(t.v===1?'vote':'votes')}`;
 const ctl=box.querySelector('.lh-ctl');const has=H.q&&H.q.opts.length;ctl.hidden=!has;
 if(has){box.querySelector('#lhOpen').textContent=H.open?(fr()?'Clore le vote':'Close the vote'):(fr()?'Rouvrir le vote':'Reopen the vote')}
 document.querySelectorAll('#panel .vcount').forEach(x=>x.remove());
 if(has)H.q.opts.forEach(o=>{const card=document.querySelector(`#panel .card[data-i="${o.k}"],#panel .card[data-g="${o.k}"]`);if(!card)return;const n=t.c[o.k]||0;const pct=t.v?Math.round(n/t.v*100):0;
  const b=document.createElement('span');b.className='vcount';b.innerHTML=`<i style="width:${pct}%"></i><b>${n}</b>`;b.title=`${n} vote(s)`;card.appendChild(b)})}
function majority(){const t=tally();if(!H.q||!t.v)return null;let best=null,bn=-1;H.q.opts.forEach(o=>{const n=t.c[o.k]||0;if(n>bn||(n===bn&&Math.random()<0.5)){bn=n;best=o}});return best}
async function startHost(){if(H.on)return;H.code=newCode();H.tr=await openTransport(H.code,ps=>{H.peers=ps;drawHost()});if(!H.tr){alert(fr()?'Le direct n\'est pas disponible dans ce navigateur.':'Live mode is not available in this browser.');return}
 H.on=true;const url=joinUrl(H.code);const box=document.createElement('div');box.id='liveHost';box.className='livehost';
 box.innerHTML=`<button class="lh-qr" type="button" title="${fr()?'Agrandir':'Enlarge'}">${qrSvg(url,3)}</button><div class="lh-body"><b>${fr()?'Rejoindre':'Join'} · <span class="lh-code">${H.code}</span></b><small class="lh-url">${esc(url.replace(/^https?:\/\//,''))}</small><small class="lh-n"></small>
 <div class="lh-ctl" hidden><button class="btn alt" id="lhOpen" type="button"></button><button class="btn" id="lhMaj" type="button">${fr()?'Appliquer la majorité':'Apply the majority'}</button></div><small class="lh-hint">${fr()?'Vous pouvez aussi cliquer vous-même une option : vous gardez la main.':'You can also click an option yourself: you stay in control.'}</small><small class="lh-via">${H.tr.kind==='local'?(fr()?'Mode local : participants sur ce même appareil uniquement.':'Local mode: participants on this device only.'):''}</small></div><button class="lh-x" type="button" aria-label="${fr()?'Arrêter le direct':'Stop live'}">×</button>`;
 document.body.appendChild(box);
 box.querySelector('.lh-qr').onclick=()=>{const big=document.createElement('div');big.className='qrbig';big.innerHTML=`<div>${qrSvg(url,10)}<p><b>${fr()?'Scannez pour voter':'Scan to vote'}</b><br>${fr()?'ou allez sur':'or go to'} ${esc(url.replace(/^https?:\/\//,''))}<br>${fr()?'code':'code'} <b>${H.code}</b></p></div>`;big.onclick=()=>big.remove();document.body.appendChild(big)};
 box.querySelector('.lh-x').onclick=stopHost;
 box.querySelector('#lhOpen').onclick=()=>{H.open=!H.open;publish();drawHost()};
 box.querySelector('#lhMaj').onclick=()=>{const m=majority();if(!m){toast2(fr()?'Aucun vote pour l\'instant.':'No votes yet.');return}H.open=false;publish();const card=document.querySelector(`#panel .card[data-i="${m.k}"],#panel .card[data-g="${m.k}"]`);toast2((fr()?'Majorité : ':'Majority: ')+m.l+' · '+m.t);if(card)setTimeout(()=>card.click(),600)};
 H.obs=new MutationObserver(()=>{clearTimeout(H.deb);H.deb=setTimeout(()=>{pushQ(false);drawHost()},350)});H.obs.observe($('#panel'),{childList:true,subtree:true});pushQ(true)}
function stopHost(){if(!H.on)return;H.on=false;try{H.obs.disconnect()}catch(e){}try{H.tr.set({role:'host',q:null,ended:true})}catch(e){}setTimeout(()=>{try{H.tr.close()}catch(e){}},800);const b=$('#liveHost');if(b)b.remove();document.querySelectorAll('#panel .vcount').forEach(x=>x.remove())}
function toast2(m){const t=$('#toast');if(!t)return;t.textContent=m;t.classList.add('on');setTimeout(()=>t.classList.remove('on'),2600)}

// ---------- participant ----------
const P={tr:null,host:null,vote:null};
async function startPlayer(code){code=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);if(code.length<5)return false;
 document.body.classList.add('player');const v=document.createElement('div');v.id='playerView';v.className='playerview';v.innerHTML=`<div class="pv-top">ChangeTheGame · ${fr()?'Partie en direct':'Live game'} · <b>${code}</b></div><div class="pv-body"><p>${fr()?'Connexion…':'Connecting…'}</p></div>`;document.body.appendChild(v);
 P.tr=await openTransport(code,ps=>{const h=ps.find(p=>p.state&&p.state.role==='host');P.host=h?h.state:null;drawPlayer()});
 if(!P.tr){v.querySelector('.pv-body').innerHTML=`<p>${fr()?'Impossible de rejoindre depuis ce navigateur.':'Cannot join from this browser.'}</p>`;return true}
 P.tr.set({role:'player'});drawPlayer();return true}
function drawPlayer(){const b=document.querySelector('#playerView .pv-body');if(!b)return;const h=P.host;const sg=JSON.stringify([h&&h.q&&h.q.qid,h&&h.q&&h.q.title,h&&h.open,h&&h.ended,!!h,P.vote,fr()]);if(sg===P.sig)return;P.sig=sg;
 if(!h||!h.q){b.innerHTML=`<h2>${h&&h.ended?(fr()?'La partie est terminée. Merci !':'The game is over. Thank you!'):(fr()?'Vous êtes dans la salle.':'You are in the room.')}</h2><p>${fr()?'Regardez l\'écran : la prochaine question arrive.':'Watch the screen: the next question is coming.'}</p>${h&&h.ended?`<a class="btn" href="https://changethegame.xyz">${fr()?'Découvrir ChangeTheGame':'Discover ChangeTheGame'}</a>`:''}`;return}
 const q=h.q;const voted=P.vote&&P.vote.qid===q.qid?P.vote.k:null;
 if(!q.opts.length){b.innerHTML=`<p class="pv-kick">${esc(q.kick)}</p><h2>${esc(q.title)}</h2><p>${fr()?'Regardez l\'écran : on découvre ensemble ce qui se passe.':'Watch the screen: we discover together what happens.'}</p>`;return}
 b.innerHTML=`<p class="pv-kick">${esc(q.kick)}</p><h2>${esc(q.title)}</h2>${h.open?'':`<p class="pv-closed">${fr()?'Vote clos.':'Vote closed.'}</p>`}<div class="pv-opts">${q.opts.map(o=>`<button type="button" class="pv-opt${voted===o.k?' on':''}" data-k="${esc(o.k)}" ${h.open?'':'disabled'}><i>${o.l}</i><span>${esc(o.t)}</span></button>`).join('')}</div>${voted!=null?`<p class="pv-ok">✓ ${fr()?'Vote envoyé. Vous pouvez changer d\'avis tant que le vote est ouvert.':'Vote sent. You can change your mind while the vote is open.'}</p>`:''}`;
 b.querySelectorAll('.pv-opt').forEach(x=>x.onclick=()=>{P.vote={qid:q.qid,k:x.dataset.k};P.tr.set({role:'player',vote:P.vote});if(navigator.vibrate)navigator.vibrate(30);drawPlayer()})}

window.LIVE={startHost,stopHost,startPlayer,isHost:()=>H.on};
// rejoindre via l'adresse (?join=CODE)
try{const c=new URLSearchParams(location.search).get('join');if(c)addEventListener('DOMContentLoaded',()=>startPlayer(c))}catch(e){}
})();
