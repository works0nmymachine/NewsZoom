import Link from 'next/link';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
export default async function Bewaard(){
 const g=await vereisGebruiker();
 const {rows}=await pool().query(`SELECT DISTINCT ON (b.gebeurtenis) b.gebeurtenis,b.bewaard_at,f.titel,f.gepubliceerd
 FROM nz_gebeurtenis_bewaard b JOIN nz_gebeurtenissen e ON e.id=b.gebeurtenis JOIN nz_gebeurtenis_artikelen m ON m.gebeurtenis=coalesce(e.samengevoegd_naar,e.id)
 JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd'
 WHERE b.gebruiker=$1 ORDER BY b.gebeurtenis,f.gepubliceerd DESC`,[g.id]);
 rows.sort((a,b)=>+new Date(b.bewaard_at)-+new Date(a.bewaard_at));
 return <main className="pagina"><Kop titel="Bewaard" terug="/mijn-nieuws"/>{!rows.length&&<p className="leeg">Nog geen gebeurtenissen bewaard.</p>}{rows.map(r=><article className="kaart" key={r.gebeurtenis}><Link href={'/gebeurtenis/'+r.gebeurtenis}>{r.titel}</Link><p className="zacht">{wanneer(new Date(r.gepubliceerd).toISOString())}</p></article>)}</main>;
}
