import { notFound } from 'next/navigation';
import { DatumContext, verkeerTitel, wanneerVan } from '@/components/agenda-kaarten';
import { Icoon } from '@/components/iconen';
import { KaartWeergave } from '@/components/kaart-weergave';
import { Kop } from '@/components/kop';
import { STATUS_NAAM } from '@/lib/agenda-filter';
import { verkeerItems } from '@/lib/agenda-db';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { SOORT_NAAM } from '../../../../../scripts/connectors/datex2.mjs';
import { zoekAdres } from '../../../../../scripts/nieuws/adres.mjs';

export const metadata = { title: 'Verkeersmelding · NewsZoom' };

const STATUS_KLEUR: Record<string, string> = { actief: '#ef4444', gepland: '#f59e0b', opgeheven: '#64748b', geannuleerd: '#64748b', onbekend: '#64748b' };

/** Eén verkeersmelding: wat, wanneer, waar (weg, straat en plaats, kaart), en van welke bronnen. */
export default async function VerkeerMelding({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await vereisGebruiker();
  if (!/^\d{1,12}$/.test(id)) notFound();
  const alles = await verkeerItems(new Date(), { metOpgeheven: true });
  const v = alles.find((x) => x.id === Number(id));
  if (!v) notFound();
  // Nog geen straat bekend: nu één keer opzoeken en bewaren (de worker doet dit anders later).
  if (!v.adres && v.lat != null && v.lon != null) {
    const adres = await zoekAdres(v.lat, v.lon).catch(() => null);
    if (adres != null) {
      await pool().query(`UPDATE nz_verkeer SET adres = $2, adres_at = now() WHERE id = $1`, [v.id, adres]).catch(() => null);
      v.adres = adres || null;
    }
  }
  const bronnen = (await pool().query(
    `SELECT b.naam, v.url FROM nz_verkeer v JOIN nz_feedbronnen b ON b.id = v.bron WHERE v.id = $1 OR v.dubbel_van = $1 ORDER BY v.id`, [v.id],
  ).catch(() => ({ rows: [] }))).rows as { naam: string; url: string | null }[];
  const plek = v.lat != null && v.lon != null ? `${v.lat},${v.lon}` : null;

  return (
    <main className="pagina">
      <Kop titel={SOORT_NAAM[v.type] ?? 'Verkeersmelding'} pad={[{ naam: 'Bereikbaarheid', href: '/agenda' }]} />
      <article className={`bericht verkeer-detail status-${v.status}`}>
        <p className="evenement-datum">
          <span className={`label verkeer-status-${v.status}`}>{STATUS_NAAM[v.status]}</span>
          {v.wegen.map((w) => <span key={w} className="weg">{w}</span>)}
          {(v.status === 'gepland' || v.status === 'actief') && <DatumContext start={v.start} eind={v.eind} />}
        </p>
        <h2 className="bericht-titel">{verkeerTitel(v)}</h2>
        <p className="evenement-datum">{wanneerVan(v.start, v.eind)}</p>
        {v.beschrijving && <p>{v.beschrijving}</p>}

        <dl className="cijfers">
          <div><dt>Weg</dt><dd>{v.wegen.length ? v.wegen.join(', ') : 'Niet opgegeven'}</dd></div>
          <div><dt>Straat en plaats</dt><dd>{v.adres || v.plaats || 'Onbekend'}</dd></div>
          {v.beheerder && <div><dt>Wegbeheerder</dt><dd>{v.beheerder}</dd></div>}
          <div><dt>Ernst</dt><dd>{v.ernst === 'hoog' ? 'Groot (volledig dicht)' : v.ernst === 'middel' ? 'Middel' : 'Beperkt'}</dd></div>
        </dl>

        {plek && <>
          <KaartWeergave midden={{ lat: v.lat!, lon: v.lon! }} zoom={15} punten={[{
            id: String(v.id), lat: v.lat!, lon: v.lon!, titel: verkeerTitel(v), sub: STATUS_NAAM[v.status], kleur: STATUS_KLEUR[v.status] ?? '#64748b', href: `/agenda/verkeer/${v.id}`,
          }]} />
          <p className="snel-links">
            <a className="chip" href={`https://www.google.com/maps/search/?api=1&query=${plek}`} target="_blank" rel="noopener noreferrer"><Icoon naam="extern" grootte={14} />Google Maps</a>
            <a className="chip chip-zacht" href={`https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lon}#map=17/${v.lat}/${v.lon}`} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
          </p>
        </>}

        <section className="sectie">
          <h3>Bron{bronnen.length > 1 ? 'nen' : ''}</h3>
          <ul className="compact-lijst">{(bronnen.length ? bronnen : [{ naam: v.bron_naam, url: v.url }]).map((b, n) => (
            <li key={n}>{b.url ? <a href={b.url} target="_blank" rel="noopener noreferrer">{b.naam} ↗</a> : b.naam}</li>
          ))}</ul>
          <p className="zacht">Laatst gezien in de bron {wanneer(v.bijgewerkt)}. De status is die van nu, berekend uit begin en einde.{v.adres ? ' Straat en plaats: OpenStreetMap, bij de coördinaten van de melding.' : ''}</p>
        </section>
      </article>
    </main>
  );
}
