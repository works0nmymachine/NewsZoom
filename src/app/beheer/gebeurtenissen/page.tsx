import Link from 'next/link';
import {Kop} from '@/components/kop';
import {pool} from '@/lib/db';
import {vereisBeheerder} from '@/lib/sessie';
import {artikelSplitsen,gebeurtenisSamenvoegen} from './acties';
type Groep={id:string;titel:string;versie:number;artikelen:{id:string;titel:string;bron:string}[]};
export default async function GebeurtenissenBeheer({searchParams}:{searchParams:Promise<{opgeslagen?:string}>}){
 await vereisBeheerder();
 const z=await searchParams;
 const {rows}=await pool().query<Groep>(`SELECT g.id,g.titel,g.versie,jsonb_agg(jsonb_build_object('id',f.id::text,'titel',f.titel,'bron',u.naam) ORDER BY f.gepubliceerd DESC) AS artikelen
 FROM nz_gebeurtenissen g JOIN nz_gebeurtenis_artikelen m ON m.gebeurtenis=g.id JOIN nz_feeditems f ON f.id=m.artikel
 JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' WHERE g.samengevoegd_naar IS NULL AND g.laatste_at>now()-interval '7 days'
 GROUP BY g.id ORDER BY g.laatste_at DESC LIMIT 100`);
 return <main className="pagina"><Kop titel="Gebeurtenissen" terug="/beheer"/>{z.opgeslagen&&<p className="gelukt" role="status">Opgeslagen. De worker vernieuwt de inhoudsversies.</p>}
 <section className="sectie blok"><h2>Samenvoegen</h2><p className="zacht">Verbind alleen artikelen over hetzelfde concrete nieuwsfeit. Oude links verwijzen daarna naar het doel.</p>
 <form action={gebeurtenisSamenvoegen} className="formulier"><label>Verplaats gebeurtenis<select name="bron" required><option value="">Kies…</option>{rows.map(g=><option key={g.id} value={g.id}>{g.id}: {g.titel}</option>)}</select></label>
 <label>Naar gebeurtenis<select name="doel" required><option value="">Kies…</option>{rows.map(g=><option key={g.id} value={g.id}>{g.id}: {g.titel}</option>)}</select></label><button className="knop knop-klein">Samenvoegen</button></form></section>
 <section className="sectie"><h2>Recente gebeurtenissen</h2>{rows.map(g=><details key={g.id} className="blok"><summary>{g.titel} · {g.artikelen.length} artikelen</summary><p><Link href={'/gebeurtenis/'+g.id}>Open nieuwsfeit</Link> · versie {g.versie} · ID {g.id}</p><ul className="compact-lijst">{g.artikelen.map(a=><li key={a.id}>{a.bron}: {a.titel}{g.artikelen.length>1&&<form action={artikelSplitsen}><input type="hidden" name="artikel" value={a.id}/><button className="chip">Maak aparte gebeurtenis</button></form>}</li>)}</ul></details>)}</section></main>;
}
