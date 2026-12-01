import {describe,it,expect} from 'vitest';
import {financeInhoudHash} from './finance-inhoud.mjs';
describe('Finance inhoudscache',()=>{
 it('hergebruikt bij identieke kopieën en andere volgorde, maar niet bij correcties',()=>{
  const a={id:1,titel:'ECB',samenvatting:'Rente 2 procent'}, b={id:2,titel:'ASML',samenvatting:'Nieuwe orders'};
  expect(financeInhoudHash([a,b])).toBe(financeInhoudHash([b,{...a,id:9},a]));
  expect(financeInhoudHash([a,b])).not.toBe(financeInhoudHash([{...a,samenvatting:'Rente 3 procent'},b]));
 });
});
