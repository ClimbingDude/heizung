const g=document.getElementById('g'),msg=document.getElementById('msg'),alle=document.getElementById('alle');
let H=[],timer={},offen=0;
const f=x=>x.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1});
const post=async(u,d={})=>{const r=await lokal(u,{method:'POST',headers:{'Content-Type':'application/json','X-Heizung':'1'},body:JSON.stringify(d)});if(!r.ok)throw 0;return r.json()};
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
function zeig(){
  const fk=document.activeElement?.dataset?.f;
  g.replaceChildren(...H.map(h=>{
    const k=el('section','k zi'),o=el('div','o');o.append(el('h2','',h.name));k.append(raum(h.name),o);
    if(h.modus==null||!h.ok){k.append(el('p','i','Keine Verbindung zur Heizung'));return k}
    if(h.heizt)o.append(el('span','h','heizt'));
    const aus=h.modus==='off',s=el('div','s'),mi=el('button','','−'),pl=el('button','','+'),c=el('div');
    mi.ariaLabel=h.name+' kälter';pl.ariaLabel=h.name+' wärmer';mi.dataset.f=h.id+'-';pl.dataset.f=h.id+'+';
    mi.disabled=aus||h.soll<=5;pl.disabled=aus||h.soll>=30;
    mi.onclick=()=>temp(h,-.5);pl.onclick=()=>temp(h,.5);
    c.append(el('div','z',aus?'Aus':f(h.soll)+'°'),el('div','i','Jetzt '+f(h.ist)+'°'));s.append(mi,c,pl);
    const m=el('div','m');
    for(const[w,t]of[['auto','Auto'],['manual','Manuell'],['off','Aus']]){
      const b=el('button','',t);b.dataset.f=h.id+w;b.ariaPressed=String(h.modus===w||(w==='auto'&&h.modus==='modified_auto'));b.onclick=()=>modus(h,w);m.append(b)}
    const pb=el('button','p','Wochenprogramm');pb.dataset.f=h.id+'p';pb.disabled=!!LHZ.wegStand()?.h[h.id];pb.onclick=()=>oeffne(h);
    k.append(s,el('div','n',h.wartet?'Wird übernommen …':gut[h.id]>Date.now()?'✓ Heizung hat bestätigt':h.modus==='modified_auto'?'Gilt bis zum nächsten Programmpunkt':''),m,pb);return k}));
  if(fk)document.querySelector(`[data-f="${CSS.escape(fk)}"]`)?.focus();
}
// LHZ meldet nach einer Änderung noch einige Sekunden den alten Stand.
// Bis der neue bestätigt ist, zeigen wir den Wunsch und fragen öfter nach.
const WARTEN=60000;let wunsch={},nachfrage=null;const gut={};
const passt=(w,h)=>(w.modus==null||h.modus===w.modus)&&(w.soll==null||h.soll===w.soll);
function merke(h,d){const w={...d,zeige:h.modus,bis:Date.now()+WARTEN};wunsch[h.id]=w;return()=>{if(wunsch[h.id]===w)delete wunsch[h.id]}}
function abgleich(d){const nein=[];for(const h of d){const w=wunsch[h.id];if(!w)continue;
    if(h.ok&&passt(w,h)){delete wunsch[h.id];if(h.live){gut[h.id]=Date.now()+4000;setTimeout(zeig,4100)}continue}
    if(Date.now()>w.bis){delete wunsch[h.id];nein.push(h.name);continue}
    if(h.ok){h.modus=w.zeige;if(w.soll!=null)h.soll=w.soll;h.wartet=true}}
  if(nein.length)msg.textContent='Nicht bestätigt: '+nein.join(', ')+'. Bitte am Heizkörper nachschauen.'}
function plane(){clearTimeout(nachfrage);if(Object.keys(wunsch).length)nachfrage=setTimeout(lade,3000)}
async function sende(u,d,weg=()=>{}){offen++;try{const r=await post(u,d);msg.textContent=r.ok?'':'Nicht geklappt bei: '+r.fehler.join(', ');if(!r.ok)weg(r.fehler)}
  catch{weg();msg.textContent='Hat nicht geklappt. Bitte nochmal versuchen.'}finally{offen--;clearTimeout(nachfrage);nachfrage=setTimeout(lade,1500)}}
