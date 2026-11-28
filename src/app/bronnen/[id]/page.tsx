import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bestemmingenOpslaan, bronActie } from '@/app/acties-bronnen';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { BESTEMMINGEN, bronDetail, gezondheid, INHOUDTYPE_NAAM, PASSEND, STANDAARD_INTERVAL } from '@/lib/bronbeheer';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { EVENEMENT_CATEGORIEEN } from '../../../../scripts/connectors/categorie.mjs';
import { CONNECTOR_NAMEN } from '../../../../scripts/connectors/index.mjs';

export const metadata = { title: 'Bron · NewsZoom' };

/** Eén bron: gezondheid, synchronisatiegeschiedenis, bestemmingen (expliciet opslaan), pauzeren, opnieuw verbinden, verwijderen. */
export default async function Bron({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ opgeslagen?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const g = await vereisGebruiker();
  const d = await bronDetail(decodeURIComponent(id));
  if (!d) notFound();
  const { bron: b } = d;
  const gz = gezondheid(b);
  const interval = b.interval_minuten ?? STANDAARD_INTERVAL[b.inhoudtype];
  const aan = new Map(d.bestemmingen.map((x) => [x.bestemming, x]));
  const beheer = g.rol === 'beheerder';
  return (
    <main className="pagina">
      <Kop titel={b.naam} sub={`${INHOUDTYPE_NAAM[b.inhoudtype]} · ${CONNECTOR_NAMEN[b.connector] ?? b.connector}`} terug="/bronnen" />
      {z.opgeslagen && <p className="gelukt" role="status">Opgeslagen. De volgende synchronisatie gebruikt de nieuwe bestemmingen.</p>}
      <dl className="cijfers">
        <div><dt>Status</dt><dd className={gz.status === 'storing' ? 'fout' : ''}>{gz.tekst}</dd></div>
        <div><dt>Laatst gelukt</dt><dd>{b.laatste_succes ? wanneer(new Date(b.laatste_succes).toISOString()) : '–'}</dd></div>
        <div><dt>Laatste poging</dt><dd>{b.laatste_poging ?? b.laatste_controle ? wanneer(new Date((b.laatste_poging ?? b.laatste_controle)!).toISOString()) : '–'}</dd></div>
        <div><dt>Items laatste keer</dt><dd>{b.laatste_aantal ?? '–'}</dd></div>
        <div><dt>{b.inhoudtype === 'nieuws' ? 'Berichten (7 dagen)' : 'Actueel/komend'}</dt><dd>{b.items_7d}</dd></div>
        <div><dt>Interval</dt><dd>{interval} min</dd></div>
      </dl>
      <p className="zacht breekbaar">Adres: <a href={d.config.url ?? b.feed_url} target="_blank" rel="noopener noreferrer nofollow">{String(d.config.url ?? b.feed_url).slice(0, 80)}</a>
        {b.uitgever_naam && <> · uitgever {b.uitgever_naam} ({b.uitgever_status ?? 'onbekend'}){b.vertrouwen ? `, vertrouwen ${b.vertrouwen > 0 ? '+' : ''}${b.vertrouwen}` : ''}</>}
        {b.nieuwste && <> · nieuwste gegevens {wanneer(new Date(b.nieuwste).toISOString())}</>}</p>

      <section className="sectie">
        <h2>Bestemmingen</h2>
        {beheer ? (
          <BewaarFormulier action={bestemmingenOpslaan} className="formulier blok">
            <input type="hidden" name="id" value={b.id} />
            {PASSEND[b.inhoudtype].map((best) => (
              <label key={best} className="keuze"><input type="checkbox" name={`best_${best}`} defaultChecked={!!aan.get(best)?.aan} /><span>{BESTEMMINGEN[best]}{aan.get(best)?.aanbevolen ? ' · aanbevolen' : ''}</span></label>
            ))}
            {b.inhoudtype === 'evenementen' && (
              <label>Categorie (override)<select name="categorie" defaultValue={aan.get('agenda-evenementen')?.categorie ?? ''}><option value="">Automatisch per item</option>{EVENEMENT_CATEGORIEEN.map((c) => <option key={c}>{c}</option>)}</select></label>
            )}
            <label>Synchroniseren elke (minuten)<input type="number" name="interval" min={1} max={10080} defaultValue={interval} /></label>
            <p className="zacht" style={{ margin: 0 }}>Aan betekent: mag hier verschijnen. Per item beslist de inhoud (bijvoorbeeld alleen grote actuele afsluitingen naar Vandaag → Lokaal).</p>
          </BewaarFormulier>
        ) : <p className="zacht">{b.bestemmingen.map((x) => BESTEMMINGEN[x] ?? x).join(', ') || 'Geen'}. Alleen een beheerder wijzigt bestemmingen.</p>}
      </section>

      {beheer && (
        <section className="sectie knoppenrij">
          <form action={bronActie}><input type="hidden" name="id" value={b.id} /><button className="chip" name="wat" value={b.gepauzeerd ? 'hervat' : 'pauzeer'}>{b.gepauzeerd ? 'Hervatten' : 'Pauzeren'}</button></form>
          <form action={bronActie}><input type="hidden" name="id" value={b.id} /><button className="chip" name="wat" value="opnieuw">Opnieuw verbinden</button></form>
          {b.herkomst === 'gebruiker' && <form action={bronActie}><input type="hidden" name="id" value={b.id} /><button className="chip chip-zacht" name="wat" value="verwijder">Alleen deze koppeling verwijderen</button></form>}
        </section>
      )}

      <details className="blok sectie" open={gz.status === 'storing'}>
        <summary><strong>Synchronisaties ({d.syncs.length})</strong></summary>
        {d.syncs.length === 0 ? <p className="zacht">Nog geen synchronisaties vastgelegd{b.connector === 'rss' ? ' (RSS-feeds staan in de ophaalrondes op Bronnen).' : '.'}</p> : (
          <div className="tabel-wrap"><table className="tabel-klein">
            <thead><tr><th>Wanneer</th><th>Status</th><th>Opgehaald</th><th>Nieuw</th><th>Duur</th></tr></thead>
            <tbody>{d.syncs.map((s) => (
              <tr key={s.id}><td>{wanneer(new Date(s.gestart_at).toISOString())}</td><td title={s.fout ?? undefined} className={s.status === 'mislukt' ? 'fout' : ''}>{s.status}</td>
                <td>{s.opgehaald}</td><td>{s.nieuw}</td><td>{s.duur_ms != null ? `${(s.duur_ms / 1000).toFixed(1)} s` : ''}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        {d.syncs.find((s) => s.fout) && <p className="fout">{d.syncs.find((s) => s.fout)!.fout}</p>}
      </details>
      {d.ontdekking && <p className="zacht"><Link href={`/bronnen/ontdekking/${d.ontdekking}`}>Oorspronkelijke ontdekking</Link></p>}
    </main>
  );
}
