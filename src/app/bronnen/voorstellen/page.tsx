import Link from 'next/link';
import { suggestieBesluit, suggestieToevoegen, suggestiesZoeken, bridgeZoeken } from '@/app/acties-bronnen';
import { Kop } from '@/components/kop';
import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { registerSuggesties } from '../../../../scripts/bronnen/suggesties.mjs';

export const metadata = { title: 'Bronnen zoeken · NewsZoom' };

const TYPES = [['evenementen', 'Uitgaan'], ['films', 'Films'], ['verkeer', 'Bereikbaarheid'], ['nieuws', 'Nieuws']] as const;
type Suggestie = {
  id: number; naam: string; url: string; waarom: string; herkomst: 'register' | 'ai' | 'opml' | 'bridge'; status: string; gevonden_at: Date;
  test: { status?: string; aantal?: number; voorbeelden?: string[]; oordeel?: string | null; aanbieders?: string[]; fout?: string | null };
};

function stand(s: Suggestie): { tekst: string; goed: boolean } {
  const t = s.test;
  if (t.status === 'bekend') return { tekst: `Bekende bron${t.aanbieders?.length ? ` (via ${t.aanbieders.join(', ')})` : ''}; wordt getest als je toevoegt`, goed: true };
  if (t.status === 'werkt') return { tekst: `Werkt · ${t.aantal ?? 0} items${t.oordeel === 'verouderd' ? ' · verouderd' : t.oordeel === 'onvolledig' ? ' · onvolledig' : ''}`, goed: t.oordeel !== 'verouderd' };
  if (t.status === 'leeg') return { tekst: 'Werkt, maar nu leeg', goed: false };
  if (t.status === 'geen-koppeling') return { tekst: 'Geen bruikbare koppeling gevonden (vraagt een eigen adapter)', goed: false };
  if (t.status === 'key-nodig') return { tekst: 'Vraagt een sleutel op de server', goed: false };
  return { tekst: `Werkt niet${t.fout ? `: ${t.fout}` : ''}`, goed: false };
}

/**
 * Bronnen zoeken die je nog niet hebt: bekende bronnen uit het register en, op verzoek, wat AI op het web vindt.
 * Alles is getest voor het hier staat; toevoegen gaat via het gewone scherm met expliciet opslaan.
 */