function temp(h,d){h.soll=Math.min(30,Math.max(5,h.soll+d));if(h.modus==='auto')h.modus='modified_auto';zeig();clearTimeout(timer[h.id]);
  timer[h.id]=setTimeout(()=>{delete timer[h.id];h.wartet=true;const weg=merke(h,{soll:h.soll});zeig();sende('/api/heizung/'+h.id,{soll:h.soll},weg)},800)}
function modus(h,w){clearTimeout(timer[h.id]);delete timer[h.id];h.modus=w;h.wartet=true;const d=w==='manual'?{modus:w,soll:h.soll}:{modus:w},weg=merke(h,d);zeig();sende('/api/heizung/'+h.id,d,weg)}
async function alleAuf(modus){for(const i in timer)clearTimeout(timer[i]);timer={};alle.disabled=$('aus').disabled=true;const l=H.filter(h=>h.modus!=null).map(h=>{h.modus=modus;h.wartet=true;return[h.name,merke(h,{modus})]});zeig();await sende('/api/alle',{modus},f=>l.forEach(([n,weg])=>{if(!f||f.includes(n))weg()}));alle.disabled=$('aus').disabled=false}
alle.onclick=()=>alleAuf('auto');
document.getElementById('aus').onclick=()=>{if(confirm('Wirklich alle Heizungen ausschalten? Sie heizen dann nicht mehr, auch nicht nach Programm.'))alleAuf('off')};
async function lade(){if(offen||Object.keys(timer).length)return;
  try{const r=await lokal('/api/stand');if(!r.ok)throw 0;const d=await r.json();if(offen||Object.keys(timer).length)return;abgleich(d);H=d;zeig();plane();if(msg.dataset.v){msg.textContent='';delete msg.dataset.v}}
  catch{msg.textContent='Keine Verbindung zu LHZ.';msg.dataset.v=1;plane()}}
const $=i=>document.getElementById(i),D=$('d'),ST=['Frost','Nacht','Komfort'],TG=[['1','Mo'],['2','Di'],['3','Mi'],['4','Do'],['5','Fr'],['6','Sa'],['0','So']];
let P=null,stufe=2,malt=null,busy=false;
const uhr=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
async function oeffne(h){msg.textContent='';try{const r=await lokal('/api/programm/'+h.id);if(!r.ok)throw 0;P={...await r.json(),id:h.id};P.alt=JSON.stringify([P.prog,P.temps])}
  catch{msg.textContent='Das Programm konnte nicht geladen werden.';return}
  stufe=2;$('dn').textContent='Wochenprogramm '+P.name;$('dm').textContent='';$('jetzt').textContent='Stufe antippen, dann über die Stunden wischen.';stufen();woche();D.showModal()}
function stufen(){const a=document.activeElement?.dataset?.f;$('st').replaceChildren(...ST.map((n,i)=>{
  const t=el('div','t c'+i+(i===stufe?' an':'')),b=el('button','',n),z=el('div'),mi=el('button','','−'),pl=el('button','','+');
  b.dataset.f='s'+i;mi.dataset.f='s'+i+'-';pl.dataset.f='s'+i+'+';b.ariaPressed=String(i===stufe);b.onclick=()=>{stufe=i;stufen()};mi.ariaLabel=n+' kälter';pl.ariaLabel=n+' wärmer';
  const s=d=>{P.temps[i]+=d;stufen()};mi.onclick=()=>s(-.5);pl.onclick=()=>s(.5);
  mi.disabled=P.temps[i]-.5<(i?P.temps[i-1]:5);pl.disabled=P.temps[i]+.5>(i<2?P.temps[i+1]:30);
  z.append(mi,el('span','',f(P.temps[i])+'°'),pl);t.append(b,z);return t}));if(a)D.querySelector(`[data-f="${a}"]`)?.focus()}
