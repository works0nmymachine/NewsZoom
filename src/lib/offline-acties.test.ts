import {describe,it,expect} from 'vitest';
import {valideerOfflineActies} from './offline-acties.mjs';
const uuid='00000000-0000-4000-8000-000000000001';
describe('Offline acties',()=>{
 it('accepteert alleen begrensde bekende acties',()=>{
  const a={id:uuid,gebeurtenis:'123',versie:2,wat:'gelezen'};
  expect(valideerOfflineActies({gebruiker:uuid,acties:[a]})?.acties).toEqual([a]);
  expect(valideerOfflineActies({gebruiker:uuid,acties:[{...a,wat:'delete'}]})).toBeNull();
  expect(valideerOfflineActies({gebruiker:uuid,acties:[{...a,versie:-1}]})).toBeNull();
  expect(valideerOfflineActies({gebruiker:uuid,acties:Array(101).fill(a)})).toBeNull();
 });
});
