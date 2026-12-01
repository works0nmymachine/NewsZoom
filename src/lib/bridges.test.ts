import {describe,it,expect} from 'vitest';
import {bridgeConfig,hubRoutes,bridgeRoutes} from '../../scripts/bronnen/bridges.mjs';
describe('Bridge discovery',()=>{
 it('accepteert uitsluitend ingestelde https services zonder secrets',()=>expect(bridgeConfig({NZ_RSSHUB_URL:'https://feeds.example/',NZ_RSSBRIDGE_URL:'https://user:pass@bridge.example'})).toEqual({hub:'https://feeds.example',bridge:null}));
 it('stelt alleen routes zonder parameters voor',()=>expect(hubRoutes({data:{bbc:{routes:['/bbc/news','/bbc/:id','https://evil.example']}}},'https://feeds.example','bbc')).toEqual([{naam:'RSSHub /bbc/news',url:'https://feeds.example/bbc/news'}]));
 it('neemt alleen actieve parameterloze bridges op',()=>{
 const r=bridgeRoutes({bridges:{BBC:{status:'active',name:'BBC News',parameters:[]},BBC2:{status:'inactive',name:'BBC'},BBC3:{status:'active',parameters:{x:{}}}}},'https://bridge.example','bbc');
 expect(r).toHaveLength(1);expect(r[0].url).toContain('bridge=BBC');
 });
});
