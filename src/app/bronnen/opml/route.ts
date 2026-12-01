import {vereisBeheerder} from '@/lib/sessie';
import {pool} from '@/lib/db';
import {schrijfOpml} from '@/lib/opml.mjs';
export async function GET(){
 await vereisBeheerder();
 const {rows}=await pool().query(`SELECT b.naam,b.feed_url FROM nz_feedbronnen b JOIN nz_uitgevers u ON u.id=b.uitgever_id AND u.status='goedgekeurd' WHERE b.actief AND b.connector='rss' ORDER BY b.naam`);
 return new Response(schrijfOpml(rows),{headers:{'content-type':'application/xml; charset=utf-8','content-disposition':'attachment; filename="newszoom-feeds.opml"','cache-control':'private, no-store'}});
}
