// Lokale woordvectoren; beperkte NL/EN-synoniemen, geen externe API.
const stop=new Set('de het een van voor naar met door over bij dat die deze dit zijn wordt worden heeft hebben maar ook nog aan uit the and for from with that this have has are was were will news live update'.split(' '));
const alias=new Map(Object.entries({rates:'rente',rentetarieven:'rente',cuts:'verlaagt',cut:'verlaagt',lowers:'verlaagt',verlaagd:'verlaagt',raises:'verhoogt',hikes:'verhoogt',verhoogd:'verhoogt',elections:'verkiezing',verkiezingen:'verkiezing'}));
export function normaliseer(s){
 return String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/european central bank|europese centrale bank/g,'ecb').replace(/interest rates?|borrowing costs|beleidsrente/g,'rente').replace(/basis points?/g,'basispunten').replace(/\s+/g,' ').trim();
}
export function tokens(s){return normaliseer(s).split(/[^\p{L}\p{N}]+/u).filter(w=>(w.length>=3||/^\d+$/.test(w))&&!stop.has(w)).map(w=>alias.get(w)??w);}
function vector(a){
 const v=new Map();
 for(const [t,g] of [[a.titel,3],[String(a.samenvatting??'').slice(0,800),1]]) for(const w of new Set(tokens(t)))v.set(w,(v.get(w)??0)+g);
 return v;
}
export function vectorGelijkenis(a,b){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||!a.length)return 0;
 let dot=0,xx=0,yy=0;for(let i=0;i<a.length;i++){dot+=a[i]*b[i];xx+=a[i]*a[i];yy+=b[i]*b[i];}
 return xx&&yy?dot/Math.sqrt(xx*yy):0;
}
const kenmerkCache=new WeakMap();
function kenmerken(a){let k=kenmerkCache.get(a);if(!k){k={kop:new Set(tokens(a.titel)),vector:vector(a),tijd:new Date(a.gepubliceerd).getTime()};kenmerkCache.set(a,k);}return k;}
export function bouwIdf(artikelen){const df=new Map();for(const a of artikelen)for(const w of kenmerken(a).vector.keys())df.set(w,(df.get(w)??0)+1);return new Map([...df].map(([w,n])=>[w,1+Math.log((artikelen.length+1)/(n+1))]));}
export function gelijkenis(a,b,idf=new Map()){
 const ka=kenmerken(a),kb=kenmerken(b);
 const uur=Math.abs(ka.tijd-kb.tijd)/3600000;
 if(!Number.isFinite(uur)||uur>36)return 0;
 const x=ka.kop,y=kb.kop;
 if([['verlaagt','verhoogt'],['wint','verliest'],['opent','sluit']].some(([u,v])=>(x.has(u)&&y.has(v))||(x.has(v)&&y.has(u))))return 0;
 const overlap=[...x].filter(w=>y.has(w)).length;
 // Conflicterende expliciete getallen zijn een waarschuwingssignaal; geen harde conclusie over feiten.
 const nx=[...x].filter(w=>/^\d+$/.test(w)),ny=[...y].filter(w=>/^\d+$/.test(w));
 if(nx.length&&ny.length&&!nx.some(w=>ny.includes(w)))return 0;
 const sem=overlap>=1?vectorGelijkenis(a.embedding,b.embedding):0;
 if(overlap<3)return sem>=0.88?sem:0;
 const p=ka.vector,q=kb.vector;
 let dot=0,xx=0,yy=0;
 for(const [w,v] of p){const i=idf.get(w)??1;xx+=v*v*i*i;dot+=v*(q.get(w)??0)*i*i;}
 for(const [w,v] of q){const i=idf.get(w)??1;yy+=v*v*i*i;}
 return Math.max(xx&&yy?dot/Math.sqrt(xx*yy):0,overlap/Math.max(x.size,y.size),sem>=0.88?sem:0);
}
// Inverted index: vergelijk alleen kandidaten met minstens één gedeeld kopwoord.
export function kandidaatIndex(artikelen){
 const index=new Map();
 function voeg(a){for(const w of kenmerken(a).kop){if(!index.has(w))index.set(w,[]);index.get(w).push(a);}}
 for(const a of artikelen)voeg(a);
 return {voeg,zoek(a){return [...new Set([...kenmerken(a).kop].flatMap(w=>index.get(w)??[]))];}};
}
export function besteGebeurtenis(a,kandidaten,grens=0.64,idf=new Map()){
 let beste=null,score=grens;
 for(const k of kandidaten){
  if(Math.abs(new Date(a.gepubliceerd).getTime()-new Date(k.eerste_at).getTime())>48*3600000)continue;
  const s=gelijkenis(a,k,idf);
  if(s>=score&&(!beste||s>score||String(k.gebeurtenis)<String(beste.gebeurtenis))){beste=k;score=s;}
 }
 return beste;
}
// Selecteer bestaande bronbeschrijvingen, zonder nieuwe beweringen te schrijven.
export function bronregels(artikelen){
 const gezien=new Set(),uit=[];
 for(const a of artikelen){
  const tekst=String(a.samenvatting||a.titel||'').replace(/\s+/g,' ').trim().slice(0,600);
  const kopClaims=String(a.titel??'').match(/\b(?:\d+(?:[.,]\d+)?|niet|geen|not|no|zonder|without)\b/gi)?.map(x=>x.toLowerCase()).sort().join('|')??'';
  const sleutel=normaliseer(tekst).replace(/[^\p{L}\p{N}.,]+/gu,' ').trim()+'|'+kopClaims;
  if(!tekst||gezien.has(sleutel))continue;
  gezien.add(sleutel);uit.push({artikel:String(a.id),bron:String(a.uitgever_naam??a.bron??''),url:a.url,tekst,sleutel});
  if(uit.length===40)break;
 }
 return uit;
}
export function nieuweBronregels(oud,nieuw){
 const sleutels=new Set(oud.map(x=>x.sleutel));
 return nieuw.filter(x=>!sleutels.has(x.sleutel));
}
export function vergelijkBronregels(oud,nieuw){
 const verschil=nieuweBronregels(oud,nieuw), perArtikel=new Map(oud.map(x=>[x.artikel,x]));
 return verschil.map(x=>({...x,soort:perArtikel.has(x.artikel)?'gewijzigde_brontekst':'nieuwe_brontekst'}));
}
// Een nieuw nummer, datum of ontkenning mag nooit als vrijwel identieke kopie worden behandeld.
export function bijnaKopie(a,b){
 const x=normaliseer(a),y=normaliseer(b);
 if(x===y)return x.length>=100;
 if(x.length<140||y.length<140)return false;
 const risico=s=>s.match(/\b(?:\d+(?:[.,]\d+)?|niet|geen|not|never|no|zonder|without)\b/g)?.sort().join('|')??'';
 if(risico(x)!==risico(y))return false;
 const sh=s=>new Set(s.split(/\s+/).slice(0,100).map((_,i,w)=>w.slice(i,i+4).join(' ')).filter(z=>z.split(' ').length===4));
 const p=sh(x),q=sh(y),overlap=[...p].filter(z=>q.has(z)).length;
 return overlap/Math.max(1,p.size+q.size-overlap)>=0.92;
}
