import Link from 'next/link';
import { BronnenGebied } from '@/components/bronnen-gebied';
import { GEBIEDEN, gebiedVan } from '@/lib/gebieden';
import { instellingenVan } from '@/lib/instellingen';
import { bronActie } from '@/app/acties-bronnen';
import { vertrouwenZetten } from '@/app/acties-beheer';
import { Icoon } from '@/components/iconen';
import { KaartMenu, RegelKnoppen } from '@/components/kaart-menu';
import { Kop } from '@/components/kop';
import { BESTEMMINGEN, bronnenOverzicht, gezondheid, INHOUDTYPE_NAAM, type BronRij, type Inhoudtype } from '@/lib/bronbeheer';
import { koersBronnen } from '@/lib/bronnen';
import { ingestRondes, versheid } from '@/lib/feeds';
import { paginaContext } from '@/lib/pagina';
import { tijd, wanneer } from '@/lib/weergave';

export const metadata = { title: 'Bronnen · NewsZoom' };

const VERTROUWEN = { '-2': 'Veel lager', '-1': 'Lager', '0': 'Standaard', '1': 'Hoger', '2': 'Veel hoger' } as const;

/**
 * Alle bronnen als compacte rijen: naam, status, laatste synchronisatie, aantal. Zeldzame acties (meer/minder,
 * vertrouwen, pauzeren, bestemmingen) zitten in het ⋯-menu; tikken op de naam opent de instellingen.
 */
export default async function Bronnen({ searchParams }: { searchParams: Promise<{ opgeslagen?: string; quarantaine?: string; verwijderd?: string; gebied?: string; bron_status?: string }> }) {
  const z = await searchParams;
  const { gebruiker, regels } = await paginaContext();
  const lokaal = gebiedVan(z.gebied ?? (await instellingenVan(gebruiker.id)).gebied?.id);
  const [bronnen, rondes, vers, koersen] = await Promise.all([bronnenOverzicht(), ingestRondes(80), versheid(), koersBronnen()]);
  const nu = new Date();
  const nieuw24 = rondes.filter((r) => nu.getTime() - new Date(r.gestart).getTime() < 86_400_000).reduce((s, r) => s + r.nieuw, 0);
  const storing = bronnen.filter((b) => gezondheid(b).status === 'storing').length;
  const huidig = (id: string) => regels.find((r) => r.doelSoort === 'bron' && r.doelId === id)?.actie ?? null;
  const beheer = gebruiker.rol === 'beheerder';

  return (
    <main className="pagina">
      <Kop titel="Bronnen" sub="Wat NewsZoom ophaalt en of het werkt" versheid={vers} terug="/" />
      {z.opgeslagen && <p className="gelukt" role="status">{z.opgeslagen} {z.opgeslagen === '1' ? 'bron' : 'bronnen'} opgeslagen.{z.quarantaine ? ' Ze verschijnen pas na goedkeuring door een beheerder.' : ' De eerste synchronisatie is gestart.'}</p>}
      {z.verwijderd && <p className="gelukt" role="status">Koppeling verwijderd. Andere koppelingen van dezelfde organisatie blijven staan.</p>}
      <div className="samenvatting-rij blok">
        <div><strong>{bronnen.length}</strong><span className="zacht">bronnen</span></div>
        <div><strong className={storing ? 'fout' : ''}>{storing}</strong><span className="zacht">met storing</span></div>
        <div><strong>{nieuw24}</strong><span className="zacht">nieuws in 24 uur</span></div>
      </div>
      <p className="snel-links"><Link className="knop knop-klein knop-hoofd" href="/bronnen/nieuw"><Icoon naam="plus" grootte={16} />Bron toevoegen</Link><Link className="chip" href="/bronnen/voorstellen">Bronnen zoeken</Link>
        {beheer && <Link className="chip" href="/beheer/bronnen">Goedkeuren</Link>}</p>

      {(['verkeer', 'evenementen', 'films', 'nieuws'] as Inhoudtype[]).map((t) => {
        const lijst = bronnen.filter((b) => b.inhoudtype === t);
        if (!lijst.length && t !== 'verkeer' && t !== 'evenementen') return null;
        return (
          <section key={t} className="sectie">
            <h2>{INHOUDTYPE_NAAM[t]} <span className="zacht" style={{ fontWeight: 400 }}>({lijst.length})</span></h2>
            {lijst.length === 0 ? <p className="leeg">Nog geen bronnen. <Link href="/bronnen/nieuw">Bron toevoegen</Link>, bijvoorbeeld {t === 'verkeer' ? 'Rijkswaterstaat' : 'Melkweg'}.</p> : (
              <ul className="bron-rijen">{lijst.map((b) => <Rij key={b.id} b={b} huidig={huidig(b.id)} beheer={beheer} />)}</ul>
            )}
          </section>
        );
      })}

      {koersen.length > 0 && (
        <section className="sectie">
          <h2>Koersen (Finance)</h2>
          <ul className="bron-rijen">{koersen.map((k) => (
            <li key={k.reeks} className="bron-rij">
              <span className="bron-naam">{k.reeks.toUpperCase()} <span className="zacht">via {k.bron}</span></span>
              <span className={`status${k.laatste_fout ? ' status-mislukt' : ''}`}>{k.laatste_fout ? 'Storing' : k.laatste_controle ? wanneer(k.laatste_controle.toISOString()) : 'Nog niet'}</span>
            </li>
          ))}</ul>
        </section>
      )}

      <details className="blok sectie">
        <summary><strong>Laatste nieuwsrondes</strong> <span className="zacht">(laatste {Math.min(12, rondes.length)})</span></summary>
        {rondes.length === 0 ? <p className="zacht">Nog geen rondes vastgelegd.</p> : (
          <table className="tabel-klein" style={{ marginTop: '0.5rem' }}>
            <thead><tr><th>Start</th><th>Gelukt</th><th>Mislukt</th><th>Nieuw</th></tr></thead>
            <tbody>{rondes.slice(0, 12).map((r) => (
              <tr key={r.gestart}><td>{tijd(r.gestart)}</td><td>{r.gelukt}</td><td className={r.mislukt ? 'fout' : ''}>{r.mislukt}</td><td>{r.nieuw}</td></tr>
            ))}</tbody>
          </table>
        )}
      </details>

      <nav className="segmenten segmenten-klein" aria-label="Kies gebied" id="lokaal">
        {GEBIEDEN.map((g) => <Link key={g.id} href={`/bronnen?gebied=${g.id}#lokaal`} aria-current={g.id === lokaal.id ? 'page' : undefined}>{g.naam}</Link>)}
      </nav>
      <BronnenGebied gebiedId={lokaal.ouder ?? lokaal.id} gebiedNaam={lokaal.naam} terug={`/bronnen?gebied=${lokaal.id}#lokaal`} status={z.bron_status} />
    </main>
  );
}

