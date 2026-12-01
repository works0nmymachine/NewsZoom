import {XMLParser,XMLValidator} from 'fast-xml-parser';
const lijst=x=>x==null?[]:Array.isArray(x)?x:[x];
// Alleen gewone publieke feedadressen; geen wachtwoorden of herkenbare geheime queryparameters.
export function publiekeFeedUrl(ruw){
 try{
  const u=new URL(String(ruw??''));
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||[...u.searchParams.keys()].some(k=>/token|secret|password|api.?key|auth|signature/i.test(k)))return null;
  u.hash='';return u.href.length<=500?u.href:null;
 }catch{return null;}
}
export function leesOpml(xml){
 if(typeof xml!=='string'||xml.length>500000||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw new Error('Ongeldig of te groot OPML-bestand');
 const p=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',parseAttributeValue:false,processEntities:true});
 const doc=p.parse(xml);
 if(!doc?.opml?.body)throw new Error('Geen OPML-feedlijst');
 const uit=new Map();
 function bezoek(nodes,diepte=0){
  if(diepte>20)return;
  for(const n of lijst(nodes)){
   if(!n||typeof n!=='object')continue;
   const url=publiekeFeedUrl(n['@_xmlUrl']??n['@_xmlurl']);
   if(url&&!uit.has(url))uit.set(url,{naam:String(n['@_title']??n['@_text']??new URL(url).hostname).slice(0,200),url});
   if(uit.size>=200)return;
   bezoek(n.outline,diepte+1);
   if(uit.size>=200)return;
  }
 }
 bezoek(doc.opml.body.outline);
 return [...uit.values()];
}
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,'&apos;');
export function schrijfOpml(bronnen){
 return '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>NewsZoom</title></head><body>\n'+bronnen.flatMap(b=>{
  const u=publiekeFeedUrl(b.feed_url??b.url);return u?['<outline type="rss" text="'+esc(b.naam)+'" title="'+esc(b.naam)+'" xmlUrl="'+esc(u)+'"/>']:[];
 }).join('\n')+'\n</body></opml>';
}
