import {describe,it,expect} from 'vitest';
import {extractieveSamenvatting} from './extractief.mjs';
describe('Extractieve samenvatting',()=>{
 it('gebruikt uitsluitend bronzinnen en behoudt tegenstrijdige cijfers',()=>{
  const a=[{titel:'Rente',bron:'A',samenvatting:'De centrale bank verlaagt de rente met 25 basispunten.'},{titel:'Rente',bron:'B',samenvatting:'De centrale bank verlaagt de rente met 50 basispunten.'},{titel:'Rente',bron:'C',samenvatting:'De centrale bank verlaagt de rente met 25 basispunten.'}];
  const r=extractieveSamenvatting(a,(i:{bron:string})=>i.bron);
  expect(r).toHaveLength(2);expect(r.every(x=>a.some(i=>i.bron===x.bron&&i.samenvatting===x.tekst))).toBe(true);
 });
});
