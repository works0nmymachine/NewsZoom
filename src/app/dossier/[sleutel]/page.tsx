import Link from 'next/link';
import { notFound } from 'next/navigation';
import { samenvattingAanvragen, verfijnen } from '@/app/acties-lezer';
import { ImpactBlok } from '@/components/impact';
import { Kop } from '@/components/kop';
import { KoppelFeedback } from '@/components/signaal-knoppen';
import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { dossierVan, impactVan, type Gebeurtenis } from '@/lib/verhaallijnen';
import { alineas, datumKort, wanneer, wanneerKort } from '@/lib/weergave';

export const metadata = { title: 'Verhaal · NewsZoom' };

type Artikel = { id: number; titel: string; samenvatting: string; ai_samenvatting: string | null; gepubliceerd: Date; url: string; uitgever: string; bron: string; gewicht: number };

const DOELEN = [
  ['context', 'Historische context'], ['gebeurtenis', 'Gebeurtenis'], ['organisatie', 'Organisatie'], ['claim', 'Betwiste bewering'], ['periode', 'Periode'],
] as const;

/**
 * Verhaalpagina van een gevolgd verhaal, van boven naar beneden:
 * A. het huidige artikel (titel, bron, datum, korte samenvatting);
 * B. achtergrond (beknopt, uitklapbaar: tijdlijn, betrokkenen, verdiepen);
 * C. wat verandert dit artikel ten opzichte van het hele verhaal (ingeklapt);
 * D. laatste artikelen (ingeklapt); E. alle artikelen (ingeklapt).
 * Alles komt uit de database: openen kost geen AI-aanroep.
 */
