const status=document.getElementById('status'), inhoud=document.getElementById('inhoud');
const OPT='nz-offline-optin',DATA='nz-offline-digest',QUEUE='nz-offline-queue';
function element(tag,tekst,ouder){const e=document.createElement(tag);e.textContent=String(tekst??'');ouder.appendChild(e);return e;}
function acties(){return window.nzOffline.lees();}
function zet(i,wat){
 const gebruiker=localStorage.getItem(OPT);
 if(!gebruiker||!i.gebeurtenis)return;
 const q=acties();
 if(q.length>=100){status.textContent='Wachtrij vol. Maak eerst verbinding.';return;}
 q.push({id:crypto.randomUUID(),gebruiker,gebeurtenis:i.gebeurtenis,versie:i.versie,wat});localStorage.setItem(QUEUE,JSON.stringify(q));render();
}
function render(){
 inhoud.replaceChildren();
 try{
 const d=JSON.parse(localStorage.getItem(DATA)||'null');
 if(!d||d.gebruiker!==localStorage.getItem(OPT)){status.textContent='Geen offline kopie beschikbaar. Zet offline lezen online aan.';return;}
 const q=acties().filter(a=>a.gebruiker===d.gebruiker);
 status.textContent='Opgeslagen op '+new Date(d.bijgewerkt).toLocaleString('nl-NL')+'. Mogelijk verouderd. '+q.length+' acties wachten op synchronisatie.';
 for(const s of d.secties){
  element('h2',s.naam,inhoud);
  if(s.bijgewerkt)element('small','Gecontroleerd: '+new Date(s.bijgewerkt).toLocaleString('nl-NL'),inhoud);
  for(const i of s.items){
   const a=element('article','',inhoud);element('h3',i.titel,a);element('small',i.bron,a);element('p',i.tekst,a);
   if(i.gebeurtenis){
    let gelezen=i.gelezen,bewaard=i.bewaard;
    for(const x of q.filter(x=>x.gebeurtenis===i.gebeurtenis)){if(x.wat==='gelezen')gelezen=true;if(x.wat==='ongelezen')gelezen=false;if(x.wat==='bewaar')bewaard=true;if(x.wat==='verwijder')bewaard=false;}
    const b=element('button',gelezen?'✓ Gelezen':'Markeer gelezen',a);b.addEventListener('click',()=>zet(i,gelezen?'ongelezen':'gelezen'));
    const c=element('button',bewaard?'★ Bewaard':'Bewaar',a);c.addEventListener('click',()=>zet(i,bewaard?'verwijder':'bewaar'));
   }
  }
 }
 }catch{status.textContent='Geen leesbare offline kopie.';}
}
document.getElementById('wis').addEventListener('click',()=>{localStorage.removeItem(OPT);localStorage.removeItem(DATA);localStorage.removeItem(QUEUE);render();});
async function online(){
 try{
  const g=localStorage.getItem(OPT);if(!g)return;
  await window.nzOffline.sync(g);
  if(localStorage.getItem(OPT)!==g){render();return;}
  const r=await fetch('/api/offline/digest',{cache:'no-store'});
  if(r.status===401){localStorage.removeItem(OPT);localStorage.removeItem(DATA);localStorage.removeItem(QUEUE);}
  if(r.ok){const d=await r.json();if(d.gebruiker!==g){localStorage.removeItem(OPT);localStorage.removeItem(DATA);localStorage.removeItem(QUEUE);}else if(localStorage.getItem(OPT)===g)localStorage.setItem(DATA,JSON.stringify(d));}
 }catch{}render();
}
window.addEventListener('online',online);render();if(navigator.onLine)void online();
