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
import { richtingTekst } from '@/lib/verkeer-richting';
import { SOORT_NAAM } from '../../../../../scripts/connectors/datex2.mjs';
import { toelichtingVan, zonderContact } from '../../../../../scripts/connectors/verkeer-tekst.mjs';
import { isOv } from '@/lib/verkeer-groepen.mjs';

export const metadata = { title: 'Verkeersmelding · NewsZoom' };

const STATUS_KLEUR: Record<string, string> = { actief: '#ef4444', gepland: '#f59e0b', opgeheven: '#64748b', geannuleerd: '#64748b', onbekend: '#64748b' };

/** Eén verkeersmelding: wat, wanneer, waar (weg, straat en plaats, kaart), en van welke bronnen. */
export default async function VerkeerMelding({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await vereisGebruiker();
  if (!/^\d{1,12}$/.test(id)) notFound();
  const alles = await verkeerItems(new Date(), { metOpgeheven: true,id:Number(id) });
  const v = alles.find((x) => x.id === Number(id)||x.leden?.includes(Number(id)));
  if (!v) notFound();
  // Adressen worden door de worker aangevuld, niet tijdens een pagina-aanvraag.
  const bronnen = (await pool().query(
    `SELECT b.naam, v.url, v.beschrijving FROM nz_verkeer v JOIN nz_feedbronnen b ON b.id = v.bron JOIN nz_uitgevers u ON u.id=b.uitgever_id AND u.status='goedgekeurd' WHERE v.id=ANY($1::bigint[]) ORDER BY v.id`, [v.leden??[v.id]],
  ).catch(() => ({ rows: [] }))).rows as { naam: string; url: string | null; beschrijving?:string }[];
  const plek = v.lat != null && v.lon != null ? `${v.lat},${v.lon}` : null;

  const uitleg = toelichtingVan(v.beschrijving);

  return (
    <main className="pagina">
      <Kop titel={SOORT_NAAM[v.type] ?? 'Verkeersmelding'} pad={[{ naam: 'Bereikbaarheid', href: isOv(v)?'/agenda?modus=ov':'/agenda?modus=weg' }]} />
      <article className={`bericht verkeer-detail status-${v.status}`}>
        <p className="evenement-datum">
          <span className={`label verkeer-status-${v.status}`}>{STATUS_NAAM[v.status]}</span>
          {v.wegen.map((w) => <span key={w} className="weg">{w}</span>)}
          {(v.status === 'gepland' || v.status === 'actief') && <DatumContext start={v.start} eind={v.eind} />}
        </p>
        <h2 className="bericht-titel">{verkeerTitel(v)}</h2>
        <p className="evenement-datum">{wanneerVan(v.start, v.eind)}</p>
        {isOv(v) ? v.beschrijving && <p>{v.beschrijving}</p> : <>
          {uitleg.gevolgen.length > 0 && <ul className="verkeer-gevolgen">{uitleg.gevolgen.map((g) => <li key={g}>{g}</li>)}</ul>}
          {uitleg.uitleg[0] && <p>{uitleg.uitleg[0]}</p>}
          {uitleg.uitleg.length > 1 && <details className="geavanceerd"><summary>Volledige toelichting</summary>{uitleg.uitleg.slice(1).map((p) => <p key={p}>{p}</p>)}</details>}
        </>}

        <dl className="cijfers">
          {!isOv(v) && uitleg.werk && <div><dt>Werk</dt><dd>{uitleg.werk}</dd></div>}
          {!isOv(v)&&<div><dt>Weg</dt><dd>{v.wegen.length ? v.wegen.join(', ') : v.adres||'Nog onbekend'}</dd></div>}
          {(!isOv(v) || v.adres || v.plaats) && <div><dt>{isOv(v) ? 'Plaats' : 'Straat en plaats'}</dt><dd>{v.adres || v.plaats || 'Onbekend'}</dd></div>}
          {!isOv(v) && <div><dt>Richting</dt><dd>{richtingTekst(v) ?? 'Niet opgegeven door de wegbeheerder'}</dd></div>}
          {v.beheerder && <div><dt>{isOv(v)?'Vervoerder':'Wegbeheerder'}</dt><dd>{v.beheerder}</dd></div>}
          <div><dt>Hinder</dt><dd>{v.ernst === 'hoog' ? isOv(v) ? 'Groot' : 'Groot (volledig dicht)' : v.ernst === 'middel' ? 'Middel' : 'Beperkt'}</dd></div>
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
          <h3>Bronmeldingen{(v.meldingen??1)>1?` (${v.meldingen})`:''}</h3>
          <ul className="compact-lijst">{(bronnen.length ? bronnen : [{ naam: v.bron_naam, url: v.url,beschrijving:v.beschrijving }]).map((b, n) => (
            <li key={n}>{b.url ? <a href={b.url} target="_blank" rel="noopener noreferrer">{b.naam} ↗</a> : b.naam}{b.beschrijving && b.beschrijving !== v.beschrijving && <p className="zacht">{zonderContact(b.beschrijving)}</p>}</li>
          ))}</ul>
          <p className="zacht">Laatst gezien in de bron {wanneer(v.bijgewerkt)}. De status is die van nu, berekend uit begin en einde.{v.adres ? ' Straat en plaats: OpenStreetMap, bij de coördinaten van de melding.' : ''}</p>
        </section>
      </article>
    </main>
  );
}
