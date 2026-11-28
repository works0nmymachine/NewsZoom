import { taakHerstellen, taakOpslaan, taakTesten } from '@/app/acties-beheer';
import { AiInstellingen } from '@/components/ai-instellingen';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { PromptVoorbeeld } from '@/components/prompt-voorbeeld';
import { functies, modellen, type Functie, type Model } from '@/lib/ai-centrum';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'AI Control Center · NewsZoom' };

type Zoek = Promise<{ taak?: string; opgeslagen?: string; fout?: string; test?: string; ai?: string }>;

const usd = (x: number) => `$${x.toFixed(x < 1 ? 3 : 2)}`;
const MODUS = { automatisch: 'Automatisch', 'op-verzoek': 'Op verzoek', uit: 'Uit' } as const;
const NIVEAU = { zuinig: 'Zuinig', gebalanceerd: 'Gebalanceerd', geavanceerd: 'Geavanceerd' } as Record<string, string>;
const TRIGGER: Record<string, string> = {
  interval_minuten: 'Elke (minuten)', batch: 'Artikelen per aanroep', min_bronnen: 'Min. onafhankelijke uitgevers', uren: 'Binnen (uren)',
  min_signalen: 'Min. signalen', max_per_dag: 'Max. per dag', max_voorstellen: 'Max. voorstellen',
};
const FOUT: Record<string, string> = {
  model: 'Kies een bestaand model.', zoeken: 'Deze functie zoekt op het web; dit model kan dat niet (bijvoorbeeld GPT-4.1 nano).',
  modus: 'Kies een modus.', budget: 'Budget tussen $0 en $100.', uitvoer: 'Maximale uitvoer tussen 200 en 32.000 tokens.',
};

/**
 * Eén kader voor tien AI-functies. Ingeklapt: naam, doel, status en besteding. Uitgeklapt: model, modus,
 * instructies, trigger, budget, promptvoorbeeld, test, versies en standaard herstellen. Opslaan is expliciet.
 */
export default async function AiCentrum({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const beheerder = g.rol === 'beheerder';
  const [lijst, alle] = await Promise.all([functies(), Promise.resolve(modellen())]);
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
    </main>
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
        {melding?.goed && <p className="gelukt" role="status">{melding.goed}</p>}
        {melding?.fout && <p className="fout" role="alert">{melding.fout}</p>}
        <p className="zacht">Trigger: {f.def.trigger}. Aanbevolen niveau: {NIVEAU[f.def.niveau]}{f.aanbevolen ? ` (${f.aanbevolen})` : ''}.{f.def.maxZoek > 0 ? ` Zoekt op het web (max. ${f.def.maxZoek} zoekopdrachten).` : ' Zoekt niet op het web.'}</p>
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
                      <option key={m.id} value={`${p}:${m.id}`} disabled={f.def.maxZoek > 0 && !m.webzoeken}>
                        {m.id} · {NIVEAU[m.niveau] ?? m.niveau} · ${m.invoer}/${m.uitvoer} per MTok{m.id === f.aanbevolen ? ' · aanbevolen' : ''}{f.def.maxZoek > 0 && !m.webzoeken ? ' · kan niet zoeken' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <details className="geavanceerd">
              <summary>Instructies, trigger en limieten</summary>
              <label>Eigen instructies (aanvullend; de vaste regels gaan voor)
                <textarea name="instructies" rows={4} maxLength={4000} defaultValue={c.instructies} placeholder={f.def.instructies} />
              </label>
              <PromptVoorbeeld voor={f.delen.voor} na={f.delen.na} />
              <div className="velden-rij">
                {Object.keys(f.def.standaard.trigger).map((k) => (
                  <label key={k}>{TRIGGER[k] ?? k}<input type="number" min={1} name={`trigger_${k}`} defaultValue={Number((c.trigger as Record<string, number>)?.[k] ?? (f.def.standaard.trigger as Record<string, number>)[k])} /></label>
                ))}
                <label>Maandbudget ($)<input name="budget_usd" inputMode="decimal" defaultValue={String(budget)} /></label>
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
