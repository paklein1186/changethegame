// Téléphone : l'encart devient un tiroir qu'on glisse vers le bas pour voir la carte, vers le haut pour lire en grand.
// Trois positions : « peek » (seule la poignée dépasse), normale, « full ». Chaque nouvel écran rouvre l'encart.
(()=>{
const panel=document.getElementById('panel');if(!panel)return;
const mq=matchMedia('(max-width:640px)');const fr=()=>document.documentElement.lang!=='en';
let state='mid';
function label(){return state==='peek'?(fr()?'Glisser vers le haut pour reprendre':'Swipe up to continue'):(fr()?'Glisser vers le bas pour voir la carte':'Swipe down to see the map')}
function set(s){state=s;panel.classList.toggle('peek',s==='peek');panel.classList.toggle('full',s==='full');const g=panel.querySelector('.grip');if(g){g.setAttribute('aria-expanded',s!=='peek');g.querySelector('span').textContent=label()}if(s==='peek')panel.scrollTop=0}
function grip(){if(!mq.matches||panel.querySelector(':scope>.grip'))return false;const b=document.createElement('button');b.type='button';b.className='grip';b.setAttribute('aria-label',fr()?'Afficher ou réduire le panneau':'Show or hide the panel');b.innerHTML='<i></i><span></span>';panel.prepend(b);bind(b);return true}
// Nouvel écran : le contenu a été remplacé, la poignée a disparu
new MutationObserver(()=>{if(grip())set('mid')}).observe(panel,{childList:true});
mq.addEventListener('change',()=>{if(mq.matches)grip();else{set('mid');panel.querySelector('.grip')?.remove()}});
function drag(startY,base,onEnd){panel.style.transition='none';return{move(y){const dy=y-startY;const h=panel.offsetHeight;const off=Math.max(0,Math.min(h-58,base+dy));panel.style.transform=`translateY(${off}px)`},end(y){panel.style.transition='';panel.style.transform='';onEnd(y-startY)}}}
function decide(dy){if(Math.abs(dy)<6){set(state==='peek'?'mid':'peek');return}
 if(state==='peek'){if(dy<-30)set(dy<-260?'full':'mid');return}
 if(state==='full'){if(dy>40)set(dy>260?'peek':'mid');return}
 if(dy>40)set('peek');else if(dy<-40)set('full')}
function bind(b){let d=null;
 b.addEventListener('pointerdown',e=>{if(!mq.matches)return;b.setPointerCapture(e.pointerId);const base=state==='peek'?panel.offsetHeight-58:0;d=drag(e.clientY,base,decide)});
 b.addEventListener('pointermove',e=>{d&&d.move(e.clientY)});
 const up=e=>{if(!d)return;const x=d;d=null;x.end(e.clientY)};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);
 b.addEventListener('click',e=>e.preventDefault());
 b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();set(state==='peek'?'mid':'peek')}})}
// Glisser vers le bas depuis le haut du contenu replie aussi l'encart
let t=null;
panel.addEventListener('touchstart',e=>{if(!mq.matches||e.target.closest('.grip,input,textarea,select'))return;t={y:e.touches[0].clientY,x:e.touches[0].clientX,top:panel.scrollTop<=0}},{passive:true});
panel.addEventListener('touchend',e=>{if(!t)return;const c=e.changedTouches[0];const dy=c.clientY-t.y,dx=c.clientX-t.x;const ok=Math.abs(dy)>Math.abs(dx)*1.5;
 if(ok&&state==='peek'&&dy<-30)set('mid');else if(ok&&t.top&&dy>80&&state!=='peek')set(state==='full'?'mid':'peek');t=null},{passive:true});
// Replié, toucher l'encart le rouvre au lieu de déclencher un choix caché
panel.addEventListener('click',e=>{if(state==='peek'&&!e.target.closest('.grip')){e.preventDefault();e.stopPropagation();set('mid')}},true);
// Vue d'ensemble de la péninsule : on replie l'encart pour la montrer
document.getElementById('zoomBtn')?.addEventListener('click',()=>{if(!mq.matches)return;setTimeout(()=>{const over=/Territoire|Territory/.test(document.getElementById('zoomBtn').textContent);set(over?'peek':'mid')},60)});
// Barre d'outils : sur téléphone, les réglages secondaires passent derrière « ⋯ »
const tools=document.querySelector('.tools');
if(tools){['soundBtn','langBtn','arcadeBtn','audBtn','lbBtn'].forEach(id=>document.getElementById(id)?.classList.add('opt'));
 const m=document.createElement('button');m.type='button';m.id='moreBtn';m.textContent='⋯';m.setAttribute('aria-expanded','false');m.setAttribute('aria-label',fr()?'Plus de réglages':'More settings');
 m.onclick=()=>{const o=tools.classList.toggle('open');m.setAttribute('aria-expanded',o)};tools.appendChild(m);
 tools.addEventListener('click',e=>{const b=e.target.closest('.opt');if(b&&b.id!=='langBtn'&&matchMedia('(max-width:1180px)').matches)setTimeout(()=>{tools.classList.remove('open');m.setAttribute('aria-expanded','false')},250)})}
// Hauteur réelle de la barre du haut (jauges + outils), pour que l'encart ne passe jamais dessous
const hud=document.getElementById('hud');if(hud&&window.ResizeObserver){const upd=()=>document.documentElement.style.setProperty('--hudh',Math.ceil(hud.getBoundingClientRect().bottom)+'px');new ResizeObserver(upd).observe(hud);upd()}
grip();set('mid');
window.__ctgSheet={set,get:()=>state};
})();
