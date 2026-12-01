import {describe,expect,it} from 'vitest';
import {besteGebeurtenis,bronregels,gelijkenis,nieuweBronregels,vectorGelijkenis,bouwIdf,kandidaatIndex,bijnaKopie,vergelijkBronregels} from './news-engine.mjs';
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
 it('beperkt kandidaten en bewaakt cijfers',()=>{
  const x={...a('ECB verlaagt rente 25 basispunten'),gebeurtenis:'1',eerste_at:'2026-11-30T12:00:00Z'};
  const y={...a('Nieuwe tentoonstelling opent Utrecht'),gebeurtenis:'2',eerste_at:x.eerste_at};
  expect(kandidaatIndex([x,y]).zoek(a('ECB verlaagt rente 50 basispunten'))).toEqual([x]);
  expect(gelijkenis(x,a('ECB verlaagt rente 50 basispunten'))).toBe(0);
  const lang='De gemeente heeft vandaag een besluit genomen na uitgebreid overleg met de betrokken partijen. De werkzaamheden beginnen volgende week en duren volgens de planning 25 dagen.';
  expect(bijnaKopie(lang,lang)).toBe(true);
  expect(bijnaKopie(lang,lang.replace('25','50'))).toBe(false);
  expect(vergelijkBronregels([{artikel:'1',sleutel:'oud'}],[{artikel:'1',sleutel:'nieuw'}])[0].soort).toBe('gewijzigde_brontekst');
 });
 it('begrenst clusterleeftijd',()=>expect(besteGebeurtenis(a('ECB verlaagt rente'),[{...a('ECB verlaagt rente'),gebeurtenis:'1',eerste_at:'2026-11-27T12:00:00Z'}])).toBeNull());
 it('selecteert bestaande broninformatie zonder dubbele tekst',()=>{
  const x={id:1,titel:'Kop',samenvatting:'Nieuwe informatie',url:'https://a.example'};
  const r=bronregels([x,{...x,id:2}]);expect(r).toHaveLength(1);
  expect(nieuweBronregels(r,bronregels([{...x,samenvatting:'Andere informatie'}]))).toHaveLength(1);
  expect(nieuweBronregels(r,r)).toEqual([]);
 });
});