export default async function Dossier({ params, searchParams }: { params: Promise<{ sleutel: string }>; searchParams: Promise<{ fout?: string; artikel?: string }> }) {
  const [{ sleutel: ruw }, z] = await Promise.all([params, searchParams]);
  const sleutel = decodeURIComponent(ruw);
  const g = await vereisGebruiker();
  const m = /^verhaallijn:(\d+)$/.exec(sleutel);
  if (!m) notFound();
  const lijn = (await pool().query(`SELECT id, titel, verhaal_ref, status FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [Number(m[1]), g.id])).rows[0];
  if (!lijn) notFound();
  const { dossier, gebeurtenissen, verfijningen, laatsteTaak } = await dossierVan(sleutel);
  const artikelen = (await pool().query(
    `SELECT f.id::int, f.titel, coalesce(f.samenvatting, '') AS samenvatting, a.samenvatting AS ai_samenvatting, f.gepubliceerd, f.url, u.naam AS uitgever, k.bron, k.gewicht
     FROM nz_artikel_koppelingen k JOIN nz_feeditems f ON f.id = k.artikel
     JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
     LEFT JOIN nz_artikel_analyse a ON a.artikel = f.id
     WHERE k.verhaallijn = $1 AND k.status = 'actief' ORDER BY f.gepubliceerd DESC LIMIT 200`,
    [lijn.id],
  )).rows as Artikel[];
  const gekozen = z.artikel ? artikelen.find((a) => String(a.id) === z.artikel) : undefined;
  const huidig = gekozen ?? artikelen[0];
  const impact = huidig ? await impactVan(`feed-${huidig.id}`, sleutel) : null;
  const belangrijk = gebeurtenissen.filter((x) => x.belangrijk);
  const hoofdlijn = (belangrijk.length ? belangrijk : gebeurtenissen).slice(-6);
  const lopend = verfijningen.some((v) => v.status === 'wachtend');
  const samenvattingBezig = huidig && !huidig.ai_samenvatting
    ? (await pool().query(`SELECT status FROM nz_ai_taken WHERE taak = 'samenvatting' AND sleutel = $1`, [`feed-${huidig.id}`])).rows[0]?.status : null;
  const pad = `/dossier/${encodeURIComponent(sleutel)}`;
  const hier = `${pad}${huidig && gekozen ? `?artikel=${huidig.id}` : ''}`;
  // Laatste artikelen: relevanter gemaakt eerst, dan nieuwste.
  const laatste = artikelen.slice(0, 15).sort((a, b) => b.gewicht - a.gewicht).slice(0, 5);
  const ai = aiBeschikbaar();

  return (
    <main className="pagina verhaalpagina">
      {(lopend || samenvattingBezig === 'wachtend' || samenvattingBezig === 'bezig') && <meta httpEquiv="refresh" content="15" />}
      <Kop titel={dossier?.titel ?? lijn.titel} sub={dossier?.startdatum ? `Sinds ${datumKort(new Date(dossier.startdatum).toISOString())}` : 'Gevolgd verhaal'} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: 'Volgen', href: '/volgen' }, { naam: lijn.titel, href: `/volgen/${lijn.id}` }]} />

      {/* A. Huidig artikel */}
      {huidig ? (
        <section className="geopend" aria-label="Huidig artikel">
          <h2>{huidig.titel}</h2>
          <p className="kaart-meta"><span>{huidig.uitgever}</span><span>{wanneer(new Date(huidig.gepubliceerd).toISOString())}</span></p>
          {huidig.ai_samenvatting ? <p>{huidig.ai_samenvatting}</p> : huidig.samenvatting ? <p>{huidig.samenvatting.slice(0, 400)}</p> : <p className="zacht">Nog geen samenvatting.</p>}
          <div className="snel-links">
            <a href={`/a/feed-${huidig.id}`} target="_blank" rel="noopener noreferrer">Lees origineel ↗</a>
            {!huidig.ai_samenvatting && ai && !samenvattingBezig && (
              <form action={samenvattingAanvragen}><input type="hidden" name="artikel" value={`feed-${huidig.id}`} /><input type="hidden" name="terug" value={hier} /><button className="chip chip-zacht">Korte samenvatting</button></form>
            )}
            {(samenvattingBezig === 'wachtend' || samenvattingBezig === 'bezig') && <span className="zacht">Samenvatting wordt gemaakt…</span>}
          </div>
        </section>
      ) : (
        <p className="leeg">Er zijn nog geen artikelen aan dit verhaal gekoppeld. Nieuwe artikelen van goedgekeurde bronnen worden automatisch gekoppeld.</p>
      )}

      {/* B. Achtergrond */}
      <section className="sectie" id="achtergrond">
        <h2>Achtergrond</h2>
        {!dossier?.overzicht && !dossier?.achtergrond ? (
          <p className="zacht">
            Nog geen dossier. NewsZoom stelt het op uit gekoppelde artikelen van goedgekeurde bronnen{laatsteTaak ? ` (laatste poging: ${laatsteTaak.status}${laatsteTaak.fout ? `, ${laatsteTaak.fout}` : ''})` : ''}.
          </p>
        ) : (
          <>
            {alineas(dossier.achtergrond || dossier.overzicht).slice(0, 2).map((a, n) => <p key={n}>{a}</p>)}
            {(dossier.achtergrond && dossier.overzicht) || alineas(dossier.achtergrond || dossier.overzicht).length > 2 ? (
              <details className="geavanceerd">
                <summary>Meer achtergrond</summary>
                {alineas(dossier.achtergrond || dossier.overzicht).slice(2).map((a, n) => <p key={n}>{a}</p>)}
                {dossier.achtergrond && dossier.overzicht && <><h3 className="dag-kop">Stand van zaken</h3>{alineas(dossier.overzicht).map((a, n) => <p key={`o${n}`}>{a}</p>)}</>}
              </details>
            ) : null}
            {dossier.onzeker && <p className="zacht"><strong>Onzeker:</strong> {dossier.onzeker}</p>}
          </>
        )}
        {hoofdlijn.length > 0 && (
          <details className="geavanceerd" open>
            <summary>Tijdlijn ({gebeurtenissen.length})</summary>
            <ol className="tijdlijn">{hoofdlijn.map((x) => <GebeurtenisRij key={x.id} g={x} sleutel={sleutel} />)}</ol>
            {gebeurtenissen.length > hoofdlijn.length && (
              <details><summary className="zacht">Volledige geschiedenis</summary><ol className="tijdlijn">{gebeurtenissen.map((x) => <GebeurtenisRij key={x.id} g={x} sleutel={sleutel} />)}</ol></details>
            )}
          </details>
        )}
        {dossier && (dossier.betrokkenen?.length > 0 || dossier.locaties?.length > 0) && (
          <details className="geavanceerd">
            <summary>Betrokkenen en plaatsen</summary>
            {dossier.betrokkenen.length > 0 && <dl className="partijen">{dossier.betrokkenen.map((p) => <div key={p.naam}><dt>{p.naam}</dt><dd>{p.rol || (p.soort === 'organisatie' ? 'Organisatie' : 'Persoon')}</dd></div>)}</dl>}
            {dossier.locaties.length > 0 && <p className="zacht">Plaatsen: {dossier.locaties.map((l) => l.naam).join(', ')}</p>}
          </details>
        )}
        <details className="geavanceerd" id="verfijnen" open={z.fout === 'vraag' || lopend}>
          <summary>Dieper graven (Verfijnen)</summary>
          <p className="zacht">NewsZoom zoekt op het web en voegt bevindingen met bronnen toe aan het dossier. Kost budget; alleen goedgekeurde bronnen worden getoond.</p>
          {z.fout === 'vraag' && <p className="fout">Schrijf een vraag.</p>}
          <form action={verfijnen} className="formulier">
            <input type="hidden" name="dossier" value={sleutel} />
            <div className="velden-rij">
              <label>Waarover<select name="soort" defaultValue="context">{DOELEN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <label>Van<input type="date" name="van" /></label>
              <label>Tot<input type="date" name="tot" /></label>
            </div>
            <textarea name="vraag" rows={2} maxLength={900} required placeholder="Bijvoorbeeld: hoe begon dit, en wat zeiden beide partijen?" aria-label="Vraag" />
            <button className="knop knop-klein knop-hoofd">Verfijnen</button>
          </form>
          {verfijningen.map((v) => (
            <details key={v.id} className="blok" open={v.status !== 'klaar'}>
              <summary><strong>{v.vraag}</strong> <span className="zacht">· {v.status === 'wachtend' ? 'bezig…' : v.status} · {wanneer(new Date(v.aangemaakt_at).toISOString())}</span></summary>
              {v.status === 'klaar' && alineas(v.tekst).map((a, n) => <p key={n}>{a}</p>)}
              {v.status === 'mislukt' && <p className="fout">{v.tekst}</p>}
              {v.bronnen.length > 0 && <ul className="zacht">{v.bronnen.map((b) => <li key={b.url}><a href={b.url} target="_blank" rel="noopener noreferrer">{b.bron}: {b.titel}</a></li>)}</ul>}
            </details>
          ))}
        </details>
        {dossier && <p className="zacht">Automatisch samengesteld uit opgeslagen bronnen · versie {dossier.versie} · bijgewerkt {wanneer(new Date(dossier.bijgewerkt_at).toISOString())}. Niet gecontroleerd door een redactie.</p>}
      </section>

      {/* C. Wat verandert er? */}
      {huidig && (
        <details className="blok sectie" id="impact" open={impact?.taak?.status === 'wachtend' || impact?.taak?.status === 'bezig'}>
          <summary><strong>Wat verandert er?</strong> <span className="zacht">dit artikel tegenover het hele verhaal</span></summary>
          <ImpactBlok impact={impact?.impact ?? null} taak={impact?.taak ?? null} artikel={`feed-${huidig.id}`} dossier={sleutel} terug={`${hier}#impact`} beschikbaar={ai} />
        </details>
      )}

      {/* D. Laatste artikelen */}
      {laatste.length > 0 && (
        <details className="blok sectie">
          <summary><strong>Laatste artikelen</strong></summary>
          <ArtikelLijst lijst={laatste} lijn={Number(lijn.id)} pad={pad} huidig={huidig?.id} />
        </details>
      )}

      {/* E. Alle artikelen */}
      <details className="blok sectie">
        <summary><strong>Alle artikelen ({artikelen.length})</strong></summary>
        <ArtikelLijst lijst={artikelen} lijn={Number(lijn.id)} pad={pad} huidig={huidig?.id} />
      </details>

      <p className="zacht snel-links">
        <Link href={`/volgen/${lijn.id}`}>Afbakening{lijn.status === 'concept' ? ' (concept)' : ''}</Link>
        {lijn.verhaal_ref && <Link href={`/verhaal/${lijn.verhaal_ref}`}>Verhaal in de voorbeeldset</Link>}
      </p>
    </main>
  );
}