function woche(){$('w').replaceChildren(...TG.map(([k,n])=>{const z=el('div','tag'),b=el('div','b');b.dataset.t=k;P.prog[k].forEach((v,i)=>b.append(el('i','c'+v)));z.append(el('b','',n),b);return z}))}
function male(e){if(!malt)return;const b=malt.b,q=b.getBoundingClientRect(),a=P.prog[b.dataset.t],i=Math.min(a.length-1,Math.max(0,Math.floor((e.clientX-q.left)/q.width*a.length)));
  const[v,z]=[Math.min(i,malt.i??i),Math.max(i,malt.i??i)];for(let j=v;j<=z;j++){a[j]=stufe;b.children[j].className='c'+stufe}malt.i=i;
  malt.s??=i;const l=1440/a.length,x=Math.min(malt.s,i),y=Math.max(malt.s,i);$('jetzt').textContent=`${TG.find(t=>t[0]===b.dataset.t)[1]} ${uhr(x*l)} bis ${uhr((y+1)*l)}: ${ST[stufe]}`}
$('w').onpointerdown=e=>{const b=e.target.closest('.b');if(!b||busy)return;e.preventDefault();$('w').setPointerCapture(e.pointerId);malt={b};male(e)};
$('w').onpointermove=male;$('w').onpointerup=$('w').onpointercancel=()=>malt=null;
const kopiere=t=>{for(const k of t)P.prog[k]=[...P.prog['1']];woche()};
$('kw').onclick=()=>kopiere(['2','3','4','5']);$('ka').onclick=()=>kopiere(['2','3','4','5','6','0']);
const zu=()=>{if(busy)return;if(JSON.stringify([P.prog,P.temps])!==P.alt&&!confirm('Änderungen verwerfen?'))return;D.close()};
$('ab').onclick=zu;D.oncancel=e=>{e.preventDefault();zu()};
$('sp').onclick=async()=>{busy=true;for(const b of D.querySelectorAll('button'))b.disabled=true;$('dm').textContent='Speichere …';let ok=false;
  try{ok=(await post('/api/programm/'+P.id,{prog:P.prog,temps:P.temps})).ok;$('dm').textContent=ok?'':'Gesendet, aber die Heizung hat es noch nicht bestätigt. Bitte gleich nochmal öffnen und prüfen.'}
  catch{$('dm').textContent='Hat nicht geklappt. Bitte nochmal versuchen.'}
  busy=false;for(const b of D.querySelectorAll('button'))b.disabled=false;stufen();if(ok){D.close();msg.textContent='Programm gespeichert: '+P.name;setTimeout(()=>msg.textContent='',5000)}lade()};
// Außer Haus
const W=$('wd'),datum=t=>new Date(t).toLocaleString('de-DE',{timeZone:'UTC',weekday:'short',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})+' Uhr';
function zeigWeg(){const w=LHZ.wegStand();$('weg').hidden=!w;$('fort').hidden=$('alle').hidden=$('aus').hidden=!!w;if(!w)return;
  const z=w.zurueck&&LHZ.zeit(w.zurueck);
  $('wt').textContent=!z?'Alles auf Nacht, bis du „Wieder da“ drückst.':w.geplant?`Zurück ${datum(z)}. Geheizt wird ab ${datum(z-LHZ.VOR)}.`
    :LHZ.planbar(z)?`Zurück ${datum(z)}. Das Vorheizen ist noch nicht bei allen Heizungen eingestellt.`
    :`Zurück ${datum(z)}. Bitte öffne die App ab ${datum(z-6*864e5)} einmal, dann stellt sie das Vorheizen ein. Sonst bleibt es auf Nacht.`}
let wegLaeuft=false;
async function wegTun(u,d,gut){if(wegLaeuft)return;wegLaeuft=true;offen++;for(const i in timer)clearTimeout(timer[i]);timer={};wunsch={};
  const kn=['fort','da','wa'].map($);kn.forEach(b=>b.disabled=true);msg.textContent='Stelle die Heizungen um …';let t;
  try{const r=await post(u,d);t=r.ok?gut:r.leer?'Alle Heizungen sind aus, es gibt nichts umzustellen.':'Nicht geklappt bei: '+r.fehler.join(', ')+'. Bitte nochmal versuchen.';if(r.ok)setTimeout(()=>{if(msg.textContent===gut)msg.textContent=''},6000)}
  catch{t='Hat nicht geklappt. Bitte nochmal versuchen.'}
  offen--;wegLaeuft=false;kn.forEach(b=>b.disabled=false);msg.textContent=t;zeigWeg();zeig();setTimeout(lade,1500)}
