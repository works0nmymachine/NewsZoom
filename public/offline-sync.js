(function(){
 const OPT='nz-offline-optin', DATA='nz-offline-digest', QUEUE='nz-offline-queue';
 function lees(){try{return JSON.parse(localStorage.getItem(QUEUE)||'[]');}catch{return [];}}
 async function sync(gebruiker,signal){
  if(!gebruiker||localStorage.getItem(OPT)!==gebruiker)return;
  const acties=lees().filter(a=>a.gebruiker===gebruiker).slice(0,100);
  if(!acties.length)return;
  const r=await fetch('/api/offline/acties',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({gebruiker,acties}),signal});
  if(r.status===401||r.status===409){localStorage.removeItem(OPT);localStorage.removeItem(DATA);localStorage.removeItem(QUEUE);return;}
  if(!r.ok)return;
  const d=await r.json(), klaar=new Set(d.afgehandeld.map(a=>a.id));
  if(localStorage.getItem(OPT)===gebruiker)localStorage.setItem(QUEUE,JSON.stringify(lees().filter(a=>!klaar.has(a.id))));
 }
 window.nzOffline={sync,lees};
})();
