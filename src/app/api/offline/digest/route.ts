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
 const lijst=(items:typeof inhoud.items)=>kaarten(items,regels,nu,opties).slice(0,30).map(k=>({titel:k.item.titel,tekst:String(k.item.samenvatting??'').slice(0,350),bron:inhoud.bronnen.get(k.item.bron)?.naam??k.item.bron,tijd:k.item.gepubliceerd}));
 const {rows}=await pool().query(`SELECT m.gebeurtenis,f.titel,f.samenvatting,u.naam AS bron,f.gepubliceerd AS tijd FROM nz_gebeurtenis_bewaard b
 JOIN nz_gebeurtenissen e ON e.id=b.gebeurtenis JOIN nz_gebeurtenis_artikelen m ON m.gebeurtenis=coalesce(e.samengevoegd_naar,e.id)
 JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
 WHERE b.gebruiker=$1 ORDER BY f.gepubliceerd DESC LIMIT 50`,[g.id]);
 const bewaard=[...new Map(rows.map(r=>[String(r.gebeurtenis),r])).values()].slice(0,30).map(r=>({titel:r.titel,tekst:String(r.samenvatting??'').slice(0,350),bron:r.bron,tijd:r.tijd}));
 return Response.json({gebruiker:g.id,bijgewerkt:nu.toISOString(),secties:[
 {naam:'Vandaag',items:lijst(inhoud.items.filter(i=>+new Date(i.gepubliceerd)>+nu-36*3600000))},
 {naam:'Gevolgd',items:lijst(inhoud.items.filter(i=>gevolgd(i,regels)||profiel.verhaallijnen.has(i.id)))},
 {naam:'Bewaard',items:bewaard}]},{headers});
}
