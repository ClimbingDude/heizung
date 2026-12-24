// Spricht direkt mit dem LHZ-Server. Gespeichert wird nur der Anmeldeschlüssel auf diesem Gerät, nie das Passwort.
const LHZ=(()=>{
  const API='https://api-lhz.helki.com',ORT='heizung-anmeldung',STUFEN=['ice_temp','eco_temp','comf_temp'],TAGE=['0','1','2','3','4','5','6'];
  // Öffentliche App-Kennung von LHZ, kein persönlicher Zugang
  const APP={'x-serialid':'2','x-referer':'https://smartcontrol.lucht-lhz.de/'},BASIC='Basic NTRiY2NiZmI0MWE5YTUxMTNmMDQ4OGQwOnZkaXZkaQ==';
  class Abgemeldet extends Error{}
  const warte=ms=>new Promise(r=>setTimeout(r,ms)),lies=()=>{try{return JSON.parse(localStorage.getItem(ORT))}catch{return null}};
  let nodes=null;
  async function holen(form){
    const r=await fetch(API+'/client/token',{method:'POST',headers:{...APP,authorization:BASIC,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form),signal:AbortSignal.timeout(20000)});
    if([400,401,403].includes(r.status))throw new Abgemeldet();
    if(!r.ok)throw new Error('LHZ '+r.status);
    const t=await r.json();if(!t.access_token||!t.refresh_token)throw new Error('LHZ Antwort');
    localStorage.setItem(ORT,JSON.stringify({a:t.access_token,r:t.refresh_token,bis:Date.now()+t.expires_in*1000}));return t.access_token}
  const sperre=f=>navigator.locks?navigator.locks.request(ORT,f):f();
  let laeuft=null;
  // Immer nur eine Erneuerung gleichzeitig, sonst macht LHZ den Schlüssel ungültig
  const schluessel=alt=>laeuft??=sperre(async()=>{const s=lies();if(!s)throw new Abgemeldet();
    if(s.a!==alt&&s.bis>Date.now()+60000)return s.a;return holen({grant_type:'refresh_token',refresh_token:s.r})}).finally(()=>laeuft=null);
  function abmelden(){liveAus();localStorage.removeItem(ORT);nodes=null}
  async function ruf(pfad,daten){
    try{let t=await schluessel();
      for(let i=0;;i++){
        const r=await fetch(API+'/api/v2/'+pfad,{method:daten?'POST':'GET',headers:{...APP,authorization:'Bearer '+t,'Content-Type':'application/json'},body:daten&&JSON.stringify(daten),cache:'no-store',signal:AbortSignal.timeout(20000)});
        if(r.status===401&&!i){t=await schluessel(t);continue}
        if(r.status===401)throw new Abgemeldet();
        if(!r.ok)throw new Error('LHZ '+r.status);
        const x=await r.text();try{return x?JSON.parse(x):{}}catch{return{}}}
    }catch(e){if(e instanceof Abgemeldet){abmelden();dispatchEvent(new Event('lhz-abgemeldet'))}throw e}}
  async function liste(){if(nodes)return nodes;const n={},d=await ruf('devs');
    for(const b of[...(d.devs??[]),...(d.invited_to??[])])for(const x of(await ruf(`devs/${b.dev_id}/mgr/nodes`)).nodes??[])if(x.type==='htr')n[b.dev_id+'-'+x.addr]={name:x.name||'Ohne Name',pfad:`devs/${b.dev_id}/htr/${x.addr}/`};
    return nodes=n}
  const form=(id,n,s)=>({id,name:n.name,ok:(s.sync_status??'ok')==='ok',modus:s.mode,soll:+s.stemp,ist:+s.mtemp,heizt:!!s.active,live:!!n.live});
  // Was in dieser Live-Verbindung gemeldet wurde, hat Vorrang vor einer Nachfrage
  async function status(n){if(n.live)return n.roh;const s=await ruf(n.pfad+'status');return n.live?n.roh:n.roh=s}
  async function eine(id,n){try{return form(id,n,await status(n))}
    catch(e){if(e instanceof Abgemeldet)throw e;return{id,name:n.name,ok:false}}}
  const stand=async()=>Promise.all(Object.entries(await liste()).map(([id,n])=>eine(id,n)));
  const stellen=(n,{modus,soll})=>ruf(n.pfad+'status',{...(modus&&{mode:modus}),...(soll!=null&&{stemp:soll.toFixed(1),units:'C'})});
  const progOk=p=>p&&Object.keys(p).sort().join()===TAGE.join()&&TAGE.every(t=>Array.isArray(p[t])&&p[t].length===p[0].length&&[24,48].includes(p[t].length)&&p[t].every(v=>v===0||v===1||v===2));
  async function programm(n){const[p,s]=await Promise.all([ruf(n.pfad+'prog'),status(n)]),prog=n.progLive??p.prog??p;if(!progOk(prog))throw new Error('Programmformat');return{name:n.name,prog:structuredClone(prog),temps:STUFEN.map(k=>+s[k])}}
  const gleich=(a,b)=>TAGE.every(t=>a[t].join()===b[t].join());
  async function speichern(id,n,{prog,temps}){
    const alt=await programm(n);if(!progOk(prog)||prog[0].length!==alt.prog[0].length)throw new Error('Programmformat');
    if(temps.some((t,i)=>t!==alt.temps[i]&&!(t>=5&&t<=30))||temps[0]>temps[1]||temps[1]>temps[2])throw new Error('Temperatur');
    localStorage.setItem('heizung-sicherung-'+id,JSON.stringify({zeit:new Date().toISOString(),...alt}));
    if(temps.join()!==alt.temps.join())await ruf(n.pfad+'status',{...Object.fromEntries(STUFEN.map((k,i)=>[k,temps[i].toFixed(1)])),units:'C'});
    if(!gleich(prog,alt.prog))await ruf(n.pfad+'prog',{prog});
    for(let i=0;i<10;i++){const x=await programm(n);if(gleich(x.prog,prog)&&x.temps.join()===temps.join())return{ok:true};await warte(1500)}return{ok:false}}
  // Außer Haus: Die Rückkehr steht als vorübergehendes Wochenprogramm in der Heizung, damit sie ohne Handy vorheizt.
  // Das normale Programm liegt so lange auf diesem Gerät. Gerechnet wird in deutscher Uhrzeit, auch wenn das Handy woanders ist.
  const WEG='heizung-weg',STD=3600000,TAG=24*STD,VOR=2*STD,NACH=2*STD;
  const wand=()=>Date.parse(new Date().toLocaleString('sv-SE',{timeZone:'Europe/Berlin'}).replace(' ','T')+'Z'),zeit=s=>Date.parse(s+':00Z');
  const wegStand=()=>{try{return JSON.parse(localStorage.getItem(WEG))}catch{return null}},wegMerken=w=>localStorage.setItem(WEG,JSON.stringify(w));
  const planbar=z=>z+NACH<=wand()+7*TAG-STD;
  function reise(orig,jetzt,zurueck){const n=orig[0].length,l=TAG/n,start=Math.floor(jetzt/l)*l,p=structuredClone(orig);
    for(let k=0;k<7*n;k++){const t=start+k*l,d=new Date(t).getUTCDay(),i=(t%TAG)/l;p[d][i]=t+l<=zurueck-VOR?1:t<zurueck+NACH?2:orig[d][i]}return p}
  async function setzen(id,n,prog){const{temps}=await programm(n);if(!(await speichern(id,n,{prog,temps})).ok)throw new Error('Nicht bestätigt')}
  async function jede(ids,l,tu){const r=await Promise.allSettled(ids.map(id=>tu(id,l[id])));return ids.filter((_,i)=>r[i].status==='rejected')}
  async function weggehen(zurueck){const l=await liste();let w=wegStand();
    if(!w){w={h:{}};await Promise.all(Object.entries(l).map(async([id,n])=>{const[s,p]=await Promise.all([status(n),programm(n)]);
      if(s.mode!=='off')w.h[id]={modus:s.mode==='manual'?'manual':'auto',soll:+s.stemp,prog:p.prog}}))}
    const ids=Object.keys(w.h).filter(id=>l[id]);if(!ids.length)return{ok:false,leer:true};
    const z=zurueck&&zeit(zurueck),plan=!!z&&planbar(z);w.zurueck=zurueck||null;w.geplant=false;wegMerken(w);
    const f=await jede(ids,l,async(id,n)=>{if(plan){await setzen(id,n,reise(w.h[id].prog,wand(),z));await stellen(n,{modus:'auto'})}
      else await stellen(n,{modus:'manual',soll:(await programm(n)).temps[1]})});
    w.geplant=plan&&!f.length;wegMerken(w);return{ok:!f.length,fehler:f.map(id=>l[id].name)}}
  async function wiederDa(){const w=wegStand();if(!w)return{ok:true};const l=await liste(),ids=Object.keys(w.h).filter(id=>l[id]);
    const f=await jede(ids,l,async(id,n)=>{const h=w.h[id];await setzen(id,n,h.prog);await stellen(n,h.modus==='manual'?{modus:'manual',soll:h.soll}:{modus:'auto'})});
    if(f.length){for(const id of ids)if(!f.includes(id))delete w.h[id];wegMerken(w)}else localStorage.removeItem(WEG);
    return{ok:!f.length,fehler:f.map(id=>l[id].name)}}
  // Beim Öffnen: nach der Rückkehr aufräumen, bei langen Reisen das Vorheizen nachtragen
  function faellig(){const w=wegStand();if(!w?.zurueck)return null;const z=zeit(w.zurueck);return wand()>=z+NACH?'da':!w.geplant&&wand()<z-VOR&&planbar(z)?'planen':null}
  // Live-Verbindung wie in der LHZ-App. Ohne sie liefert der Server nur alte Werte.
  let ws=null,lauf=0,pause=1000;
  function liveAus(){lauf++;for(const n of Object.values(nodes??{})){n.live=false;n.progLive=null}ws?.close();ws=null}
  async function live(neu,alles){if(ws)return;const ich=++lauf;let w;
    const nochmal=()=>{if(ich!==lauf)return;ws=null;const p=pause;pause=Math.min(30000,pause*2);setTimeout(()=>{if(ich===lauf)live(neu,alles)},p)};
    try{const l=await liste(),t=await schluessel();if(ich!==lauf)return;
      for(const n of Object.values(l)){n.live=false;n.progLive=null}
      const uid=JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).userId;
      w=ws=new WebSocket(`${API.replace('https','wss')}/api/v2/ws_user?token=${encodeURIComponent(t)}&user_id=${encodeURIComponent(uid)}`);
      const abbild=()=>w.readyState===1&&w.send('{"event":"all_data"}');
      w.onopen=abbild;w.onclose=nochmal;
      w.onmessage=e=>{if(ich!==lauf)return;let j;try{j=JSON.parse(e.data)}catch{return}
        if(j.event==='all_data'){pause=1000;setTimeout(()=>{if(ich===lauf)alles()},1500)}
        else if(j.event==='should_sync')setTimeout(abbild,1000);
        else if(j.event==='update'){const m=/^\/htr\/(\d+)\/(status|prog)$/.exec(j.data?.path),id=m&&j.devid+'-'+m[1],n=l[id];
          if(n&&m[2]==='prog'){if(progOk(j.data.body?.prog))n.progLive=j.data.body.prog}
          else if(n&&j.data.body){n.roh={...n.roh,...j.data.body};if(n.roh.mode!=null&&n.roh.stemp!=null&&n.roh.mtemp!=null){n.live=true;neu(form(id,n,n.roh))}}}}}
    catch(e){if(!(e instanceof Abgemeldet))nochmal()}}
  async function route(u,o){const[,,was,id]=u.split('/'),d=o?.body?JSON.parse(o.body):null,l=await liste(),n=l[id];
    if(was==='stand')return stand();
    if(was==='alle'){if(!['auto','off'].includes(d?.modus))throw new Error('Modus');const e=Object.values(l),r=await Promise.allSettled(e.map(x=>stellen(x,{modus:d.modus}))),f=e.filter((_,i)=>r[i].status==='rejected').map(x=>x.name);return{ok:!f.length,fehler:f}}
    if(was==='weg')return weggehen(d?.zurueck);
    if(was==='da')return wiederDa();
    if(!n)throw new Error('Heizung fehlt');
    if(was==='heizung'){await stellen(n,d);return{ok:true}}
    if(was==='programm')return d?speichern(id,n,d):programm(n);
    throw new Error(was)}
  return{wand,zeit,reise,planbar,wegStand,faellig,VOR,Abgemeldet,abmelden,live,liveAus,angemeldet:()=>!!lies(),anmelden:(u,p)=>{nodes=null;return holen({grant_type:'password',username:u,password:p})},route}
})();
const lokal=async(u,o)=>{const x=await LHZ.route(u,o);return{ok:true,json:async()=>x}};
