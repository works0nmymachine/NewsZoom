// Optionele zelfgehoste Ollama-server. Geen externe model-API, geen netwerk zonder expliciete configuratie.
export function embeddingConfig(env=process.env){
 const url=String(env.NZ_EMBEDDING_URL??'').trim();
 if(!url)return null;
 try{
  const u=new URL(url);
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)return null;
  return {url:u.href.replace(/\/$/,''),model:String(env.NZ_EMBEDDING_MODEL||'embeddinggemma:300m').slice(0,100)};
 }catch{return null;}
}
export async function embedTeksten(config,teksten,ophalen=fetch){
 const r=await ophalen(config.url+'/api/embed',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:config.model,input:teksten,truncate:true}),signal:AbortSignal.timeout(60000),redirect:'error'});
 if(!r.ok)throw new Error('Lokale embeddings HTTP '+r.status);
 const v=(await r.json()).embeddings;
 if(!Array.isArray(v)||v.length!==teksten.length||v.some(x=>!Array.isArray(x)||x.length<64||x.length>4096||x.some(n=>typeof n!=='number'||!Number.isFinite(n)))||v.some(x=>x.length!==v[0].length))throw new Error('Ongeldige embeddingrespons');
 return v;
}
export async function vulEmbeddings(db,config=embeddingConfig()){
 if(!config)return 0;
 const {rows}=await db.query(`SELECT f.id,f.titel,f.samenvatting,md5(f.titel || chr(10) || coalesce(f.samenvatting,'')) AS hash
 FROM nz_feeditems f JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
 LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id
 WHERE f.gepubliceerd>now()-interval '48 hours' AND f.gepubliceerd<=now()
 AND (f.embedding_model IS DISTINCT FROM $1 OR f.embedding_hash IS DISTINCT FROM md5(f.titel || chr(10) || coalesce(f.samenvatting,'')) OR f.embedding IS NULL)
 ORDER BY (m.artikel IS NOT NULL),f.gepubliceerd,f.id LIMIT 48`,[config.model]);
 let n=0;
 for(let i=0;i<rows.length;i+=8){
  const batch=rows.slice(i,i+8);
  const vectors=await embedTeksten(config,batch.map(a=>(a.titel+'\n'+a.samenvatting).slice(0,1800)));
  for(const [j,a] of batch.entries()){
   const r=await db.query(`UPDATE nz_feeditems SET embedding=$2::real[],embedding_model=$3,embedding_hash=$4 WHERE id=$1 AND md5(titel || chr(10) || coalesce(samenvatting,''))=$4`,[a.id,vectors[j],config.model,a.hash]);
   n+=r.rowCount??0;
  }
 }
 return n;
}
