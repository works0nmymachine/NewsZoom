import { describe, expect, it } from 'vitest';
import { binnenBuiten, evenementCategorie, familievriendelijk, tagsVan } from '../../scripts/connectors/categorie.mjs';
import { CONNECTOREN } from '../../scripts/connectors/index.mjs';
import { meldingenUitGtfs } from '../../scripts/connectors/gtfsrt.mjs';
import { amsterdamIso, evenementUitTicketmaster, filmsUitLab111, ticketmaster } from '../../scripts/connectors/podia.mjs';
import { richtingUitTekst, toelichtingVan, zonderContact } from '../../scripts/connectors/verkeer-tekst.mjs';
import { voorstellingenVan } from './voorstellingen';

// Kleine protobuf-schrijver, alleen voor deze test.
const varint = (n: number): number[] => (n < 128 ? [n] : [(n % 128) + 128, ...varint(Math.floor(n / 128))]);
const veld = (nr: number, v: number | string | number[]): number[] => typeof v === 'number' ? [...varint(nr * 8), ...varint(v)]
  : (() => { const b = typeof v === 'string' ? [...Buffer.from(v)] : v; return [...varint(nr * 8 + 2), ...varint(b.length), ...b]; })();
const tekst = (nr: number, t: string) => veld(nr, veld(1, veld(1, t)));
const melding = (id: string, kop: string, uitleg: string, van: number, tot: number) => veld(2, [...veld(1, id), ...veld(5, [...veld(1, [...veld(1, van), ...veld(2, tot)]), ...tekst(10, kop), ...tekst(11, uitleg)])]);
const nu = new Date('2026-12-25T12:00:00Z');
const s = nu.getTime() / 1000;

describe('OV-storingen (GTFS-Realtime)', () => {
  const feed = Buffer.from([...veld(1, veld(1, '2.0')),
    ...melding('KV15:GVB:1', 'x', 'Tram 1 rijdt om vanaf halte Leidseplein. Details: gvb.nl -- Tram 1 is diverted.', s - 60, s + 3600),
    ...melding('KV15:GVB:2', 'x', 'Tram 1 rijdt om vanaf halte Leidseplein. Details: gvb.nl', s - 60, s + 3600), // dubbel
    ...melding('KV15:GVB:3', 'x', 'Bus 22 stopt niet bij deze halte.', s - 60, s + 3600), // noemt geen halte
    ...melding('KV15:ARR:4', 'x', 'Bus 5 rijdt niet.', s - 60, s + 3600), // vervoerder niet gekozen
    ...melding('KV15:GVB:5', 'x', 'Bus 36 rijdt om.', s - 7200, s - 3600), // voorbij
    ...melding('I+:6', 'Koffie/thee Delft', 'Gratis koffie.', s - 60, s + 3600),
    ...melding('I+:7', 'Amsterdam - Haarlem', 'Door werkzaamheden: tussen Haarlem en Amsterdam Centraal rijden er bussen.', s + 86400, s + 172800)]);
  it('houdt leesbare, komende meldingen van de gekozen vervoerders over', () => {
    const { items, onplaatsbaar } = meldingenUitGtfs(feed, { nu });
    expect(items.map((i) => [i.type, i.titel, i.beheerder, i.plaats, i.ernst])).toEqual([
      ['tram', 'Tram 1 rijdt om vanaf halte Leidseplein', 'GVB', 'Amsterdam', 'laag'],
      ['trein', 'Amsterdam - Haarlem', 'Treinen', 'Amsterdam', 'middel'],
    ]);
    expect(onplaatsbaar).toBe(1);
  });
  it('weigert iets anders dan GTFS-Realtime', () => {
    expect(() => meldingenUitGtfs(Buffer.from('<html>geen feed</html>'), { nu })).toThrow();
  });
});

describe('toelichting bij wegmeldingen', () => {
  const ruw = 'Prins Florispad Badhoevedorp Reconstructie (638234) · Weg dicht in beide richtingen · Contactinformatie: A. Voorbeeld, Bedrijf, a.voorbeeld@bedrijf.nl · Beperking 1 · Omleiding S · Eerste alinea.\n\nTweede alinea.';
  it('zet gevolgen apart en laat contactgegevens en interne codes weg', () => {
    expect(toelichtingVan(ruw)).toEqual({ werk: 'Prins Florispad Badhoevedorp Reconstructie', gevolgen: ['Weg dicht in beide richtingen'], uitleg: ['Eerste alinea.', 'Tweede alinea.'] });
    expect(zonderContact(ruw)).not.toMatch(/Voorbeeld|@/);
    expect(zonderContact('Bel 06-12345678 voor vragen')).toBe('Bel voor vragen');
    expect(zonderContact('van 22 oktober 2026 tot 1 december 2026 (31157868)')).toBe('van 22 oktober 2026 tot 1 december 2026 (31157868)');
  });
  it('haalt de richting uit de tekst', () => {
    expect(richtingUitTekst('Weg dicht in beide richtingen')).toEqual({ soort: 'beide', naar: null });
    expect(richtingUitTekst('De Botlekbrug richting Rotterdam is gestremd')).toEqual({ soort: 'een', naar: 'Rotterdam' });
    expect(richtingUitTekst('Weg dicht in een richting')).toEqual({ soort: 'een', naar: null });
    expect(richtingUitTekst('route richting bouwproject Zuidoostrand')).toBeNull();
  });
});

