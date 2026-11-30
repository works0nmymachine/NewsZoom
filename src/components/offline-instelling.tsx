'use client';
import {useEffect,useState} from 'react';
const OPT='nz-offline-optin', DATA='nz-offline-digest';
function wis(){try{localStorage.removeItem(OPT);localStorage.removeItem(DATA);}catch{}}
export function OfflineSynchronisatie({gebruiker}:{gebruiker:string|null}){
 useEffect(()=>{
  let controller:AbortController|undefined;
  const sync=async()=>{
   try{
    if(!gebruiker||localStorage.getItem(OPT)!==gebruiker){if(localStorage.getItem(OPT))wis();return;}
    if(!('serviceWorker' in navigator))return;
    await navigator.serviceWorker.register('/offline-sw.js');
    controller?.abort();controller=new AbortController();
    const r=await fetch('/api/offline/digest',{cache:'no-store',signal:controller.signal});
    if(r.status===401){wis();return;}
    if(!r.ok)return;
    const d=await r.json();
    if(d.gebruiker===gebruiker&&localStorage.getItem(OPT)===gebruiker)localStorage.setItem(DATA,JSON.stringify(d));
   }catch{}
  };
  const logout=(e:Event)=>{if(e.target instanceof HTMLFormElement&&new URL(e.target.action,location.href).pathname==='/uitloggen'){controller?.abort();wis();}};
  void sync();window.addEventListener('online',sync);window.addEventListener('nz-offline-change',sync);document.addEventListener('submit',logout,true);
  const t=window.setInterval(sync,20*60000);
  return()=>{controller?.abort();clearInterval(t);window.removeEventListener('online',sync);window.removeEventListener('nz-offline-change',sync);document.removeEventListener('submit',logout,true);};
 },[gebruiker]);
 return null;
}
export function OfflineInstelling({gebruiker}:{gebruiker:string}){
 const [aan,setAan]=useState(false);
 useEffect(()=>{try{setAan(localStorage.getItem(OPT)===gebruiker);}catch{}},[gebruiker]);
 function wijzig(){
  try{if(aan)wis();else localStorage.setItem(OPT,gebruiker);setAan(!aan);window.dispatchEvent(new Event('nz-offline-change'));}catch{}
 }
 return <section className="sectie"><h2>Offline lezen</h2><p className="zacht">Bewaar vrijwillig een recente kopie van Vandaag, Gevolgd en Bewaard op dit toestel. Geen wachtwoorden of sessies. Alleen lezen; op een gedeeld toestel liever uit laten.</p><button type="button" className="chip" onClick={wijzig}>{aan?'Offline kopie wissen en uitzetten':'Offline lezen aanzetten'}</button>{aan&&<p><a href="/offline.html">Open offline overzicht</a></p>}</section>;
}
