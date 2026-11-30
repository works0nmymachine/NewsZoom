import {createHash} from 'node:crypto';
import {besteGebeurtenis,bronregels,vergelijkBronregels,bouwIdf,kandidaatIndex} from '../../src/lib/news-engine.mjs';
import {embeddingConfig,vulEmbeddings} from './embeddings.mjs';
export async function werkGebeurtenissenBij(db){
 let config=embeddingConfig();
 if(config)try{await vulEmbeddings(db,config);}catch(e){config=null;console.warn('Lokale embeddings niet beschikbaar; woordvergelijking blijft actief:',String(e?.message??e).slice(0,200));}
 const model=config?.model??'';
 const c=await db.connect();
 try{
  await c.query('BEGIN');
  const lock=await c.query("SELECT pg_try_advisory_xact_lock(hashtext('nz_news_engine')) AS vrij");
  if(!lock.rows[0].vrij){await c.query('ROLLBACK');return 0;}
  const {rows:kandidaten}=await c.query(`SELECT f.id,f.titel,f.samenvatting,f.gepubliceerd,m.gebeurtenis,g.eerste_at,CASE WHEN f.embedding_model=$1 AND f.embedding_hash=md5(f.titel || chr(10) || coalesce(f.samenvatting,'')) THEN f.embedding END AS embedding
   FROM nz_gebeurtenis_artikelen m JOIN nz_gebeurtenissen g ON g.id=m.gebeurtenis
   JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
   WHERE g.samengevoegd_naar IS NULL AND g.laatste_at>now()-interval '7 days' ORDER BY f.gepubliceerd DESC LIMIT 4000`,[model]);
  const {rows:nieuw}=await c.query(`SELECT f.id,f.titel,f.samenvatting,f.gepubliceerd,CASE WHEN f.embedding_model=$1 AND f.embedding_hash=md5(f.titel || chr(10) || coalesce(f.samenvatting,'')) THEN f.embedding END AS embedding FROM nz_feeditems f
   JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
   LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id
   WHERE m.artikel IS NULL AND f.gepubliceerd>now()-interval '7 days' AND f.gepubliceerd<=now()
   ORDER BY f.gepubliceerd,f.id LIMIT $2`,[model,config?48:500]);
  const idf=bouwIdf([...kandidaten,...nieuw]);
  const index=kandidaatIndex(kandidaten);
  for(const a of nieuw){
   const match=besteGebeurtenis(a,index.zoek(a),0.64,idf);
   const g=match?{id:match.gebeurtenis,eerste_at:match.eerste_at}:(await c.query(
   'INSERT INTO nz_gebeurtenissen(titel,eerste_at,laatste_at) VALUES($1,$2,$2) RETURNING id,eerste_at',[a.titel,a.gepubliceerd])).rows[0];
   await c.query('INSERT INTO nz_gebeurtenis_artikelen(artikel,gebeurtenis) VALUES($1,$2) ON CONFLICT(artikel) DO NOTHING',[a.id,g.id]);
   await c.query('UPDATE nz_gebeurtenissen SET laatste_at=greatest(laatste_at,$2),eerste_at=least(eerste_at,$2) WHERE id=$1',[g.id,a.gepubliceerd]);
   index.voeg({...a,gebeurtenis:g.id,eerste_at:g.eerste_at});
  }
  const {rows:groepen}=await c.query(`SELECT g.id,g.versie,g.inhoud_hash FROM nz_gebeurtenissen g
   WHERE g.samengevoegd_naar IS NULL AND (g.laatste_at>now()-interval '7 days' OR g.gecontroleerd_at IS NULL) AND EXISTS(
   SELECT 1 FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel
   WHERE m.gebeurtenis=g.id AND (g.gecontroleerd_at IS NULL OR m.gekoppeld_at>g.gecontroleerd_at OR f.gewijzigd_at>g.gecontroleerd_at))
   ORDER BY g.laatste_at DESC LIMIT 500`);
  for(const g of groepen){
   const {rows}=await c.query(`SELECT f.id,f.titel,f.samenvatting,f.url,u.naam AS uitgever_naam FROM nz_gebeurtenis_artikelen m
    JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
    WHERE m.gebeurtenis=$1 ORDER BY f.gepubliceerd DESC,f.id DESC LIMIT 40`,[g.id]);
   const regels=bronregels(rows);
   const hash=createHash('sha256').update(JSON.stringify(regels.map(x=>x.sleutel).sort())).digest('hex');
   if(hash!==g.inhoud_hash){
    const oud=(await c.query('SELECT bronnen FROM nz_gebeurtenis_versies WHERE gebeurtenis=$1 AND versie=$2',[g.id,g.versie])).rows[0]?.bronnen??[];
    await c.query('INSERT INTO nz_gebeurtenis_versies(gebeurtenis,versie,inhoud_hash,bronnen,nieuw) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)',[g.id,g.versie+1,hash,JSON.stringify(regels),JSON.stringify(vergelijkBronregels(oud,regels))]);
    await c.query('UPDATE nz_gebeurtenissen SET versie=$2,inhoud_hash=$3 WHERE id=$1',[g.id,g.versie+1,hash]);
   }
   await c.query('UPDATE nz_gebeurtenissen SET gecontroleerd_at=now() WHERE id=$1',[g.id]);
  }
  await c.query('COMMIT');return nieuw.length;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
