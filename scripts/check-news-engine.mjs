// Alleen voor een lege, lokale CI-testdatabase. Geen echte feeds, model of AI-aanroep.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {werkGebeurtenissenBij} from './nieuws/engine.mjs';
import {synchroniseerActies} from '../src/lib/offline-acties.mjs';
import {financeInhoudHash} from '../src/lib/finance-inhoud.mjs';
const url=new URL(process.env.DATABASE_URL??'');
if(process.env.NZ_TEST_DB!=='1'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Alleen expliciete lokale testdatabase');
delete process.env.NZ_EMBEDDING_URL;
const db=new pg.Pool({connectionString:url.href});
const uid=randomUUID(),uitgevers=[],artikelen=[];
try{
 assert.equal(Number((await db.query('SELECT count(*) FROM nz_feeditems')).rows[0].count),0,'Gebruik een lege testdatabase');
 await db.query('INSERT INTO nz_gebruikers(id,email) VALUES($1,$2)',[uid,'news-engine-test@example.invalid']);
 for(const [naam,status] of [['Alpha','goedgekeurd'],['Beta','goedgekeurd'],['Gamma','wachtend']]){
  uitgevers.push((await db.query('INSERT INTO nz_uitgevers(domein,naam,status) VALUES($1,$2,$3) RETURNING id',[naam.toLowerCase()+'.example.invalid',naam,status])).rows[0].id);
 }
 const voeg=async(u,titel,samenvatting)=>{
  const guid=randomUUID(),url='https://example.invalid/'+guid;
  const r=await db.query("INSERT INTO nz_feeditems(guid,url,titel,samenvatting,gepubliceerd,uitgever_id,adapter,canonieke_url) VALUES($1,$2,$3,$4,now()-interval '5 minutes',$5,'gdelt',$2) RETURNING id",[guid,url,titel,samenvatting,u]);artikelen.push(r.rows[0].id);return r.rows[0].id;
 };
 const a=await voeg(uitgevers[0],'ECB verlaagt rente 25 basispunten','De ECB verlaagt de rente met 25 basispunten.');
 const b=await voeg(uitgevers[1],'European Central Bank cuts interest rates by 25 basis points','De ECB verlaagt de rente met 25 basispunten.');
 const c=await voeg(uitgevers[2],'ECB verlaagt rente 25 basispunten','Niet goedgekeurd.');
 assert.equal(await werkGebeurtenissenBij(db),2);
 const leden=(await db.query('SELECT artikel,gebeurtenis FROM nz_gebeurtenis_artikelen WHERE artikel=ANY($1::bigint[]) ORDER BY artikel',[[a,b,c]])).rows;
 assert.equal(leden.length,2);assert.equal(leden[0].gebeurtenis,leden[1].gebeurtenis);
 const event=leden[0].gebeurtenis;
 let g=(await db.query('SELECT versie,inhoud_hash FROM nz_gebeurtenissen WHERE id=$1',[event])).rows[0];
 assert.equal(g.versie,1);const eersteHash=g.inhoud_hash;
 await werkGebeurtenissenBij(db);
 assert.equal((await db.query('SELECT versie FROM nz_gebeurtenissen WHERE id=$1',[event])).rows[0].versie,1);
 await db.query('UPDATE nz_feeditems SET samenvatting=$2,gewijzigd_at=now() WHERE id=$1',[a,'De ECB verlaagt de rente met 25 basispunten. Een nieuwe prognose volgt.']);
 await werkGebeurtenissenBij(db);
 g=(await db.query('SELECT versie,inhoud_hash FROM nz_gebeurtenissen WHERE id=$1',[event])).rows[0];
 assert.equal(g.versie,2);assert.notEqual(g.inhoud_hash,eersteHash);
 const act={id:randomUUID(),gebeurtenis:event,versie:1,wat:'gelezen'};
 assert.equal((await synchroniseerActies(db,uid,[act]))[0].status,'klaar');
 assert.equal((await synchroniseerActies(db,uid,[act]))[0].status,'dubbel');
 assert.equal((await db.query('SELECT versie FROM nz_gebeurtenis_leesstatus WHERE gebruiker=$1 AND gebeurtenis=$2',[uid,event])).rows[0].versie,1);
 await synchroniseerActies(db,uid,[{...act,id:randomUUID(),wat:'bewaar'}]);
 assert.equal((await db.query('SELECT 1 FROM nz_gebeurtenis_bewaard WHERE gebruiker=$1 AND gebeurtenis=$2',[uid,event])).rowCount,1);
 assert.equal(financeInhoudHash([{titel:'ECB',samenvatting:'Rente 2%'},{titel:'ECB',samenvatting:'Rente 2%'}]),financeInhoudHash([{titel:'ECB',samenvatting:'Rente 2%'}]));
 assert.notEqual(financeInhoudHash([{titel:'ECB',samenvatting:'Rente 2%'}]),financeInhoudHash([{titel:'ECB',samenvatting:'Rente 3%'}]));
 console.log('News Engine integratie: bronpoort, cluster, versies, offline idempotentie en Finance-hash geslaagd');
}finally{
 if(artikelen.length){await db.query('DELETE FROM nz_gebeurtenissen WHERE id IN (SELECT gebeurtenis FROM nz_gebeurtenis_artikelen WHERE artikel=ANY($1::bigint[]))',[artikelen]);await db.query('DELETE FROM nz_feeditems WHERE id=ANY($1::bigint[])',[artikelen]);}
 if(uitgevers.length)await db.query('DELETE FROM nz_uitgevers WHERE id=ANY($1::bigint[])',[uitgevers]);
 await db.query('DELETE FROM nz_gebruikers WHERE id=$1',[uid]);await db.end();
}
