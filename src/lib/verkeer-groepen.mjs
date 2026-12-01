// Presentatiegroepering: behoud de ruwe meldingen en combineer alleen overtuigende overeenkomsten.
export const OV_SOORTEN=['trein','tram','metro','bus'];
export const isOv=v=>OV_SOORTEN.includes(v.type);
export function wegNummers(...teksten){
 const uit=new Set();
 for(const t of teksten)for(const m of String(t??'').matchAll(/(?:^|[^\p{L}\d])([ANS])\s?-?\s?(\d{1,3})(?=$|[^\p{L}\d])/gu)){
  const n=Number(m[2]);if(n>0&&!(m[1]==='A'&&n>79)&&!(m[1]==='S'&&n>200))uit.add(m[1]+n);
 }
 return [...uit];
}
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const richting=s=>norm(s).match(/\b(?:richting|naar|direction|towards)\s+([\p{L}\d]+(?:\s+[\p{L}\d]+){0,2})/u)?.[1]??'';
const woorden=s=>new Set(norm(s).split(' ').filter(w=>w.length>2));
function tekstOverlap(a,b){const x=woorden(a),y=woorden(b);const gemeen=[...x].filter(w=>y.has(w)).length;return gemeen/Math.max(1,x.size+y.size-gemeen);}
const cijfers=s=>(String(s??'').match(/\b\d+(?:[.,]\d+)?\b/g)??[]).sort().join('|');
const tijd=(a,b)=>a&&b?Math.abs(+new Date(a)-+new Date(b))<=15*60000:a===b;
const nabij=(a,b)=>a.lat!=null&&a.lon!=null&&b.lat!=null&&b.lon!=null&&Math.abs(a.lat-b.lat)<=0.005&&Math.abs(a.lon-b.lon)<=0.008;
function gelijk(a,b){
 if(a.status!==b.status||isOv(a)!==isOv(b))return false;
 if(!tijd(a.start,b.start)||!tijd(a.eind,b.eind)||!a.start||!b.start)return false;
 const aw=a.wegen??[],bw=b.wegen??[];
 if(aw.length&&bw.length&&!aw.some(w=>bw.includes(w)))return false;
 const ar=richting(a.beschrijving),br=richting(b.beschrijving);
 if(ar&&br&&ar!==br)return false;
 const exact=a.ontdubbel_sleutel&&a.ontdubbel_sleutel===b.ontdubbel_sleutel&&!a.ontdubbel_sleutel.startsWith('geo:');
 if(exact&&(!ar||!br||ar===br))return true;
 if(a.type!==b.type||isOv(a))return false;
 const at=norm(a.beschrijving),bt=norm(b.beschrijving);
 // Nooit groeperen op alleen wegnummer, plaats of kalenderdag.
 if(at.length>=25&&at===bt&&(nabij(a,b)||(aw.length&&bw.length&&aw.some(w=>bw.includes(w))&&!!ar&&ar===br)))return true;
 // Kleine redactionele verschillen alleen op dezelfde weg, dichtbij, met dezelfde expliciete richting en cijfers.
 return !!(aw.length&&bw.length&&aw.some(w=>bw.includes(w))&&nabij(a,b)&&ar&&ar===br&&at.length>=50&&bt.length>=50&&cijfers(a.beschrijving)===cijfers(b.beschrijving)&&tekstOverlap(at,bt)>=0.80);
}
/** @template {any} T @param {T[]} meldingen @returns {Array<T & {meldingen:number;leden:number[];bronIds:string[];wegen:string[]}>} */
export function groepeerVerkeer(meldingen){
 const groepen=[],index=new Map();
 for(const m of meldingen){
  const v={...m,wegen:[...new Set([...(m.wegen??[]),...wegNummers(m.titel,m.beschrijving,m.adres)])]};
  const dag=v.start?.slice(0,10)??'';
  const sleutels=[...(!isOv(v)&&dag?v.wegen.map(w=>'weg:'+w+':'+dag):[]),v.ontdubbel_sleutel&&!v.ontdubbel_sleutel.startsWith('geo:')?'ref:'+v.ontdubbel_sleutel:null,norm(v.beschrijving).length>=25?'tekst:'+norm(v.beschrijving):null].filter(Boolean);
  const kandidaten=[...new Set(sleutels.flatMap(k=>index.get(k)??[]))];
  const groep=kandidaten.find(g=>g.leden.every(x=>gelijk(x,v)));
  if(groep){groep.leden.push(v);for(const k of sleutels){if(!index.has(k))index.set(k,[]);if(!index.get(k).includes(groep))index.get(k).push(groep);}}
  else{const g={leden:[v]};groepen.push(g);for(const k of sleutels){if(!index.has(k))index.set(k,[]);index.get(k).push(g);}}
 }
 return groepen.map(({leden})=>{
  const rang={afsluiting:5,ongeval:4,wegwerkzaamheden:3,omleiding:2};
  const hoofd=[...leden].sort((a,b)=>(rang[b.type]??0)-(rang[a.type]??0)||Number(!!b.wegen.length)-Number(!!a.wegen.length)||Number(!!b.adres)-Number(!!a.adres)||a.id-b.id)[0];
  return {...hoofd,wegen:[...new Set(leden.flatMap(v=>v.wegen))],adres:hoofd.adres||leden.find(v=>v.adres)?.adres||null,plaats:hoofd.plaats||leden.find(v=>v.plaats)?.plaats||null,bronnen:new Set(leden.map(v=>v.bron)).size,meldingen:leden.length,leden:leden.map(v=>v.id),bronIds:[...new Set(leden.map(v=>v.bron))]};
 });
}
