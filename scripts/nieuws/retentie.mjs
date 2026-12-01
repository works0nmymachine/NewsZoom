// Begrens uitsluitend afgeleide gegevens van NewsZoom, niet de gedeelde database.
export async function ruimEngineOp(db){
 const opdrachten=[
  `DELETE FROM nz_offline_acties WHERE (gebruiker,id) IN (SELECT gebruiker,id FROM nz_offline_acties WHERE ontvangen_at<now()-interval '365 days' LIMIT 1000)`,
  `UPDATE nz_feeditems SET embedding=NULL,embedding_model=NULL,embedding_hash=NULL WHERE id IN (SELECT id FROM nz_feeditems WHERE embedding IS NOT NULL AND gepubliceerd<now()-interval '72 hours' LIMIT 1000)`,
  `DELETE FROM nz_gebeurtenis_versies WHERE (gebeurtenis,versie) IN (SELECT v.gebeurtenis,v.versie FROM nz_gebeurtenis_versies v JOIN nz_gebeurtenissen g ON v.gebeurtenis=g.id WHERE true AND v.versie<g.versie-9 AND v.aangemaakt_at<now()-interval '30 days' AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenis_bewaard b WHERE b.gebeurtenis=g.id) LIMIT 1000)`,
  `DELETE FROM nz_bundel_samenvattingen WHERE sleutel IN (SELECT s.sleutel FROM nz_bundel_samenvattingen s WHERE s.aangemaakt_at<now()-interval '90 days' AND s.sleutel LIKE 'g:%' AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenissen g WHERE s.sleutel='g:'||g.id||':'||g.inhoud_hash) LIMIT 1000)`,
  `DELETE FROM nz_gebeurtenissen WHERE id IN (SELECT g.id FROM nz_gebeurtenissen g WHERE g.laatste_at<now()-interval '365 days' AND g.samengevoegd_naar IS NULL AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenis_artikelen m WHERE m.gebeurtenis=g.id) AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenis_bewaard b WHERE b.gebeurtenis=g.id) AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenissen a WHERE a.samengevoegd_naar=g.id) LIMIT 1000)`
 ];
 for(const sql of opdrachten)await db.query(sql);
}
