import {describe,expect,it} from 'vitest';
import {besteGebeurtenis,bronregels,gelijkenis,nieuweBronregels,vectorGelijkenis,bouwIdf} from './news-engine.mjs';
const a=(titel:string,gepubliceerd='2026-11-30T12:00:00Z')=>({titel,gepubliceerd,samenvatting:''});
describe('News Engine',()=>{
 it('herkent beperkte Nederlands-Engelse synoniemen',()=>expect(gelijkenis(a('ECB verlaagt rente'),a('European Central Bank cuts interest rates'))).toBeGreaterThanOrEqual(0.64));
 it('scheidt tegengestelde koppen en oude gebeurtenissen',()=>{
  expect(gelijkenis(a('ECB verlaagt rente vandaag'),a('ECB verhoogt rente vandaag'))).toBe(0);
  expect(gelijkenis(a('ECB verlaagt rente'),a('ECB verlaagt rente','2026-11-25T12:00:00Z'))).toBe(0);
 });
 it('maakt IDF en vergelijkt modelvectoren alleen bij dezelfde dimensie',()=>{
  const docs=[a('ECB verlaagt rente'),a('ECB verhoogt rente')];
  expect(bouwIdf(docs).get('verlaagt')!).toBeGreaterThan(bouwIdf(docs).get('ecb')!);
  expect(vectorGelijkenis([1,0],[1,0])).toBe(1);expect(vectorGelijkenis([1],[1,0])).toBe(0);
 });
 it('begrenst clusterleeftijd',()=>expect(besteGebeurtenis(a('ECB verlaagt rente'),[{...a('ECB verlaagt rente'),gebeurtenis:'1',eerste_at:'2026-11-27T12:00:00Z'}])).toBeNull());
 it('selecteert bestaande broninformatie zonder dubbele tekst',()=>{
  const x={id:1,titel:'Kop',samenvatting:'Nieuwe informatie',url:'https://a.example'};
  const r=bronregels([x,{...x,id:2}]);expect(r).toHaveLength(1);
  expect(nieuweBronregels(r,bronregels([{...x,samenvatting:'Andere informatie'}]))).toHaveLength(1);
  expect(nieuweBronregels(r,r)).toEqual([]);
 });
});
