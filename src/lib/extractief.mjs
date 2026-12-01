import {normaliseer,tokens} from './news-engine.mjs';
const schoon=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const claim=s=>String(s).match(/\b(?:\d+(?:[.,]\d+)?|niet|geen|not|no|zonder|without)\b/gi)?.map(x=>x.toLowerCase()).sort().join('|')??'';
function overlap(a,b){const x=new Set(tokens(a)),y=new Set(tokens(b));return [...x].filter(w=>y.has(w)).length/Math.max(1,x.size+y.size-[...x].filter(w=>y.has(w)).length);}
export function extractieveSamenvatting(artikelen,naamVan,max=3){
 const opties=[];
 for(const a of artikelen){
  const bron=naamVan(a),kop=schoon(a.titel);
  for(const [positie,tekst] of schoon(a.samenvatting).slice(0,800).split(/(?<=[.!?])\s+/u).entries()){
   if(tekst.length<25||tekst.length>350)continue;
   opties.push({bron,tekst,score:overlap(tekst,kop)+0.25/(positie+1),sleutel:normaliseer(tekst)});
  }
 }
 const uit=[],gezien=new Set();
 while(uit.length<max&&opties.length){
  opties.sort((a,b)=>(b.score-(gezien.has(b.bron)?0.35:0))-(a.score-(gezien.has(a.bron)?0.35:0)));
  const x=opties.shift();
  if(uit.some(y=>x.sleutel===normaliseer(y.tekst)||(claim(x.tekst)===claim(y.tekst)&&overlap(x.tekst,y.tekst)>=0.8)))continue;
  uit.push({bron:x.bron,tekst:x.tekst});gezien.add(x.bron);
 }
 return uit;
}
