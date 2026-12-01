import { huidigeGebruiker } from '@/lib/sessie';
import { paginaContext } from '@/lib/pagina';
import { kaarten } from '@/lib/selectie';
import { gevolgd } from '@/lib/filters';
import { pool } from '@/lib/db';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(){
 const g=await huidigeGebruiker();
 if(!g)return Response.json({error:'Niet ingelogd'},{status:401,headers});
 const {inhoud,regels,opties,profiel}=await paginaContext();
 const nu=new Date();
 const [lees,bewaarde]=await Promise.all([pool().query('SELECT gebeurtenis,versie FROM nz_gebeurtenis_leesstatus WHERE gebruiker=$1',[g.id]),pool().query('SELECT gebeurtenis FROM nz_gebeurtenis_bewaard WHERE gebruiker=$1',[g.id])]);
 const gelezen=new Map(lees.rows.map(r=>[String(r.gebeurtenis),Number(r.versie)]));
 const opgeslagen=new Set(bewaarde.rows.map(r=>String(r.gebeurtenis)));
 const lijst=(items:typeof inhoud.items)=>kaarten(items,regels,nu,opties).slice(0,30).map(k=>({gebeurtenis:k.item.gebeurtenis??null,versie:k.item.gebeurtenisVersie??0,gelezen:(gelezen.get(k.item.gebeurtenis??'')??-1)>=(k.item.gebeurtenisVersie??0),bewaard:opgeslagen.has(k.item.gebeurtenis??''),titel:k.item.titel,tekst:String(k.item.samenvatting??'').slice(0,350),bron:k.item.uitgever??inhoud.bronnen.get(k.item.bron)?.naam??k.item.bron,tijd:k.item.gepubliceerd}));
 const {rows}=await pool().query(`SELECT * FROM (SELECT DISTINCT ON (m.gebeurtenis) m.gebeurtenis,g.versie,f.titel,f.samenvatting,u.naam AS bron,f.gepubliceerd AS tijd FROM nz_gebeurtenis_bewaard b
 JOIN nz_gebeurtenissen e ON e.id=b.gebeurtenis JOIN nz_gebeurtenis_artikelen m ON m.gebeurtenis=coalesce(e.samengevoegd_naar,e.id) JOIN nz_gebeurtenissen g ON g.id=m.gebeurtenis
 JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
 WHERE b.gebruiker=$1 ORDER BY m.gebeurtenis,f.gepubliceerd DESC,f.id DESC) uniek ORDER BY tijd DESC LIMIT 30`,[g.id]);
 const bewaard=rows.map(r=>({gebeurtenis:String(r.gebeurtenis),versie:r.versie,gelezen:(gelezen.get(String(r.gebeurtenis))??-1)>=r.versie,bewaard:true,titel:r.titel,tekst:String(r.samenvatting??'').slice(0,350),bron:r.bron,tijd:r.tijd}));
 const financieel=(await pool().query(`SELECT n.naam,n.bijgewerkt_at,n.samenvatting,coalesce((SELECT jsonb_agg(jsonb_build_object('titel',f.titel,'tekst',left(f.samenvatting,350),'bron',u.naam,'tijd',f.gepubliceerd) ORDER BY f.gepubliceerd DESC) FROM nz_feeditems f JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE f.id=ANY(n.artikelen)),'[]') AS items FROM nz_finance_nieuws n WHERE n.sleutel='algemeen:algemeen' OR EXISTS(SELECT 1 FROM nz_finance_interesses i WHERE i.gebruiker=$1 AND i.sleutel=n.sleutel) ORDER BY (n.sleutel='algemeen:algemeen') DESC,n.bijgewerkt_at DESC LIMIT 12`,[g.id])).rows;
 return Response.json({gebruiker:g.id,bijgewerkt:nu.toISOString(),secties:[
 {naam:'Vandaag',items:lijst(inhoud.items.filter(i=>+new Date(i.gepubliceerd)>+nu-36*3600000))},
 {naam:'Gevolgd',items:lijst(inhoud.items.filter(i=>gevolgd(i,regels)||profiel.verhaallijnen.has(i.id)))},
 {naam:'Bewaard',items:bewaard},...financieel.map(f=>({naam:'Finance · '+f.naam,items:f.items.slice(0,8),bijgewerkt:f.bijgewerkt_at}))]},{headers});
}
