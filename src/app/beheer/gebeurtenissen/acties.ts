'use server';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {pool} from '@/lib/db';
import {vereisBeheerder} from '@/lib/sessie';
const idVan=(v:FormDataEntryValue|null)=>/^\d{1,18}$/.test(String(v??''))?String(v):null;
export async function gebeurtenisSamenvoegen(form:FormData){
 await vereisBeheerder();
 const bron=idVan(form.get('bron')), doel=idVan(form.get('doel'));
 if(!bron||!doel||bron===doel)throw new Error('Kies twee verschillende gebeurtenissen');
 const c=await pool().connect();
 try{
  await c.query('BEGIN');
  await c.query("SELECT pg_advisory_xact_lock(hashtext('nz_news_engine'))");
  const {rows}=await c.query('SELECT id FROM nz_gebeurtenissen WHERE id=ANY($1::bigint[]) AND samengevoegd_naar IS NULL FOR UPDATE',[[bron,doel]]);
  if(rows.length!==2)throw new Error('Onbekende of al samengevoegde gebeurtenis');
  await c.query('INSERT INTO nz_gebeurtenis_bewaard(gebruiker,gebeurtenis,bewaard_at) SELECT gebruiker,$2,bewaard_at FROM nz_gebeurtenis_bewaard WHERE gebeurtenis=$1 ON CONFLICT DO NOTHING',[bron,doel]);
  await c.query('DELETE FROM nz_gebeurtenis_bewaard WHERE gebeurtenis=$1',[bron]);
  await c.query('UPDATE nz_gebeurtenis_artikelen SET gebeurtenis=$2,gekoppeld_at=now() WHERE gebeurtenis=$1',[bron,doel]);
  await c.query('UPDATE nz_gebeurtenissen SET samengevoegd_naar=$2,inhoud_hash=NULL WHERE id=$1 OR samengevoegd_naar=$1',[bron,doel]);
  await c.query(`UPDATE nz_gebeurtenissen g SET eerste_at=x.eerste,laatste_at=x.laatste,inhoud_hash=NULL,gecontroleerd_at=NULL FROM
   (SELECT min(f.gepubliceerd) AS eerste,max(f.gepubliceerd) AS laatste FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel WHERE m.gebeurtenis=$1) x WHERE g.id=$1 AND x.eerste IS NOT NULL`,[doel]);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 revalidatePath('/','layout');redirect('/beheer/gebeurtenissen?opgeslagen=1');
}
export async function artikelSplitsen(form:FormData){
 await vereisBeheerder();
 const artikel=idVan(form.get('artikel'));
 if(!artikel)throw new Error('Ongeldig artikel');
 const c=await pool().connect();
 try{
  await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext('nz_news_engine'))");
  const {rows}=await c.query(`SELECT m.gebeurtenis,f.titel,f.gepubliceerd FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel
    WHERE m.artikel=$1 AND (SELECT count(*) FROM nz_gebeurtenis_artikelen x WHERE x.gebeurtenis=m.gebeurtenis)>1`,[artikel]);
  if(!rows[0])throw new Error('Er zijn minstens twee artikelen nodig');
  const a=rows[0];
  const nieuw=(await c.query('INSERT INTO nz_gebeurtenissen(titel,eerste_at,laatste_at) VALUES($1,$2,$2) RETURNING id',[a.titel,a.gepubliceerd])).rows[0].id;
  await c.query('UPDATE nz_gebeurtenis_artikelen SET gebeurtenis=$2,gekoppeld_at=now() WHERE artikel=$1',[artikel,nieuw]);
  await c.query(`UPDATE nz_gebeurtenissen g SET eerste_at=x.eerste,laatste_at=x.laatste,inhoud_hash=NULL,gecontroleerd_at=NULL FROM
    (SELECT min(f.gepubliceerd) AS eerste,max(f.gepubliceerd) AS laatste FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel WHERE m.gebeurtenis=$1) x WHERE g.id=$1 AND x.eerste IS NOT NULL`,[a.gebeurtenis]);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 revalidatePath('/','layout');redirect('/beheer/gebeurtenissen?opgeslagen=1');
}
