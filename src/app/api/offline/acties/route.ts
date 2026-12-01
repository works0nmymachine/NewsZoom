import { huidigeGebruiker } from '@/lib/sessie';
import { pool } from '@/lib/db';
import { valideerOfflineActies, synchroniseerActies } from '@/lib/offline-acties.mjs';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 const origin=new URL(process.env.APP_URL??request.url).origin;
 if(request.headers.get('origin')!==origin||!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'Ongeldige herkomst'},{status:403,headers});
 const g=await huidigeGebruiker();
 if(!g)return Response.json({error:'Niet ingelogd'},{status:401,headers});
 const tekst=await request.text();
 if(tekst.length>50000)return Response.json({error:'Te groot'},{status:413,headers});
 let data;try{data=valideerOfflineActies(JSON.parse(tekst));}catch{data=null;}
 if(!data)return Response.json({error:'Ongeldige acties'},{status:400,headers});
 if(data.gebruiker!==g.id)return Response.json({error:'Ander account'},{status:409,headers});
 return Response.json({afgehandeld:await synchroniseerActies(pool(),g.id,data.acties)},{headers});
}