function ArtikelLijst({ lijst, lijn, pad, huidig }: { lijst: Artikel[]; lijn: number; pad: string; huidig?: number }) {
  return (
    <ul className="compact-lijst">
      {lijst.map((a) => (
        <li key={a.id} className="artikel-rij">
          <span className="artikel-rij-tekst">
            <Link href={`${pad}?artikel=${a.id}`} aria-current={a.id === huidig ? 'true' : undefined}>{a.titel}</Link>
            <span className="zacht"> · {a.uitgever} · {wanneerKort(new Date(a.gepubliceerd).toISOString())}{a.bron !== 'gebruiker' ? ` · ${a.bron === 'ai' ? 'AI' : 'trefwoorden'}` : ''}{a.gewicht > 0 ? ' · relevanter' : a.gewicht < 0 ? ' · minder relevant' : ''}</span>
          </span>
          <KoppelFeedback lijn={lijn} artikel={a.id} />
        </li>
      ))}
    </ul>
  );
}

function GebeurtenisRij({ g, sleutel }: { g: Gebeurtenis; sleutel: string }) {
  return (
    <li>
      <span className="zacht">{datumKort(g.datum)}</span>{g.herkomst === 'verfijning' && <span className="label label-zacht">Verfijning</span>} <strong>{g.titel}</strong>
      {g.tekst && <details><summary className="zacht">Meer</summary>{alineas(g.tekst).map((a, n) => <p key={n}>{a}</p>)}
        <form action={verfijnen} className="inline-form">
          <input type="hidden" name="dossier" value={sleutel} /><input type="hidden" name="soort" value="gebeurtenis" />
          <input type="hidden" name="vraag" value={`${g.datum} ${g.titel}`} />
          <button className="chip chip-zacht">Verdiepen</button>
        </form>
      </details>}
      {g.bewijs.length > 0 && (
        <span className="zacht bewijs"> · {g.bewijs.slice(0, 3).map((b, n) => <a key={n} href={b.artikel ? `/a/feed-${b.artikel}` : b.url} target="_blank" rel="noopener noreferrer">{b.bron}</a>).reduce<React.ReactNode[]>((x, el, n) => (n ? [...x, ', ', el] : [el]), [])}</span>
      )}
    </li>
  );
}
