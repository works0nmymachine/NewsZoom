// Alleen expliciet ingestelde publieke services; geen willekeurige interne URL's of automatische goedkeuring.
import {veiligOphalen} from '../veilig-ophalen.mjs';
import {testKandidaat} from './ontdekking.mjs';
function basisUrl(ruw){
 try{const u=new URL(String(ruw??''));if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)return null;return u.href.replace(/\/$/,'');}catch{return null;}
}
/** @param {Record<string,string|undefined>} [env] */
export function bridgeConfig(env=process.env){return {hub:basisUrl(env.NZ_RSSHUB_URL),bridge:basisUrl(env.NZ_RSSBRIDGE_URL)};}
export function hubRoutes(json,basis,namespace){
 const routes=json?.data?.[namespace]?.routes??json?.[namespace]?.routes;
 const paden=Array.isArray(routes)?routes:routes&&typeof routes==='object'?Object.keys(routes):[];
 return paden.filter(p=>typeof p==='string'&&/^\/[a-z0-9/_-]+$/i.test(p)).map(p=>p.startsWith('/'+namespace+'/')||p==='/'+namespace?p:'/'+namespace+p).slice(0,8).map(p=>({naam:'RSSHub '+p,url:basis+p}));
}
export function bridgeRoutes(json,basis,zoek){
 const term=zoek.toLowerCase();
 return Object.entries(json?.bridges??{}).filter(([id,b])=>/^[a-z0-9_]+$/i.test(id)&&b?.status==='active'&&(!b.parameters||Object.keys(b.parameters).length===0)&&[id,b.name,b.uri,b.description].some(s=>String(s??'').toLowerCase().includes(term))).slice(0,8).map(([id,b])=>{
  const u=new URL(basis);u.searchParams.set('action','display');u.searchParams.set('bridge',id);u.searchParams.set('format','Atom');
  return {naam:String(b.name??id).slice(0,200),url:u.href};
 });
}
export async function ontdekBridges(db,zoek,{config=bridgeConfig(),ophalen=veiligOphalen}={}){
 const term=String(zoek??'').toLowerCase().trim();
 if(!/^[a-z0-9_-]{2,40}$/.test(term))throw new Error('Gebruik één naam of namespace (letters/cijfers)');
 const haal=async url=>{
  const r=await ophalen(url,{timeoutMs:10000,maxBytes:2000000,headers:{accept:'application/json'}});
  if(r.status!==200)throw Error('Bridgecatalogus HTTP '+r.status);return JSON.parse(r.body);
 };
 const fouten=[],kandidaten=[];
 if(config.hub)try{kandidaten.push(...hubRoutes(await haal(config.hub+'/api/routes/'+term),config.hub,term));}catch(e){fouten.push('RSSHub: '+String(e.message).slice(0,120));}
 if(config.bridge)try{kandidaten.push(...bridgeRoutes(await haal(config.bridge+'?action=list'),config.bridge,term));}catch(e){fouten.push('RSS-Bridge: '+String(e.message).slice(0,120));}
 const ctx={ophalen:(u,o={})=>ophalen(u,{...o,timeoutMs:10000}),env:process.env,nu:new Date()};
 let nieuw=0;
 for(const k of kandidaten.slice(0,8)){
  const bestaat=await db.query('SELECT 1 FROM nz_bronsuggesties WHERE inhoudtype=$1 AND url=$2 UNION ALL SELECT 1 FROM nz_feedbronnen WHERE feed_url=$2 LIMIT 1',['nieuws',k.url]);
  if(bestaat.rows.length)continue;
  const t=await testKandidaat({naam:k.naam,connector:'rss',inhoudtype:'nieuws',config:{url:k.url,uitgever_per_artikel:true}},ctx);
  const r=await db.query(`INSERT INTO nz_bronsuggesties(inhoudtype,naam,url,waarom,herkomst,test) VALUES('nieuws',$1,$2,'Feedservice; oorspronkelijke uitgevers worden afzonderlijk beoordeeld','bridge',$3) ON CONFLICT(inhoudtype,url) DO NOTHING`,[k.naam,k.url,{status:t.status,aantal:t.aantal??0,oordeel:t.oordeel??null,voorbeelden:(t.voorbeelden??[]).map(x=>x.titel),fout:t.fout??null}]);
  nieuw+=r.rowCount??0;
 }
 return {nieuw,fouten};
}
