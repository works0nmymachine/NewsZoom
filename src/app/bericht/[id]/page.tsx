import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icoon } from '@/components/iconen';
import { Kop } from '@/components/kop';
import { aiBeschikbaar } from '@/lib/achtergrond';
import { pool } from '@/lib/db';
import { itemOpId } from '@/lib/feeds';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { laadConfig, zetInWachtrij } from '../../../../scripts/ai/wachtrij.mjs';

export const metadata = { title: 'Bericht · NewsZoom' };

/**
 * Eén bericht in de app: titel, bron, datum en een korte samenvatting (uit het artikel zelf als dat lukt,
 * anders uit de feed), met daaronder de link naar het artikel. Tikken op een titel opent dus niet meteen de site.
 */
export default async function Bericht({ params }: { params: Promise<{ id: string }> }) {
  const { id: ruw } = await params;
  const id = decodeURIComponent(ruw).slice(0, 200);
  const g = await vereisGebruiker();
  const r = await itemOpId(id);
  if (!r) notFound();
  const { item, inhoud } = r;
  const bron = inhoud.bronnen.get(item.bron)?.naam ?? item.uitgever ?? item.bron;
  const verhaal = item.verhaal ? inhoud.verhalen.get(item.verhaal) : undefined;
  const categorie = item.onderwerpen[0] ? inhoud.onderwerpen.get(item.onderwerpen[0])?.naam : undefined;
  const feedId = /^feed-(\d+)$/.exec(id)?.[1];

  // Samenvatting: bestaand uit de cache, of nu aanvragen (één keer per bericht, met de AI-functie Samenvatting).
  let analyse: { samenvatting: string | null; basis: string | null } | null = null;
  let taak: { status: string; fout: string | null } | null = null;
  if (feedId) {
    analyse = (await pool().query(`SELECT samenvatting, bron->'samenvatting'->>'basis' AS basis FROM nz_artikel_analyse WHERE artikel = $1`, [feedId]).catch(() => ({ rows: [] }))).rows[0] ?? null;
    if (!analyse?.samenvatting && aiBeschikbaar()) {
      const cfg = await laadConfig(pool(), 'samenvatting').catch(() => null);
      if (cfg?.aan && cfg.modus !== 'uit') await zetInWachtrij(pool(), { taak: 'samenvatting', sleutel: id, invoer: { artikel: id }, gebruiker: g.id, prioriteit: 1 }).catch(() => null);
    }
    taak = (await pool().query(`SELECT status, fout FROM nz_ai_taken WHERE taak = 'samenvatting' AND sleutel = $1`, [id]).catch(() => ({ rows: [] }))).rows[0] ?? null;
  }
  const bezig = !analyse?.samenvatting && (taak?.status === 'wachtend' || taak?.status === 'bezig');
  const origineel = item.herkomst === 'feed' ? `/a/${encodeURIComponent(item.id)}` : item.url;

  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="6" />}
      <Kop titel="Bericht" terug="/" />
      <article className="bericht">
        {(categorie || verhaal) && (
          <p className="kaart-verhaal kaart-categorie">
            {categorie && <span>{categorie}</span>}
            {verhaal && <>{categorie ? ' · ' : ''}<Link href={`/verhaal/${verhaal.id}?bericht=${encodeURIComponent(item.id)}`}>{verhaal.titel}</Link></>}
          </p>
        )}
        <h2 className="bericht-titel">{item.titel}</h2>
        <p className="kaart-meta"><span>{bron}</span><span>{wanneer(item.gepubliceerd)}</span>{item.taal === 'en' && <span className="label label-zacht">EN</span>}</p>

        <section className="bericht-samenvatting" aria-live="polite">
          {analyse?.samenvatting ? <>
            <p>{analyse.samenvatting}</p>
            <p className="zacht">Korte samenvatting door AI, {analyse.basis === 'artikel' ? 'op basis van het artikel' : 'op basis van de kop en de aankondiging (het artikel zelf was niet te lezen)'}. Niet gecontroleerd door een redactie.</p>
          </> : bezig ? <>
            {item.samenvatting && <p>{item.samenvatting}</p>}
            <p className="zacht">Samenvatting wordt gemaakt…</p>
          </> : <>
            {item.aiSamenvatting || item.samenvatting ? <p>{item.aiSamenvatting ?? item.samenvatting}</p> : <p className="zacht">Geen samenvatting beschikbaar.</p>}
            {taak?.status === 'mislukt' && <p className="zacht">Samenvatten lukte niet: {taak.fout}</p>}
            {!aiBeschikbaar() && feedId && <p className="zacht">Tekst uit de feed van {bron}. Een AI-samenvatting kan pas als er een taalmodel is ingesteld.</p>}
          </>}
        </section>

        <p className="bericht-acties">
          <a className="knop knop-hoofd" href={origineel} target="_blank" rel="noopener noreferrer">Lees het artikel bij {bron} <Icoon naam="extern" grootte={16} /></a>
        </p>
        <p className="snel-links">
          {verhaal && <Link className="chip" href={`/verhaal/${verhaal.id}?bericht=${encodeURIComponent(item.id)}`}>Verhaal: {verhaal.titel}</Link>}
          {!verhaal && <Link className="chip" href={`/achtergrond/${encodeURIComponent(item.id)}`}>Achtergrond</Link>}
        </p>
      </article>
    </main>
  );
}
