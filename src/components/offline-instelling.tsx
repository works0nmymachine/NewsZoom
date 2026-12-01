'use client';
import {useEffect,useState} from 'react';
const OPT='nz-offline-optin', DATA='nz-offline-digest';
function wis(){try{localStorage.removeItem(OPT);localStorage.removeItem(DATA);localStorage.removeItem('nz-offline-queue');}catch{}}
export function OfflineSynchronisatie({gebruiker}:{gebruiker:string|null}){
 useEffect(()=>{
  let controller:AbortController|undefined;
  const sync=async()=>{
   try{
    if(!gebruiker||localStorage.getItem(OPT)!==gebruiker){if(localStorage.getItem(OPT)||localStorage.getItem(DATA))wis();return;}
    if(!('serviceWorker' in navigator)||!navigator.onLine||document.visibilityState==='hidden')return;
    await navigator.serviceWorker.register('/offline-sw.js');
    controller?.abort();controller=new AbortController();
    const queue=JSON.parse(localStorage.getItem('nz-offline-queue')||'[]') as {gebruiker:string;id:string}[];
    const acties=queue.filter(a=>a.gebruiker===gebruiker).slice(0,100);
    if(acties.length){
     const upload=await fetch('/api/offline/acties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({gebruiker,acties}),signal:controller.signal});
     if(upload.status===401||upload.status===409){wis();return;}
     if(!upload.ok)return;
     const d=await upload.json();const klaar=new Set<string>(d.afgehandeld.map((a:{id:string})=>a.id));
     if(localStorage.getItem(OPT)===gebruiker)localStorage.setItem('nz-offline-queue',JSON.stringify((JSON.parse(localStorage.getItem('nz-offline-queue')||'[]') as {id:string}[]).filter(a=>!klaar.has(a.id))));
    }
    const vorige=JSON.parse(localStorage.getItem(DATA)||'null');
    if(!acties.length&&vorige?.gebruiker===gebruiker&&Date.now()-Date.parse(vorige.bijgewerkt)<20*60000)return;
    const r=await fetch('/api/offline/digest',{cache:'no-store',signal:controller.signal});
    if(r.status===401){wis();return;}
    if(!r.ok)return;
    const d=await r.json();
    if(d.gebruiker===gebruiker&&localStorage.getItem(OPT)===gebruiker)localStorage.setItem(DATA,JSON.stringify(d));
   }catch{}
  };
  const logout=(e:Event)=>{if(e.target instanceof HTMLFormElement&&new URL(e.target.action,location.href).pathname==='/uitloggen'){controller?.abort();wis();}};
  const eerste=setTimeout(sync,5000);window.addEventListener('online',sync);window.addEventListener('nz-offline-change',sync);document.addEventListener('submit',logout,true);
  const t=window.setInterval(sync,20*60000);
  return()=>{controller?.abort();clearTimeout(eerste);clearInterval(t);window.removeEventListener('online',sync);window.removeEventListener('nz-offline-change',sync);document.removeEventListener('submit',logout,true);};
 },[gebruiker]);
 return null;
}
export function OfflineInstelling({gebruiker}:{gebruiker:string}){
 const [aan,setAan]=useState(false);
 useEffect(()=>{const t=window.setTimeout(()=>{try{setAan(localStorage.getItem(OPT)===gebruiker);}catch{}},0);return()=>window.clearTimeout(t);},[gebruiker]);
 function wijzig(){
  try{if(aan)wis();else localStorage.setItem(OPT,gebruiker);setAan(!aan);window.dispatchEvent(new Event('nz-offline-change'));}catch{}
 }
 return <section className="sectie"><h2>Offline lezen</h2><p className="zacht">Bewaar vrijwillig een recente kopie van Vandaag, Gevolgd, Bewaard en gevolgde Finance-overzichten op dit toestel. Geen wachtwoorden of sessies. Leesstatus en bewaren synchroniseren zodra je weer online bent. Op een gedeeld toestel liever uit laten.</p><button type="button" className="chip" onClick={wijzig}>{aan?'Offline kopie wissen en uitzetten':'Offline lezen aanzetten'}</button>{aan&&<p><a href="/offline.html">Open offline overzicht</a></p>}</section>;
}
