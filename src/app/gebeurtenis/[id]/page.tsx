import {notFound,redirect} from 'next/navigation';
import {pool} from '@/lib/db';
import {vereisGebruiker} from '@/lib/sessie';
export default async function Gebeurtenis({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{k?:string|string[]}>}){
 await vereisGebruiker();
 const [{id},z]=await Promise.all([params,searchParams]);
 if(!/^\d{1,18}$/.test(id))notFound();
 const {rows}=await pool().query(`SELECT f.id FROM nz_gebeurtenis_artikelen m JOIN nz_feeditems f ON f.id=m.artikel JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE m.gebeurtenis=coalesce((SELECT samengevoegd_naar FROM nz_gebeurtenissen WHERE id=$1),$1) ORDER BY f.gepubliceerd DESC,f.id DESC LIMIT 1`,[id]);
 if(!rows[0])notFound();
 const q=new URLSearchParams();
 for(const k of Array.isArray(z.k)?z.k:z.k?[z.k]:[])q.append('k',k);
 redirect('/bericht/feed-'+rows[0].id+(q.size?'?'+q.toString():''));
}