const losWeg=z=>wegTun('/api/weg',{zurueck:z},'Außer Haus ist an.'),wiederDa=()=>wegTun('/api/da',{},'Willkommen zurück! Dein normales Programm läuft wieder.');
function wegPruefen(){zeigWeg();const x=LHZ.faellig();if(x==='da')wiederDa();else if(x==='planen')losWeg(LHZ.wegStand().zurueck)}
function frage(){const iso=t=>new Date(t).toISOString().slice(0,16),w=LHZ.wegStand();$('wm').textContent='';$('wz').min=iso(LHZ.wand());
  $('wz').value=w?.zurueck??iso(LHZ.wand()+864e5).slice(0,11)+'18:00';W.showModal()}
$('fort').onclick=$('wa').onclick=frage;$('da').onclick=wiederDa;$('wx').onclick=()=>W.close();
$('wo').onclick=()=>{W.close();losWeg(null)};
$('wl').onclick=()=>{const z=$('wz').value.slice(0,16);if(!z||LHZ.zeit(z)<LHZ.wand()+LHZ.VOR+36e5){$('wm').textContent='Bitte eine Zeit wählen, die mindestens 3 Stunden entfernt ist.';return}W.close();losWeg(z)};
function frisch(h){const i=H.findIndex(x=>x.id===h.id);if(i<0||offen||timer[h.id])return;abgleich([h]);H[i]=h;zeig();plane()}
const horch=()=>LHZ.live(frisch,lade);
function zeigeLogin(){wunsch={};clearTimeout(nachfrage);for(const i in timer)clearTimeout(timer[i]);timer={};if(D.open)D.close();if(W.open)W.close();H=[];g.replaceChildren();$('app').hidden=true;$('login').hidden=false}
function zeigeApp(){$('login').hidden=true;$('app').hidden=false;lade();horch();wegPruefen()}
$('lf').onsubmit=async e=>{e.preventDefault();const b=$('lf').querySelector('button');b.disabled=true;$('le').textContent='';
  try{await LHZ.anmelden($('lm').value.trim(),$('lp').value);$('lp').value='';zeigeApp()}
  catch(x){$('le').textContent=x instanceof LHZ.Abgemeldet?'E-Mail oder Passwort stimmt nicht.':'LHZ ist gerade nicht erreichbar.'}b.disabled=false};
$('raus').onclick=()=>{if(confirm('Auf diesem Gerät abmelden?')){LHZ.abmelden();zeigeLogin()}};
addEventListener('lhz-abgemeldet',zeigeLogin);
document.addEventListener('visibilitychange',()=>{if(document.hidden)LHZ.liveAus();else if(LHZ.angemeldet()){lade();horch();wegPruefen()}});
setInterval(()=>{if(!document.hidden&&LHZ.angemeldet())lade()},20000);
LHZ.angemeldet()?zeigeApp():zeigeLogin();
// Das iPhone hebt alte Seiten auf. Darum bei jedem Öffnen nachsehen, ob es eine neue Version gibt.
const VERSION=+document.querySelector('script[src^="app.js"]').src.split('v=')[1];let geprueft=0;$('ver').textContent='Version '+VERSION;
async function neueVersion(){if(document.hidden||Date.now()-geprueft<30000||offen||D.open||W.open||Object.keys(timer).length||Object.keys(wunsch).length||$('lp').value)return;geprueft=Date.now();
  try{const r=await fetch('./?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;const v=+((await r.text()).match(/app\.js\?v=(\d+)/)?.[1]??0);
    if(v<=VERSION||sessionStorage.getItem('heizung-v')===String(v)||offen||D.open||W.open||Object.keys(timer).length)return;
    sessionStorage.setItem('heizung-v',v);await fetch(location.href,{cache:'reload'});location.reload()}catch{}}
neueVersion();document.addEventListener('visibilitychange',neueVersion);setInterval(neueVersion,60000);