export default async function Voorstellen({ searchParams }: { searchParams: Promise<{ type?: string; gezocht?: string; opml?: string; bridge?:string; bridgefout?:string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const type = TYPES.some(([k]) => k === z.type) ? z.type! : 'evenementen';
  await registerSuggesties(pool(), type).catch(() => 0);
  const [rijen, taak] = await Promise.all([
    pool().query(`SELECT * FROM nz_bronsuggesties WHERE inhoudtype = $1 ORDER BY status, herkomst DESC, gevonden_at DESC`, [type]).then((r) => r.rows as Suggestie[]),
    pool().query(`SELECT status, fout, aangemaakt_at, uitvoer FROM nz_ai_taken WHERE taak = 'onderzoek' AND sleutel LIKE $1 ORDER BY aangemaakt_at DESC LIMIT 1`, [`bronsuggesties:${type}:%`]).then((r) => r.rows[0]),
  ]);
  const nieuw = rijen.filter((s) => s.status === 'nieuw');
  const bruikbaar = nieuw.filter((s) => stand(s).goed);
  const rest = nieuw.filter((s) => !stand(s).goed);
  const toegevoegd = rijen.filter((s) => s.status === 'toegevoegd');
  const afgewezen = rijen.filter((s) => s.status === 'afgewezen');
  const bezig = taak && (taak.status === 'wachtend' || taak.status === 'bezig');
  const naam = TYPES.find(([k]) => k === type)![1];
  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="10" />}
      <Kop titel="Bronnen zoeken" sub={`Voor ${naam}: bronnen die je nog niet hebt`} pad={[{ naam: 'Bronnen', href: '/bronnen' }, { naam: 'Bron toevoegen', href: `/bronnen/nieuw?soort=${type}` }]} />
      <nav className="segmenten segmenten-klein" aria-label="Onderdeel">
        {TYPES.map(([k, n]) => <Link key={k} href={`/bronnen/voorstellen?type=${k}`} aria-current={k === type ? 'page' : undefined}>{n}</Link>)}
      </nav>

      <section className="sectie">
        {type==='nieuws' && g.rol==='beheerder' && <details className="blok"><summary>Zoek via RSSHub / RSS-Bridge</summary>{(process.env.NZ_RSSHUB_URL||process.env.NZ_RSSBRIDGE_URL)?<form action={bridgeZoeken} className="formulier"><label>Naam of namespace<input name="zoek" required maxLength={40} placeholder="bbc"/></label><button className="chip">Zoek en test feeds</button></form>:<p className="zacht">Stel eerst een eigen publieke HTTPS-feedservice in op de server.</p>}{z.bridge && <p className="zacht">{z.bridge==='fout'?'Zoekopdracht mislukt':z.bridge+' nieuwe voorstellen'}{z.bridgefout?' · een catalogus kon niet worden opgehaald':''}</p>}</details>}
        {z.opml !== undefined && <p className="gelukt" role="status">{z.opml} nieuwe OPML-voorstellen. Test en keur ze afzonderlijk goed.</p>}
        {g.rol === 'beheerder' ? (
          bezig ? <p className="melding" aria-live="polite">AI zoekt op het web naar bronnen voor {naam.toLowerCase()}. Wat het vindt, wordt eerst getest. Deze pagina ververst vanzelf.</p>
          : aiBeschikbaar() ? (
            <form action={suggestiesZoeken} className="knoppenrij">
              <input type="hidden" name="type" value={type} />
              <button className="knop knop-klein knop-hoofd">Zoek nieuwe bronnen met AI</button>
              <span className="zacht">Zoekt op het web; kost een paar cent van het AI-budget.</span>
            </form>
          ) : <p className="zacht">Zoeken met AI kan nog niet: er is geen taalmodel ingesteld of de functie Diepgaand onderzoek staat uit.</p>
        ) : <p className="zacht">Een beheerder kan hier met AI naar nieuwe bronnen laten zoeken.</p>}
        {taak?.status === 'mislukt' && <p className="fout">Laatste zoekopdracht mislukt: {taak.fout}</p>}
        {taak?.status === 'klaar' && <p className="zacht">Laatst gezocht {wanneer(new Date(taak.aangemaakt_at).toISOString())}: {taak.uitvoer?.nieuw ?? 0} nieuw, {taak.uitvoer?.werkt ?? 0} werken direct.</p>}
      </section>

      <section className="sectie">
        <h2>Voorstellen ({bruikbaar.length})</h2>
        {bruikbaar.length === 0 && <p className="zacht">Geen nieuwe voorstellen. {g.rol === 'beheerder' ? 'Laat AI zoeken, of voeg zelf een bron toe.' : ''} <Link href="/bronnen/nieuw">Zelf toevoegen</Link></p>}
        {bruikbaar.map((s) => <SuggestieKaart key={s.id} s={s} />)}
      </section>

      {rest.length > 0 && (
        <details className="blok sectie">
          <summary><strong>Gevonden, maar niet direct bruikbaar ({rest.length})</strong></summary>
          {rest.map((s) => <SuggestieKaart key={s.id} s={s} />)}
        </details>
      )}
      {(toegevoegd.length > 0 || afgewezen.length > 0) && (
        <details className="blok sectie">
          <summary><strong>Eerder bekeken ({toegevoegd.length + afgewezen.length})</strong></summary>
          <ul className="compact-lijst">
            {[...toegevoegd, ...afgewezen].map((s) => (
              <li key={s.id} className="artikel-rij">
                <span className="artikel-rij-tekst">{s.naam} <span className="zacht">· {s.status === 'toegevoegd' ? 'toegevoegd' : 'niet interessant'}</span></span>
                <form action={suggestieBesluit}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="wat" value="terug" /><button className="chip chip-zacht">Terugzetten</button></form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}

function SuggestieKaart({ s }: { s: Suggestie }) {
  const st = stand(s);
  return (
    <article className="kaart suggestie">
      <h3 className="kaart-titel">{s.naam}</h3>
      <p className="kaart-meta"><a className="breekbaar" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</a><span className="label label-zacht">{s.herkomst === 'ai' ? 'Gevonden door AI' : s.herkomst === 'opml' ? 'OPML' : s.herkomst==='bridge'?'Feedservice':'Bekend'}</span></p>
      {s.waarom && <p className="zacht">{s.waarom}</p>}
      <p className={st.goed ? '' : 'zacht'}><span className={`status${st.goed ? '' : ' status-geen'}`}>{st.tekst}</span></p>
      {s.test.voorbeelden && s.test.voorbeelden.length > 0 && <p className="zacht">Bijvoorbeeld: {s.test.voorbeelden.join(' · ')}</p>}
      <div className="knoppenrij">
        <form action={suggestieToevoegen}><input type="hidden" name="id" value={s.id} /><button className="knop knop-klein knop-hoofd">Toevoegen</button></form>
        <form action={suggestieBesluit}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="wat" value="afwijzen" /><button className="chip chip-zacht">Niet interessant</button></form>
      </div>
    </article>
  );
}
