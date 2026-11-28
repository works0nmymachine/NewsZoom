import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Scan met AI · NewsZoom' };

type Uitvoer = { resultaten?: { titel: string; samenvatting: string; url: string; bron: string; datum: string }[]; tegengehouden?: { domein: string; titel: string }[]; niet_gecontroleerd?: number };

/** Voortgang en resultaat van Scan met AI, met bronnen en kosten. Onbekende uitgevers worden niet getoond. */
export default async function Scan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = await vereisGebruiker();
  const t = (await pool().query(`SELECT * FROM nz_ai_taken WHERE id = $1 AND taak = 'scan' AND gebruiker = $2`, [Number(id), g.id])).rows[0];
  if (!t) notFound();
  const bezig = t.status === 'wachtend' || t.status === 'bezig';
  const u = (t.uitvoer ?? {}) as Uitvoer;
  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="8" />}
      <Kop titel="Scan met AI" sub={`Sectie ${t.invoer?.sectie?.titel ?? ''}`} terug="/" />
      {bezig && <p className="melding" aria-live="polite"><strong>{t.status === 'wachtend' ? 'In de wachtrij…' : 'Zoeken op het web…'}</strong> Deze pagina ververst vanzelf.</p>}
      {t.status === 'mislukt' && <p className="fout">Mislukt: {t.fout}</p>}
      {t.status === 'gepauzeerd' && <p className="fout">Niet gestart: {t.fout}</p>}
      {t.status === 'klaar' && (
        <>
          {(u.resultaten ?? []).length === 0 && <p className="leeg">Niets gevonden dat ontbrak (of alleen bij nog niet goedgekeurde bronnen).</p>}
          <ul className="scan-lijst">
            {(u.resultaten ?? []).map((r) => (
              <li key={r.url} className="kaart">
                <h3 className="kaart-titel"><a href={r.url} target="_blank" rel="noopener noreferrer">{r.titel}</a></h3>
                <p className="kaart-meta"><span>{r.bron}</span>{r.datum && <span>{r.datum}</span>}</p>
                {r.samenvatting && <p>{r.samenvatting}</p>}
              </li>
            ))}
          </ul>
          {(u.tegengehouden ?? []).length > 0 && (
            <p className="zacht">{u.tegengehouden!.length} {u.tegengehouden!.length === 1 ? 'resultaat kwam' : 'resultaten kwamen'} van een nog niet goedgekeurde uitgever en {u.tegengehouden!.length === 1 ? 'wordt' : 'worden'} niet getoond; een beheerder kan de uitgever beoordelen{g.rol === 'beheerder' ? <> in <Link href="/beheer/bronnen">Bronnen beoordelen</Link></> : ''}.</p>
          )}
          {!!u.niet_gecontroleerd && <p className="zacht">{u.niet_gecontroleerd} resultaten zonder controleerbare bron weggelaten.</p>}
          <p className="zacht">Automatisch gezocht{t.model ? ` met ${t.model}` : ''} · kosten {t.kosten_usd != null ? `$${Number(t.kosten_usd).toFixed(3)}` : 'onbekend'} · {wanneer(new Date(t.klaar_at ?? t.aangemaakt_at).toISOString())}. Niet gecontroleerd door een redactie.</p>
        </>
      )}
    </main>
  );
}
