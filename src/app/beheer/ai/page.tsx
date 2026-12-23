import { modellenOphalen, modelOpslaan, taakHerstellen, taakOpslaan, taakTesten } from '@/app/acties-beheer';
import { AiInstellingen } from '@/components/ai-instellingen';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { PromptVoorbeeld } from '@/components/prompt-voorbeeld';
import { functies, gebruiksoverzicht, modellen, type Functie, type Model } from '@/lib/ai-centrum';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'AI Control Center · NewsZoom' };

type Zoek = Promise<{ taak?: string; opgeslagen?: string; fout?: string; test?: string; ai?: string; modellen?: string; model?: string; modelfout?: string }>;

const usd = (x: number) => `$${x.toFixed(x < 0.01 ? 4 : x < 1 ? 3 : 2)}`;
const MODUS = { automatisch: 'Automatisch', periodiek: 'Periodiek', 'op-verzoek': 'Op verzoek', uit: 'Uit' } as const;
const NIVEAU = { zuinig: 'Zuinig', gebalanceerd: 'Gebalanceerd', geavanceerd: 'Geavanceerd' } as Record<string, string>;
const TRIGGER: Record<string, string> = {
  interval_minuten: 'Elke (minuten)', batch: 'Artikelen per aanroep', min_bronnen: 'Min. onafhankelijke uitgevers', uren: 'Binnen (uren)',
  min_signalen: 'Min. signalen', max_per_dag: 'Max. per dag', max_voorstellen: 'Max. voorstellen', periode_minuten: 'Periodiek: elke (minuten)',
};
const FOUT: Record<string, string> = {
  model: 'Kies een bestaand model.', zoeken: 'Deze functie zoekt op het web; dit model kan dat niet (bijvoorbeeld GPT-4.1 nano).',
  modus: 'Kies een modus.', budget: 'Budget tussen $0 en $100.', uitvoer: 'Maximale uitvoer tussen 200 en 32.000 tokens.',
  invoer: 'Maximale invoer tussen 500 en 200.000 tokens.', prijs: 'Van dit model is geen betrouwbare prijs bekend. Vul die eerst in bij Modellen (met bron).',
  onbeschikbaar: 'De provider biedt dit model niet (meer) aan.', systeem: 'De systeeminstructie mag de vaste regels niet opheffen.',
};
const MODELFOUT: Record<string, string> = { id: 'Ongeldige provider of model-ID.', prijs: 'Vul invoer- én uitvoerprijs in (USD per miljoen tokens), of geen van beide.', bron: 'Geef bij een prijs ook de bron (bijv. de prijspagina en datum).' };

/**
 * Eén kader voor tien AI-functies. Ingeklapt: naam, doel, status en besteding. Uitgeklapt: model, modus,
 * instructies, trigger, budget, promptvoorbeeld, test, versies en standaard herstellen. Opslaan is expliciet.
 */
