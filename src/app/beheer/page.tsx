import Link from 'next/link';
import { STANDAARD as GDELT } from '../../../scripts/adapters/gdelt.mjs';
import { gdeltInstellen, taakOpnieuw } from '@/app/acties-beheer';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { monitoring } from '@/lib/beheer';
import { ingestRondes } from '@/lib/feeds';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Beheer · NewsZoom' };

const minutenGeleden = (d: Date) => Math.round((Date.now() - new Date(d).getTime()) / 60000);

/** Monitoring voor beheerders: worker, AI-wachtrij, adapters en bronnen. Leden zien dat dit alleen voor beheerders is. */
export default async function Beheer({ searchParams }: { searchParams: Promise<{ opgeslagen?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  if (g.rol !== 'beheerder') {
    return (
      <main className="pagina">
        <Kop titel="Beheer" terug="/instellingen" />
        <p className="leeg">Alleen voor beheerders. Een beheerder wordt ingesteld met <code>NZ_BEHEERDERS</code> op de server.</p>
      </main>
    );
  }
  const [m, rondes] = await Promise.all([monitoring(), ingestRondes(3)]);
  const gdelt = m.adapters.find((a) => a.adapter === 'gdelt');
  const gi = { ...GDELT, ...(gdelt?.instellingen ?? {}) } as typeof GDELT;
  const perTaak = new Map<string, Record<string, number>>();
  for (const t of m.taken) perTaak.set(t.taak, { ...(perTaak.get(t.taak) ?? {}), [t.status]: t.n });

  return (
    <main className="pagina">
      <Kop titel="Beheer" sub="Worker, AI-wachtrij, bronnen" terug="/instellingen" />
      <nav className="snel-links" aria-label="Beheer">
        <Link className="chip" href="/beheer/bronnen">Bronnen beoordelen{m.uitgevers.wachtend ? ` (${m.uitgevers.wachtend})` : ''}</Link>
        <Link className="chip" href="/beheer/ai">AI Control Center</Link>
        <Link className="chip" href="/bronnen">Feedstatus</Link>
        <Link className="chip" href="/beheer/gebeurtenissen">Gebeurtenissen corrigeren</Link>
      </nav>

      <section className="sectie">
        <h2>Worker</h2>
        {m.workers.length === 0 && <p className="fout">Nog geen hartslag ontvangen: draait de ingest-worker?</p>}
        <ul className="compact-lijst">
          {m.workers.map((w) => {
            const oud = minutenGeleden(w.hartslag_at);
            const grens = w.naam === 'ai' ? 5 : 30;
            return (
              <li key={w.naam}>
                <span className={`status${oud > grens ? ' status-mislukt' : ''}`}>{w.naam === 'ai' ? 'AI-wachtrij' : 'Ingest'}</span>
                <span className="zacht"> · laatste hartslag {wanneer(new Date(w.hartslag_at).toISOString())}{oud > grens ? ' (te lang geleden)' : ''}{w.versie ? ` · ${String(w.versie).slice(0, 7)}` : ''}</span>
              </li>
            );
          })}
          {rondes[0] && <li><span className="zacht">Laatste ophaalronde {wanneer(rondes[0].gestart)}: {rondes[0].gelukt} gelukt, {rondes[0].mislukt} mislukt, {rondes[0].nieuw} nieuw</span></li>}
        </ul>
      </section>

      <section className="sectie">
        <h2>AI-wachtrij (7 dagen)</h2>
        {perTaak.size === 0 ? <p className="zacht">Nog geen AI-taken.</p> : (
          <div className="tabel-wrap">
            <table className="tabel-klein">
              <thead><tr><th>Functie</th><th>Wachtend</th><th>Bezig</th><th>Klaar</th><th>Mislukt</th><th>Gepauzeerd</th></tr></thead>
              <tbody>{[...perTaak].map(([taak, s]) => (
                <tr key={taak}><td>{taak}</td><td>{s.wachtend ?? 0}</td><td>{s.bezig ?? 0}</td><td>{s.klaar ?? 0}</td><td>{s.mislukt ?? 0}</td><td>{s.gepauzeerd ?? 0}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {m.fouten.length > 0 && (
          <details className="blok" id="fouten">
            <summary><strong>Recente fouten en pauzes ({m.fouten.length})</strong></summary>
            <ul className="compact-lijst">
              {m.fouten.map((f) => (
                <li key={f.id}>
                  <strong>{f.taak}</strong> <span className="zacht">{f.sleutel}</span> · <span className={f.status === 'mislukt' ? 'fout' : ''}>{f.status}</span>
                  <div className="zacht">{f.fout}</div>
                  <form action={taakOpnieuw}><input type="hidden" name="id" value={f.id} /><button className="chip">Opnieuw proberen</button></form>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="sectie" id="gdelt">
        <h2>GDELT (brede ontdekstroom)</h2>
        <p className="zacht">Metadata van artikelen wereldwijd, geen volledige tekst of licentie. Nieuwe uitgevers gaan in quarantaine. Begrensd per ronde en per dag; begin klein.</p>
        {gdelt && (
          <p className="zacht">Laatste ronde: {gdelt.laatste_run_at ? wanneer(new Date(gdelt.laatste_run_at).toISOString()) : 'nog niet'}
            {gdelt.laatste_fout ? <span className="fout"> · fout: {gdelt.laatste_fout}</span> : gdelt.laatste_aantal != null ? ` · ${gdelt.laatste_aantal} nieuw` : ''} · totaal {gdelt.totaal}</p>
        )}
        {z.opgeslagen === 'gdelt' && <p className="gelukt">Opgeslagen.</p>}
        <BewaarFormulier action={gdeltInstellen} className="formulier blok">
          <label className="keuze"><input type="checkbox" name="aan" defaultChecked={!!gdelt?.aan} /><span>GDELT ophalen (elke ingestronde)</span></label>
          <label>Zoekvraag<input name="query" defaultValue={gi.query} maxLength={300} /></label>
          <div className="velden-rij">
            <label>Per ronde<input name="batch" type="number" min={10} max={250} defaultValue={gi.batch} /></label>
            <label>Per dag<input name="max_per_dag" type="number" min={50} max={20000} defaultValue={gi.max_per_dag} /></label>
          </div>
        </BewaarFormulier>
      </section>
    </main>
  );
}
