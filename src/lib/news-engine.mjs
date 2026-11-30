// Lokale woordvectoren; beperkte NL/EN-synoniemen, geen externe API.
const stop=new Set('de het een van voor naar met door over bij dat die deze dit zijn wordt worden heeft hebben maar ook nog aan uit the and for from with that this have has are was were will news live update'.split(' '));
const alias=new Map(Object.entries({rates:'rente',rentetarieven:'rente',cuts:'verlaagt',cut:'verlaagt',lowers:'verlaagt',verlaagd:'verlaagt',raises:'verhoogt',hikes:'verhoogt',verhoogd:'verhoogt',elections:'verkiezing',verkiezingen:'verkiezing'}));
export function normaliseer(s){
 return String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/european central bank|europese centrale bank/g,'ecb').replace(/interest rates?|borrowing costs|beleidsrente/g,'rente').replace(/basis points?/g,'basispunten').replace(/\s+/g,' ').trim();
}
function tokens(s){return normaliseer(s).split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3&&!stop.has(w)).map(w=>alias.get(w)??w);}
function vector(a){
 const v=new Map();
 for(const [t,g] of [[a.titel,3],[String(a.samenvatting??'').slice(0,800),1]]) for(const w of new Set(tokens(t)))v.set(w,(v.get(w)??0)+g);
 return v;
}
export function gelijkenis(a,b){
 const uur=Math.abs(new Date(a.gepubliceerd).getTime()-new Date(b.gepubliceerd).getTime())/3600000;
 if(!Number.isFinite(uur)||uur>36)return 0;
 const x=new Set(tokens(a.titel)),y=new Set(tokens(b.titel));
 if([['verlaagt','verhoogt'],['wint','verliest'],['opent','sluit']].some(([u,v])=>(x.has(u)&&y.has(v))||(x.has(v)&&y.has(u))))return 0;
 const overlap=[...x].filter(w=>y.has(w)).length;
 if(overlap<3)return 0;
 const p=vector(a),q=vector(b);
 let dot=0,xx=0,yy=0;
 for(const [w,v] of p){xx+=v*v;dot+=v*(q.get(w)??0);}
 for(const v of q.values())yy+=v*v;
 return Math.max(xx&&yy?dot/Math.sqrt(xx*yy):0,overlap/Math.max(x.size,y.size));
}
export function besteGebeurtenis(a,kandidaten,grens=0.64){
 let beste=null,score=grens;
 for(const k of kandidaten){
  if(Math.abs(new Date(a.gepubliceerd).getTime()-new Date(k.eerste_at).getTime())>48*3600000)continue;
  const s=gelijkenis(a,k);
  if(s>=score&&(!beste||s>score||String(k.gebeurtenis)<String(beste.gebeurtenis))){beste=k;score=s;}
 }
 return beste;
}
// Selecteer bestaande bronbeschrijvingen, zonder nieuwe beweringen te schrijven.
export function bronregels(artikelen){
 const gezien=new Set(),uit=[];
 for(const a of artikelen){
  const tekst=String(a.samenvatting||a.titel||'').replace(/\s+/g,' ').trim().slice(0,600);
  const sleutel=normaliseer(tekst).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  if(!sleutel||gezien.has(sleutel))continue;
  gezien.add(sleutel);uit.push({artikel:String(a.id),bron:String(a.uitgever_naam??a.bron??''),url:a.url,tekst,sleutel});
  if(uit.length===12)break;
 }
 return uit;
}
export function nieuweBronregels(oud,nieuw){const sleutels=new Set(oud.map(x=>x.sleutel));return nieuw.filter(x=>!sleutels.has(x.sleutel));}