export default async function AiCentrum({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const beheerder = g.rol === 'beheerder';
  const [lijst, alle, gebruik] = await Promise.all([functies(beheerder), modellen(), gebruiksoverzicht()]);
  return (
    <main className="pagina">
      <Kop titel="AI Control Center" sub="Tien functies, één budget" terug="/beheer" />
      {!beheerder && <p className="melding">Alleen beheerders kunnen deze instellingen wijzigen. Je ziet de huidige stand.</p>}
      <AiInstellingen status={z.ai} terug="/beheer/ai" />
      <section className="sectie">
        <h2>Functies</h2>
        <ul className="functie-lijst">
          {lijst.map((f) => <FunctieKaart key={f.def.id} f={f} alle={alle} open={z.taak === f.def.id} beheerder={beheerder}
            melding={z.taak === f.def.id ? (z.opgeslagen ? { goed: 'Opgeslagen als nieuwe versie.' } : z.fout ? { fout: FOUT[z.fout] ?? 'Niet opgeslagen.' } : z.test ? { goed: `Testtaak ${z.test} staat in de wachtrij; het resultaat verschijnt hieronder.` } : null) : null} />)}
        </ul>
      </section>
      <Gebruik g={gebruik} />
      <Modellen alle={alle} beheerder={beheerder} uitslag={z.modellen} opgeslagen={z.model === 'opgeslagen'} fout={z.modelfout ? MODELFOUT[z.modelfout] ?? 'Niet opgeslagen.' : null} />
    </main>
  );
}

function Gebruik({ g }: { g: Awaited<ReturnType<typeof gebruiksoverzicht>> }) {
  const max = Math.max(0.0001, ...g.dagen.map((d) => d.usd));
  return (
    <section className="sectie" id="gebruik">
      <h2>Gebruik en kosten</h2>
      {g.maanden.length === 0 ? <p className="zacht">Nog geen AI-aanroepen geboekt.</p> : (
        <>
          <p className="zacht">Per maand: {g.maanden.map((m) => `${m.maand} ${usd(m.usd)} (${m.n})`).join(' · ')}</p>
          {g.dagen.length > 0 && (
            <div className="staafjes" role="img" aria-label="Kosten per dag, laatste 30 dagen">
              {g.dagen.map((d) => <span key={d.dag} title={`${d.dag}: ${usd(d.usd)}, ${d.n} aanroepen`} style={{ height: `${Math.max(4, (d.usd / max) * 100)}%` }} />)}
            </div>
          )}
          {g.perModel.length > 0 && (
            <table className="tabel">
              <thead><tr><th>Model</th><th>Aanroepen</th><th>Tokens in / cache / uit</th><th>Kosten</th></tr></thead>
              <tbody>{g.perModel.map((m) => <tr key={`${m.provider}:${m.model}`}><td>{m.model}</td><td>{m.n}</td><td>{m.invoer.toLocaleString('nl-NL')} / {m.cache.toLocaleString('nl-NL')} / {m.uitvoer.toLocaleString('nl-NL')}</td><td>{usd(m.usd)}</td></tr>)}</tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

function Modellen({ alle, beheerder, uitslag, opgeslagen, fout }: { alle: Model[]; beheerder: boolean; uitslag?: string; opgeslagen: boolean; fout: string | null }) {
  return (
    <section className="sectie" id="modellen">
      <h2>Modellen</h2>
      <p className="zacht">Prijzen in USD per miljoen tokens (invoer/uitvoer), met bron. Zonder betrouwbare prijs is een model niet te kiezen: NewsZoom verzint geen prijzen.</p>
      {uitslag && <p className="gelukt" role="status">{uitslag.split('|').map((u) => { const [p, a, f] = u.split(':'); return a === 'fout' ? `${p}: ${f}` : `${p}: ${a} modellen gevonden`; }).join(' · ')}</p>}
      {opgeslagen && <p className="gelukt" role="status">Model opgeslagen.</p>}
      {fout && <p className="fout" role="alert">{fout}</p>}
      {beheerder && <form action={modellenOphalen}><button className="chip">Beschikbare modellen ophalen bij OpenAI en Anthropic</button></form>}
      {(['openai', 'anthropic'] as const).map((p) => (
        <details key={p} className="geavanceerd">
          <summary>{p === 'openai' ? 'OpenAI' : 'Anthropic'} ({alle.filter((m) => m.provider === p).length})</summary>
          <ul className="compact-lijst">
            {alle.filter((m) => m.provider === p).map((m) => (
              <li key={m.id}>
                <strong>{m.id}</strong>{' '}
                {m.beschikbaar === false ? <span className="label label-zacht">Niet beschikbaar</span> : m.beschikbaar ? <span className="label">Beschikbaar</span> : <span className="label label-zacht">Niet gecontroleerd</span>}
                {m.handmatig && <span className="label label-zacht">Handmatig</span>}
                <div className="zacht">{m.prijsBekend && m.invoer != null ? `$${m.invoer} / $${m.uitvoer}${m.webzoeken ? ' · kan zoeken' : ''} · bron: ${m.bron}` : 'Geen betrouwbare prijs bekend'}</div>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {beheerder && (
        <details className="geavanceerd">
          <summary>Model handmatig toevoegen of prijs invullen</summary>
          <BewaarFormulier action={modelOpslaan} className="formulier">
            <label>Provider<select name="provider" defaultValue="openai"><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option></select></label>
            <label>Model-ID<input name="model" required maxLength={80} placeholder="bijv. gpt-4.1-mini-2025-04-14" /></label>
            <div className="velden-rij">
              <label>Invoer ($/MTok)<input name="prijs_invoer" inputMode="decimal" /></label>
              <label>Uitvoer ($/MTok)<input name="prijs_uitvoer" inputMode="decimal" /></label>
              <label>Cache lezen ($/MTok)<input name="prijs_cache" inputMode="decimal" /></label>
            </div>
            <label>Bron van de prijs<input name="prijs_bron" maxLength={200} placeholder="bijv. openai.com/api/pricing, november 2026" /></label>
            <label className="keuze"><input type="checkbox" name="webzoeken" /><span>Kan op het web zoeken</span></label>
          </BewaarFormulier>
        </details>
      )}
    </section>
  );
}

function FunctieKaart({ f, alle, open, beheerder, melding }: { f: Functie; alle: Model[]; open: boolean; beheerder: boolean; melding: { goed?: string; fout?: string } | null }) {
  const c = f.config;
  const budget = Number(c.budget_usd);
  const status = !c.aan || c.modus === 'uit' ? 'Uit' : MODUS[c.modus as keyof typeof MODUS];
  return (
    <li id={f.def.id}>
      <details className="functie" open={open}>
        <summary>
          <span className="functie-kop">
            <strong>{f.def.naam}</strong>
            <span className={`label${status === 'Uit' ? ' label-zacht' : ''}`}>{status}</span>
          </span>
          <span className="zacht functie-sub">{f.def.doel}</span>
          <span className="zacht functie-sub">{c.model} · {usd(f.besteed.usd)} van {usd(budget)} deze maand · {f.besteed.aanroepen} aanroepen</span>
        </summary>
        <p className="zacht functie-sub">Gebruik deze maand: {f.besteed.invoer.toLocaleString('nl-NL')} tokens in, {f.besteed.uitvoer.toLocaleString('nl-NL')} uit. Geschat per aanroep: {f.geschat ? `${usd(f.geschat.typisch)} gewoonlijk, hooguit ${usd(f.geschat.max)}` : 'onbekend (geen prijs)'}.</p>
        {melding?.goed && <p className="gelukt" role="status">{melding.goed}</p>}
        {melding?.fout && <p className="fout" role="alert">{melding.fout}</p>}
        {(() => {
          const nu = alle.find((m) => m.provider === c.provider && m.id === c.model);
          const goedkoper = alle
            .filter((m) => m.provider === c.provider && m.prijsBekend && m.beschikbaar !== false && (f.def.maxZoek === 0 || m.webzoeken) && m.invoer != null && m.uitvoer != null)
            .sort((a, b) => (a.invoer! + a.uitvoer!) - (b.invoer! + b.uitvoer!))[0];
          return nu?.invoer != null && goedkoper && goedkoper.id !== c.model && (goedkoper.invoer! + goedkoper.uitvoer!) * 2 < nu.invoer + nu.uitvoer!
            ? <p className="zacht functie-sub">Zuiniger alternatief: {goedkoper.id} (${goedkoper.invoer}/${goedkoper.uitvoer} per MTok).</p> : null;
        })()}
        <p className="zacht functie-sub">Trigger: {f.def.trigger}. Aanbevolen niveau: {NIVEAU[f.def.niveau]}{f.aanbevolen ? ` (${f.aanbevolen})` : ''}.{f.def.maxZoek > 0 ? ` Zoekt op het web (max. ${f.def.maxZoek} zoekopdrachten).` : ' Zoekt niet op het web.'}</p>
        {beheerder ? (
          <BewaarFormulier action={taakOpslaan} className="formulier" extraKnoppen={null}>
            <input type="hidden" name="taak" value={f.def.id} />
            <fieldset className="filtergroep">
              <legend>Modus</legend>
              <div className="keuzes">
                {Object.entries(MODUS).filter(([k]) => k !== 'automatisch' || !f.def.essentieel || f.def.id === 'dossier').map(([k, n]) => (
                  <label key={k} className="keuze"><input type="radio" name="modus" value={k} defaultChecked={(c.aan ? c.modus : 'uit') === k} /><span>{n}</span></label>
                ))}
              </div>
            </fieldset>
            <label>Model
              <select name="model" defaultValue={`${c.provider}:${c.model}`}>
                {['openai', 'anthropic'].map((p) => (
                  <optgroup key={p} label={p === 'openai' ? 'OpenAI' : 'Anthropic'}>
                    {alle.filter((m) => m.provider === p).map((m) => (
                      <option key={m.id} value={`${p}:${m.id}`} disabled={(f.def.maxZoek > 0 && !m.webzoeken) || !m.prijsBekend || m.beschikbaar === false}>
                        {m.id} · {NIVEAU[m.niveau] ?? m.niveau} · {m.prijsBekend ? `$${m.invoer}/$${m.uitvoer} per MTok` : 'prijs onbekend'}{m.id === f.aanbevolen ? ' · aanbevolen' : ''}{f.def.maxZoek > 0 && !m.webzoeken ? ' · kan niet zoeken' : ''}{m.beschikbaar === false ? ' · niet beschikbaar' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <details className="geavanceerd">
              <summary>Ander model-ID invoeren</summary>
              <div className="velden-rij">
                <label>Provider<select name="provider_handmatig" defaultValue={c.provider}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option></select></label>
                <label>Model-ID<input name="model_handmatig" maxLength={80} placeholder="leeg = keuze hierboven" /></label>
              </div>
              <p className="zacht">Alleen te bewaren als er een betrouwbare prijs voor dit model bekend is (zie Modellen).</p>
            </details>
            <details className="geavanceerd">
              <summary>Instructies, trigger en limieten</summary>
              <label>Systeeminstructie (vervangt de standaard taakinstructie; vaste regels en formaat blijven)
                <textarea name="systeem_instructies" rows={5} maxLength={4000} defaultValue={c.systeem_instructies ?? ''} placeholder={f.def.instructies} />
              </label>
              <label>Taaksjabloon (extra opdracht achter de invoer)
                <textarea name="taak_sjabloon" rows={3} maxLength={2000} defaultValue={c.taak_sjabloon ?? ''} placeholder="bijv. Let extra op Amsterdamse onderwerpen." />
              </label>
              <label>Eigen instructies (aanvullend; de vaste regels gaan voor)
                <textarea name="instructies" rows={3} maxLength={4000} defaultValue={c.instructies} />
              </label>
              <PromptVoorbeeld voor={f.delen.voor} na={f.delen.na} />
              <div className="velden-rij">
                {Object.keys(f.def.standaard.trigger).map((k) => (
                  <label key={k}>{TRIGGER[k] ?? k}<input type="number" min={1} name={`trigger_${k}`} defaultValue={Number((c.trigger as Record<string, number>)?.[k] ?? (f.def.standaard.trigger as Record<string, number>)[k])} /></label>
                ))}
                <label>{TRIGGER.periode_minuten}<input type="number" min={15} max={10080} name="trigger_periode_minuten" defaultValue={Number((c.trigger as Record<string, number>)?.periode_minuten ?? 360)} /></label>
                <label>Maandbudget ($)<input name="budget_usd" inputMode="decimal" defaultValue={String(budget)} /></label>
                <label>Max. invoer (tokens)<input type="number" name="max_invoer" min={500} max={200000} defaultValue={c.max_invoer ?? 20000} /></label>
                <label>Max. uitvoer (tokens)<input type="number" name="max_uitvoer" min={200} max={32000} defaultValue={c.max_uitvoer} /></label>
              </div>
            </details>
          </BewaarFormulier>
        ) : (
          <p className="zacht">Model {c.provider}/{c.model} · budget {usd(budget)} · max. {c.max_uitvoer} tokens uitvoer.</p>
        )}
        {beheerder && (
          <div className="knoppenrij">
            <form action={taakTesten}><input type="hidden" name="taak" value={f.def.id} /><button className="chip">Test uitvoeren</button></form>
            <form action={taakHerstellen}><input type="hidden" name="taak" value={f.def.id} /><button className="chip chip-zacht">Standaard herstellen</button></form>
          </div>
        )}
        {f.versies.length > 0 && (
          <details className="geavanceerd">
            <summary>Versies ({f.versies.length}) · nu versie {c.versie}</summary>
            <ul className="compact-lijst">
              {f.versies.map((v) => (
                <li key={v.versie}>
                  v{v.versie} · {wanneer(new Date(v.gewijzigd_at).toISOString())} · {String(v.config.model)} · {String(v.config.modus)}
                  {beheerder && v.versie !== c.versie && (
                    <form action={taakHerstellen}><input type="hidden" name="taak" value={f.def.id} /><input type="hidden" name="versie" value={v.versie} /><button className="chip">Terugzetten</button></form>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {f.recent.length > 0 && (
          <details className="geavanceerd">
            <summary>Laatste uitvoeringen</summary>
            <ul className="compact-lijst">
              {f.recent.map((r) => (
                <li key={r.id}>
                  <span className={r.status === 'mislukt' ? 'fout' : ''}>{r.status}</span>{r.test && <span className="label label-zacht">Test</span>} · {wanneer(new Date(r.aangemaakt_at).toISOString())}
                  {r.model && ` · ${r.model}`}{r.prompt_versie != null && ` · prompt v${r.prompt_versie}`}{r.kosten_usd != null && ` · ${usd(Number(r.kosten_usd))}`}
                  {r.fout && <div className="zacht">{r.fout}</div>}
                  {r.uitvoer != null && <details><summary className="zacht">Uitvoer</summary><pre className="uitvoer">{JSON.stringify(r.uitvoer, null, 1).slice(0, 2000)}</pre></details>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </details>
    </li>
  );
}
