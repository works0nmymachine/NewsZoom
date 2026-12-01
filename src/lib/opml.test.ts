import {describe,expect,it} from 'vitest';
import {leesOpml,schrijfOpml,publiekeFeedUrl} from './opml.mjs';
describe('OPML',()=>{
 it('leest geneste feeds en dedupliceert',()=>expect(leesOpml('<opml version="2.0"><body><outline text="Nieuws"><outline title="A" xmlUrl="https://a.example/rss"/><outline xmlUrl="https://a.example/rss"/></outline></body></opml>')).toEqual([{naam:'A',url:'https://a.example/rss'}]));
 it('weigert DTD en geheime feedlinks',()=>{expect(()=>leesOpml('<!DOCTYPE opml><opml><body/></opml>')).toThrow();expect(publiekeFeedUrl('https://x.example/rss?token=secret')).toBeNull();expect(publiekeFeedUrl('file:///etc/passwd')).toBeNull();});
 it('exporteert veilige XML met escaping',()=>expect(leesOpml(schrijfOpml([{naam:'A & B',feed_url:'https://a.example/rss?a=1&b=2'}]))[0]).toEqual({naam:'A & B',url:'https://a.example/rss?a=1&b=2'}));
});