function Rij({ b, huidig, beheer }: { b: BronRij; huidig: 'meer' | 'minder' | 'verbergen' | null; beheer: boolean }) {
  const gz = gezondheid(b);
  const klasse = gz.status === 'ok' ? '' : gz.status === 'storing' ? ' status-mislukt' : ' status-geen';
  return (
    <li className="bron-rij">
      <Link className="bron-naam" href={`/bronnen/${encodeURIComponent(b.id)}`}>{b.naam}</Link>
      <span className={`status${klasse}`} title={gz.tekst}>{gz.status === 'ok' ? (b.laatste_succes ? wanneer(new Date(b.laatste_succes).toISOString()) : 'Werkt') : gz.status === 'storing' ? 'Storing' : gz.tekst}</span>
      <span className="zacht bron-aantal">{b.items_7d}</span>
      <KaartMenu titel={b.naam}>
        <section className="paneel-sectie">
          <h4>Status</h4>
          <p>{gz.tekst}{b.laatste_succes ? ` · laatst gelukt ${wanneer(new Date(b.laatste_succes).toISOString())}` : ''}</p>
          <p className="zacht">Bestemmingen: {b.bestemmingen.map((x) => BESTEMMINGEN[x] ?? x).join(', ') || 'geen'}</p>
        </section>
        {b.inhoudtype === 'nieuws' && (
          <section className="paneel-sectie"><h4>Meer of minder van deze bron</h4><RegelKnoppen doelen={[{ soort: 'bron', id: b.id, naam: b.naam, huidig }]} compact /></section>
        )}
        {beheer && b.uitgever_id && b.uitgever_status === 'goedgekeurd' && (
          <section className="paneel-sectie">
            <h4>Vertrouwen</h4>
            <form action={vertrouwenZetten} className="knoppenrij">
              <input type="hidden" name="id" value={b.uitgever_id} /><input type="hidden" name="terug" value="goedgekeurd" />
              <select name="vertrouwen" defaultValue={String(b.vertrouwen ?? 0)} aria-label="Vertrouwen">{Object.entries(VERTROUWEN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              <button className="chip">Opslaan</button>
            </form>
            <p className="zacht">Lager vertrouwen vraagt meer onafhankelijke bevestiging; de bron wordt niet minder getoond.</p>
          </section>
        )}
        {beheer && (
          <form action={bronActie} className="paneel-sectie knoppenrij">
            <input type="hidden" name="id" value={b.id} />
            <button className="chip" name="wat" value={b.gepauzeerd ? 'hervat' : 'pauzeer'}>{b.gepauzeerd ? 'Ophalen hervatten' : 'Ophalen pauzeren'}</button>
            {gz.status === 'storing' && <button className="chip" name="wat" value="opnieuw">Opnieuw verbinden</button>}
          </form>
        )}
        <p className="paneel-links"><Link href={`/bronnen/${encodeURIComponent(b.id)}`}>Broninformatie en bestemmingen</Link></p>
      </KaartMenu>
    </li>
  );
}
