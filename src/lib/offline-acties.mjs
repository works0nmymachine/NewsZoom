const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function valideerOfflineActies(invoer){
 if(!invoer||!Array.isArray(invoer.acties)||invoer.acties.length>100||!UUID.test(String(invoer.gebruiker??'')))return null;
 const uit=[];
 for(const a of invoer.acties){
  if(!a||!UUID.test(String(a.id??''))||!/^\d{1,18}$/.test(String(a.gebeurtenis??''))||!Number.isInteger(a.versie)||a.versie<0||a.versie>2147483647||!['gelezen','ongelezen','bewaar','verwijder'].includes(a.wat))return null;
  uit.push({id:String(a.id),gebeurtenis:String(a.gebeurtenis),versie:a.versie,wat:a.wat});
 }
 return {gebruiker:String(invoer.gebruiker),acties:uit};
}
export async function synchroniseerActies(db,gebruiker,acties){
 const c=await db.connect();
 const afgehandeld=[];
 try{
  await c.query('BEGIN');
  for(const a of acties){
   const log=await c.query('INSERT INTO nz_offline_acties(gebruiker,id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[gebruiker,a.id]);
   if(!log.rowCount){afgehandeld.push({id:a.id,status:'dubbel'});continue;}
   const {rows}=await c.query(`SELECT g.id,g.versie FROM nz_gebeurtenissen g WHERE g.id=$1 AND g.samengevoegd_naar IS NULL AND EXISTS(
    SELECT 1 FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE m.gebeurtenis=g.id)`,[a.gebeurtenis]);
   // Oude samengevoegde gebeurtenissen niet stilzwijgend als gelezen markeren.
   if(!rows[0]||a.versie>rows[0].versie){afgehandeld.push({id:a.id,status:'vervallen'});continue;}
   if(a.wat==='gelezen')await c.query(`INSERT INTO nz_gebeurtenis_leesstatus(gebruiker,gebeurtenis,versie) VALUES($1,$2,$3)
    ON CONFLICT(gebruiker,gebeurtenis) DO UPDATE SET versie=greatest(nz_gebeurtenis_leesstatus.versie,EXCLUDED.versie),gelezen_at=now()`,[gebruiker,a.gebeurtenis,a.versie]);
   if(a.wat==='ongelezen')await c.query('DELETE FROM nz_gebeurtenis_leesstatus WHERE gebruiker=$1 AND gebeurtenis=$2 AND versie<=$3',[gebruiker,a.gebeurtenis,a.versie]);
   if(a.wat==='bewaar')await c.query('INSERT INTO nz_gebeurtenis_bewaard(gebruiker,gebeurtenis) VALUES($1,$2) ON CONFLICT DO NOTHING',[gebruiker,a.gebeurtenis]);
   if(a.wat==='verwijder')await c.query('DELETE FROM nz_gebeurtenis_bewaard WHERE gebruiker=$1 AND gebeurtenis=$2',[gebruiker,a.gebeurtenis]);
   afgehandeld.push({id:a.id,status:'klaar'});
  }
  await c.query('COMMIT');return afgehandeld;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