describe('LAB111 en Ticketmaster', () => {
  it('rekent Amsterdamse tijd om, zomer en winter', () => {
    expect(amsterdamIso('2027-02-10', '21:00')).toBe('2027-02-10T20:00:00.000Z');
    expect(amsterdamIso('2027-07-10', '21:00')).toBe('2027-07-10T19:00:00.000Z');
    expect(amsterdamIso('fout', '21:00')).toBeNull();
  });
  it('leest films met komende voorstellingen en slaat films zonder over', () => {
    const show = (dag: string) => `<showtime><day>${dag}</day><time>21:00</time><bookinglink>https://tickets.example/1</bookinglink><screen>LAB 1</screen></showtime>`;
    const xml = `<schedule><film><id>7</id><title>Alien &amp; Aliens</title><genre>Horror, Sciencefiction</genre><director>R. Scott</director><length>120 minuten</length><starring>Een schip.</starring><cinema name="LAB111">${show('2026-12-01')}${show('2026-12-27')}</cinema></film><film><id>8</id><title>Oud</title><cinema name="LAB111">${show('2026-12-01')}</cinema></film></schedule>`;
    const films = filmsUitLab111(xml, nu);
    expect(films).toHaveLength(1);
    expect(films[0]).toMatchObject({ extern_id: 'lab111:7', titel: 'Alien & Aliens', categorie: 'voorstelling', start: '2026-12-27T20:00:00.000Z' });
    expect(voorstellingenVan(films[0].extra, nu)).toHaveLength(1);
    expect(voorstellingenVan({}, nu)).toBeNull();
  });
  it('zet een Ticketmaster-evenement om en lekt de sleutel niet in fouten', async () => {
    expect(evenementUitTicketmaster({ id: 'a', name: 'Concert X', url: 'https://www.ticketmaster.nl/x', dates: { start: { dateTime: '2027-01-05T19:00:00Z' }, status: { code: 'onsale' } },
      classifications: [{ segment: { name: 'Music' }, genre: { name: 'Rock' } }], priceRanges: [{ min: 35, currency: 'EUR' }], _embedded: { venues: [{ name: 'AFAS Live', city: { name: 'Amsterdam' }, location: { latitude: '52.31', longitude: '4.94' } }] } }))
      .toMatchObject({ categorie: 'livemuziek', locatie: 'AFAS Live', plaats: 'Amsterdam', lat: 52.31, start: '2027-01-05T19:00:00.000Z', status: 'gepland' });
    const ctx = { env: { TICKETMASTER_API_KEY: 'geheim123' }, nu, ophalen: async () => ({ status: 401, body: '' }) };
    await expect(ticketmaster.haal({}, ctx)).rejects.toThrow(/^(?!.*geheim123).*TICKETMASTER_API_KEY/);
    await expect(ticketmaster.haal({}, { env: {}, ophalen: ctx.ophalen })).rejects.toThrow('ontbreekt');
  });
  it('leest een agenda uit een Next.js-pagina (App Router), met einddag inbegrepen', async () => {
    const rsc = '1:["x"]\n2:{"props":{"agenda":[{"id":"A1","title":"Winterfeest [groot]","short_description":"Schaatsen","start_date":1797494400,"end_date":1798844400}]}}';
    const body = `<script>self.__next_f.push([1,${JSON.stringify(rsc.slice(0, 40))}])</script><script>self.__next_f.push([1,${JSON.stringify(rsc.slice(40))}])</script>`;
    const { items } = await CONNECTOREN.json.haal({ url: 'https://x.example/agenda', html: true, items: 'agenda', locatie: 'RAI', velden: { beschrijving: 'short_description' } }, { ophalen: async () => ({ status: 200, body, url: 'https://x.example/agenda', headers: {} }) });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ titel: 'Winterfeest [groot]', start: '2026-12-17T08:00:00.000Z', eind: '2027-01-02T22:59:00.000Z', hele_dag: false, locatie: 'RAI' });
  });
  it('zet clubnachten bij livemuziek en leest tags uit tekst en objecten', () => {
    expect(tagsVan(['Techno', { name: 'Clubnacht' }, '', null, 'Techno'])).toEqual(['Techno', 'Clubnacht']);
    expect(evenementCategorie('Vault Sessions Techno Clubnacht')).toBe('livemuziek');
    expect(evenementCategorie('Besloten bijeenkomst')).toBe('overig');
  });
  it('noemt iets pas voor het gezin als dat er staat', () => {
    expect(familievriendelijk('Yi Yi volgt drie generaties van één familie')).toBeNull();
    expect(familievriendelijk('Kindervoorstelling voor de hele familie')).toBe(true);
    expect(familievriendelijk('Winterpret voor jong en oud')).toBe(true);
  });
  it('zegt alleen binnen of buiten als het duidelijk is', () => {
    expect(binnenBuiten({ titel: 'Openluchtconcert in het Vondelpark' })).toBe(false);
    expect(binnenBuiten({ titel: 'Schilders', categorie: 'expositie' })).toBe(true);
    expect(binnenBuiten({ titel: 'Nieuwjaarsfeest' })).toBeNull();
  });
});
