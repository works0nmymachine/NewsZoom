import {createHash} from 'node:crypto';
const norm=s=>String(s??'').normalize('NFC').replace(/\s+/g,' ').trim();
export function financeInhoudHash(items){
 const regels=[...new Set(items.map(a=>JSON.stringify([norm(a.titel),norm(a.samenvatting)])))].sort();
 return createHash('sha256').update(JSON.stringify(regels)).digest('hex');
}
