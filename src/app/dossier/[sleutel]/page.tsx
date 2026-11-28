import Link from 'next/link';
import { notFound } from 'next/navigation';
import { verfijnen } from '@/app/acties-lezer';
import { Kop } from '@/components/kop';
import { NietDeelKnop } from '@/components/signaal-knoppen';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { dossierVan, type Gebeurtenis } from '@/lib/verhaallijnen';
import { alineas, datumKort, wanneer, wanneerKort } from '@/lib/weergave';

export const metadata = { title: 'Dossier · NewsZoom' };

/**
 * Levend dossier: kort overzicht, dan de belangrijkste gebeurtenissen op volgorde; de volledige geschiedenis
 * en de artikelen klappen open. Alles komt uit de database (geen AI-aanroep bij openen). Verfijnen voegt
 * bevindingen met bronnen toe zonder het overzicht of eerder bewijs weg te gooien.
 */
export default async function Dossier({ params, searchParams }: { params: Promise<{ sleutel: string }>; searchParams: Promise<{ fout?: string }> }) {
  const [{ sleutel: ruw }, z] = await Promise.all([params, searchParams]);
  const sleutel = decodeURIComponent(ruw);
  const g = await vereisGebruiker();
  const m = /^verhaallijn:(\d+)$/.exec(sleutel);
  if (!m) notFound();
  const lijn = (await pool().query(`SELECT id, titel, verhaal_ref, status FROM nz_verhaallijnen WHERE id = $1 AND gebruiker = $2`, [Number(m[1]), g.id])).rows[0];
  if (!lijn) notFound();
  const { dossier, gebeurtenissen, verfijningen, laatsteTaak } = await dossierVan(sleutel);
  const artikelen = (await pool().query(
    `SELECT f.id, f.titel, f.gepubliceerd, u.naam AS uitgever, k.bron FROM nz_artikel_koppelingen k JOIN nz_feeditems f ON f.id = k.artikel
     JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd' WHERE k.verhaallijn = $1 AND k.status = 'actief' ORDER BY f.gepubliceerd DESC LIMIT 60`,
    [lijn.id],
  )).rows;
  const belangrijk = gebeurtenissen.filter((x) => x.belangrijk);
  const hoofdlijn = belangrijk.length ? belangrijk : gebeurtenissen.slice(-6);
  const lopend = verfijningen.some((v) => v.status === 'wachtend');

  return (
    <main className="pagina">
      {lopend && <meta httpEquiv="refresh" content="15" />}
      <Kop titel={dossier?.titel ?? lijn.titel} sub={dossier?.startdatum ? `Sinds ${datumKort(new Date(dossier.startdatum).toISOString())}` : 'Dossier'} terug={`/volgen/${lijn.id}`} />
      {lijn.verhaal_ref && <p className="zacht"><Link href={`/verhaal/${lijn.verhaal_ref}`}>Naar de verhaalpagina</Link></p>}

      {!dossier?.overzicht ? (
        <p className="leeg">
          Nog geen dossier. NewsZoom stelt het op uit gekoppelde artikelen van goedgekeurde bronnen{laatsteTaak ? ` (laatste poging: ${laatsteTaak.status}${laatsteTaak.fout ? `, ${laatsteTaak.fout}` : ''})` : ''}.
          {artikelen.length === 0 && ' Er zijn nog geen gekoppelde artikelen.'}
        </p>
      ) : (
        <section className="sectie">
          {alineas(dossier.overzicht).map((a, n) => <p key={n}>{a}</p>)}
          {dossier.onzeker && <p className="zacht"><strong>Onzeker:</strong> {dossier.onzeker}</p>}
          <p className="zacht">Automatisch samengesteld uit opgeslagen bronnen · versie {dossier.versie} · bijgewerkt {wanneer(new Date(dossier.bijgewerkt_at).toISOString())}. Niet gecontroleerd door een redactie.</p>
        </section>
      )}

      {hoofdlijn.length > 0 && (
        <section className="sectie">
          <h2>Belangrijkste gebeurtenissen</h2>
          <ol className="tijdlijn">{hoofdlijn.map((x) => <GebeurtenisRij key={x.id} g={x} />)}</ol>
        </section>
      )}
      {gebeurtenissen.length > hoofdlijn.length && (
        <details className="blok sectie">
          <summary><strong>Volledige geschiedenis ({gebeurtenissen.length})</strong></summary>
          <ol className="tijdlijn">{gebeurtenissen.map((x) => <GebeurtenisRij key={x.id} g={x} />)}</ol>
        </details>
      )}

      <section className="sectie" id="verfijnen">
        <h2>Verfijnen</h2>
        <p className="zacht">Vraag om meer detail of stel een vraag. NewsZoom zoekt dan op het web en voegt gevonden bevindingen met bronnen toe. Kost budget; alleen goedgekeurde bronnen worden getoond.</p>
        {z.fout === 'vraag' && <p className="fout">Schrijf een vraag.</p>}
        <form action={verfijnen} className="formulier">
          <input type="hidden" name="dossier" value={sleutel} />
          <textarea name="vraag" rows={2} maxLength={1000} required placeholder="Bijvoorbeeld: hoe begon dit, en wat zeiden beide partijen?" aria-label="Vraag" />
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
      </section>

      <details className="blok sectie">
        <summary><strong>Artikelen in dit dossier ({artikelen.length})</strong></summary>
        <ul className="compact-lijst">
          {artikelen.map((a) => (
            <li key={a.id}>
              <a href={`/a/feed-${a.id}`} target="_blank" rel="noopener noreferrer">{a.titel}</a>
              <span className="zacht"> · {a.uitgever} · {wanneerKort(new Date(a.gepubliceerd).toISOString())}{a.bron !== 'gebruiker' ? ` · gekoppeld (${a.bron === 'ai' ? 'AI' : 'trefwoorden'})` : ''}</span>
              <NietDeelKnop lijn={Number(lijn.id)} artikel={Number(a.id)} titel={lijn.titel} />
            </li>
          ))}
        </ul>
      </details>
    </main>
  );
}

function GebeurtenisRij({ g }: { g: Gebeurtenis }) {
  return (
    <li>
      <span className="zacht">{datumKort(g.datum)}</span>{g.herkomst === 'verfijning' && <span className="label label-zacht">Verfijning</span>} <strong>{g.titel}</strong>
      {g.tekst && <details><summary className="zacht">Meer</summary>{alineas(g.tekst).map((a, n) => <p key={n}>{a}</p>)}</details>}
      {g.bewijs.length > 0 && (
        <span className="zacht bewijs"> · {g.bewijs.slice(0, 3).map((b, n) => <a key={n} href={b.artikel ? `/a/feed-${b.artikel}` : b.url} target="_blank" rel="noopener noreferrer">{b.bron}</a>).reduce<React.ReactNode[]>((x, el, n) => (n ? [...x, ', ', el] : [el]), [])}</span>
      )}
    </li>
  );
}
