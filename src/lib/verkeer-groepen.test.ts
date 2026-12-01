import {describe,it,expect} from 'vitest';
import {groepeerVerkeer,isOv,wegNummers} from './verkeer-groepen.mjs';
const m=(id:number,extra:Record<string,unknown>={})=>({id,bron:'ndw',type:'afsluiting',status:'gepland',titel:'Wegafsluiting',beschrijving:'De A10 richting Utrecht is afgesloten tussen de aansluitingen.',wegen:[],start:'2026-12-01T22:00:00Z',eind:'2026-12-02T05:00:00Z',lat:52.36,lon:4.9,adres:null,plaats:'Amsterdam',...extra});
describe('Bereikbaarheid',()=>{
 it('herkent weg uit bestaande tekst en adres',()=>expect(wegNummers('A 10','N200, Amsterdam','A10')).toEqual(['A10','N200']));
 it('groepeert dubbele meldingen van dezelfde bron',()=>{const r=groepeerVerkeer([m(1),m(2,{lat:52.361})]);expect(r).toHaveLength(1);expect(r[0].meldingen).toBe(2);expect(r[0].wegen).toEqual(['A10']);});
 it('houdt verschillende richting, weg, periode en status gescheiden',()=>{expect(groepeerVerkeer([m(1),m(2,{beschrijving:'De A10 richting Zaandam is afgesloten tussen de aansluitingen.'}),m(3,{beschrijving:'De A4 richting Utrecht is afgesloten tussen de aansluitingen.'}),m(4,{start:'2026-12-02T22:00:00Z'}),m(5,{status:'actief'})])).toHaveLength(5);});
 it('voegt onbekende locaties niet zomaar samen',()=>expect(groepeerVerkeer([m(1,{beschrijving:'Weg afgesloten',lat:null,lon:null}),m(2,{beschrijving:'Weg afgesloten',lat:null,lon:null})])).toHaveLength(2));
 it('groepeert kleine tekstverschillen alleen bij passende locatie en richting',()=>{
  const beschrijving='De A10 richting Utrecht is afgesloten tussen de aansluitingen vanwege geplande werkzaamheden.';
  const a=m(1,{beschrijving}); const b=m(2,{beschrijving:beschrijving+' Verkeer omgeleid.'});
  expect(groepeerVerkeer([a,b])).toHaveLength(1);
  expect(groepeerVerkeer([a,{...b,lat:53}])).toHaveLength(2);
 });
 it('OV is afzonderlijk',()=>{expect(isOv(m(1,{type:'trein'}))).toBe(true);expect(isOv(m(1))).toBe(false);});
});
