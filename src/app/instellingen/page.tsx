import Link from 'next/link';
import { cookies } from 'next/headers';
import { gebiedKiezen, themaKiezen } from '@/app/acties';
import { onderwerpInstructieOpslaan, snelkoppelingInstellen, weergaveOpslaan } from '@/app/acties-lezer';
import { huidigeInstructies } from '../../../scripts/ai/instructies.mjs';
import { ONDERWERPEN } from '@/lib/herkenning';
import { AiInstellingen } from '@/components/ai-instellingen';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { pool } from '@/lib/db';
import { SNELACTIES } from '@/lib/snelkoppelingen';
import { snelkoppelingenVoor } from '@/lib/secties';
import { Icoon } from '@/components/iconen';
import { OfflineInstelling } from '@/components/offline-instelling';
import { Kop } from '@/components/kop';
import { OpslaanKnop } from '@/components/opslaan-knop';
import { GEBIEDEN } from '@/lib/gebieden';
import { instellingenVan } from '@/lib/instellingen';
import { vereisGebruiker } from '@/lib/sessie';
import pakket from '../../../package.json';

export const metadata = { title: 'Instellingen · NewsZoom' };

export default async function Instellingen({ searchParams }: { searchParams: Promise<{ ai?: string; weergave?: string; instructie?: string; instructiefout?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const snel = await snelkoppelingenVoor(g.id, 'vandaag');
  const gebruik = (await pool().query(`SELECT actie, aantal, vastgepind FROM nz_actiegebruik WHERE gebruiker = $1 AND scherm = 'vandaag'`, [g.id]).catch(() => ({ rows: [] }))).rows as { actie: string; aantal: number; vastgepind: boolean }[];
  const [instellingen, jar] = await Promise.all([instellingenVan(g.id), cookies()]);
  const thema = jar.get('nz_thema')?.value ?? 'zon';
  const instructies = (await huidigeInstructies(pool(), g.id, 'onderwerp').catch(() => [])) as { doel: string; tekst: string; versie: number }[];
  const commit = process.env.APP_COMMIT?.slice(0, 7);
  return (
    <main className="pagina">
      <Kop titel="Instellingen" terug="/" />

      <section className="sectie">
        <h2>Weergave</h2>
        <form action={themaKiezen} className="blok">
          <fieldset className="filtergroep" style={{ marginBottom: '0.5rem' }}>
            <legend>Thema</legend>
            <div className="keuzes">
              {[['systeem', 'Zoals systeem'], ['zon', 'Automatisch op basis van zon (gekozen gebied)'], ['licht', 'Licht'], ['donker', 'Donker']].map(([k, naam]) => (
                <label key={k} className="keuze"><input type="radio" name="thema" value={k} defaultChecked={thema === k} /><span>{naam}</span></label>
              ))}
            </div>
          </fieldset>
          <p className="zacht">Bij Zon bepaalt je gebied voor lokaal nieuws wanneer het licht of donker wordt. Zonder gekozen gebied geldt Amsterdam; er is geen GPS-toegang nodig.</p>
          <OpslaanKnop />
        </form>
      </section>

      <section className="sectie">
        <h2>Lokaal nieuws</h2>
        <form action={gebiedKiezen} className="blok">
          <fieldset className="filtergroep" style={{ marginBottom: '0.5rem' }}>
            <legend>Gebied op Vandaag</legend>
            <div className="keuzes">
              {GEBIEDEN.map((x) => <label key={x.id} className="keuze"><input type="radio" name="gebied" value={x.id} defaultChecked={instellingen.gebied?.id === x.id} /><span>{x.naam}</span></label>)}
              <label className="keuze"><input type="radio" name="gebied" value="geen" defaultChecked={!instellingen.gebied} /><span>Geen</span></label>
            </div>
          </fieldset>
          <OpslaanKnop />
        </form>
      </section>

      <section className="sectie" id="weergave">
        <h2>Lezen</h2>
        {z.weergave && <p className="gelukt" role="status">Opgeslagen.</p>}
        <BewaarFormulier action={weergaveOpslaan} className="formulier blok">
          <fieldset className="filtergroep"><legend>Volgorde op Vandaag</legend><div className="keuzes">
            <label className="keuze"><input type="radio" name="sortering" value="nieuwste" defaultChecked={instellingen.sortering === 'nieuwste'} /><span>Nieuwste eerst</span></label>
            <label className="keuze"><input type="radio" name="sortering" value="relevant" defaultChecked={instellingen.sortering === 'relevant'} /><span>Meest relevant</span></label>
            <label className="keuze"><input type="radio" name="sortering" value="belang" defaultChecked={instellingen.sortering === 'belang'} /><span>Belang</span></label>
          </div></fieldset>
          <fieldset className="filtergroep"><legend>Lettergrootte</legend><div className="keuzes">
            {[['klein', 'Klein'], ['normaal', 'Normaal'], ['groot', 'Groot']].map(([k, n]) => (
              <label key={k} className="keuze"><input type="radio" name="lettergrootte" value={k} defaultChecked={instellingen.lettergrootte === k} /><span>{n}</span></label>
            ))}
          </div></fieldset>
          <label className="keuze"><input type="checkbox" name="afbeeldingen" defaultChecked={instellingen.afbeeldingen} /><span>Kleine afbeeldingen tonen (standaard alleen tekst)</span></label>
          <label className="keuze"><input type="checkbox" name="geschiedenis" defaultChecked={instellingen.geschiedenis} /><span>Leesgeschiedenis bijhouden</span></label>
          <label className="keuze"><input type="checkbox" name="meldingen_breaking" defaultChecked={instellingen.meldingen_breaking} /><span>Melding bij breaking news (in de app)</span></label>
          <label>Straal voor lokaal nieuws en agenda (km)<input type="number" name="straal_km" min={1} max={300} defaultValue={instellingen.straal_km} /></label>
        </BewaarFormulier>
        <p className="zacht"><Link href="/instellingen/secties">Secties van Vandaag aanpassen</Link> · <Link href="/volgen">Gevolgde verhalen</Link></p>
      </section>

      <section className="sectie" id="snelkoppelingen">
        <h2>Snelkoppelingen</h2>
        <p className="zacht">Acties die je vaak via ⋯ gebruikt, verschijnen vanzelf als knop op de kaarten (hooguit twee, op een vaste plek). Vastpinnen kan ook.</p>
        <ul className="compact-lijst">
          {(Object.keys(SNELACTIES) as (keyof typeof SNELACTIES)[]).map((a) => {
            const u = gebruik.find((x) => x.actie === a);
            return (
              <li key={a}>
                <form action={snelkoppelingInstellen} className="regelrij">
                  <input type="hidden" name="scherm" value="vandaag" /><input type="hidden" name="actie" value={a} />
                  <span className="regelrij-doel">{SNELACTIES[a]} <span className="zacht">{u ? `${u.aantal}× gebruikt` : 'niet gebruikt'}{snel.includes(a) ? ' · nu als knop' : ''}</span></span>
                  <button className="chip" name="wat" value={u?.vastgepind ? 'los' : 'pin'} aria-pressed={!!u?.vastgepind}>{u?.vastgepind ? 'Vastgepind' : 'Vastpinnen'}</button>
                </form>
              </li>
            );
          })}
        </ul>
        <form action={snelkoppelingInstellen}><input type="hidden" name="scherm" value="vandaag" /><button className="chip chip-zacht" name="wat" value="reset">Alles terugzetten</button></form>
      </section>

      <AiInstellingen status={z.ai} />

      <section className="sectie" id="ai-instructies">
        <h2>AI-instructies per onderwerp</h2>
        <p className="zacht">Aanvullend op de globale instructies, bijvoorbeeld voor relevantie. Instructies per sectie stel je in bij de sectie; per gevolgd verhaal bij de afbakening.</p>
        {z.instructie && <p className="gelukt" role="status">Opgeslagen als nieuwe versie.</p>}
        {z.instructiefout && <p className="fout" role="alert">Niet opgeslagen: {z.instructiefout === 'onderwerp' ? 'kies een onderwerp.' : 'hooguit 2000 tekens, en de vaste regels opheffen mag niet.'}</p>}
        {instructies.length > 0 && (
          <ul className="compact-lijst">{instructies.map((i) => <li key={i.doel}><strong>{ONDERWERPEN.find((o) => o.id === i.doel)?.naam ?? i.doel}</strong> <span className="zacht">v{i.versie}</span><div className="zacht">{i.tekst}</div></li>)}</ul>
        )}
        <BewaarFormulier action={onderwerpInstructieOpslaan} className="formulier blok">
          <label>Onderwerp<select name="onderwerp" defaultValue="">{[<option key="" value="" disabled>Kies…</option>, ...ONDERWERPEN.map((o) => <option key={o.id} value={o.id}>{o.naam}</option>)]}</select></label>
          <label>Instructie (leeg = wissen)<textarea name="tekst" rows={2} maxLength={2000} placeholder="bijv. Vooral Europees klimaatbeleid, geen weerberichten." /></label>
        </BewaarFormulier>
      </section>
      {g.rol === 'beheerder' && <p className="snel-links"><Link className="chip" href="/beheer/ai">AI Control Center</Link><Link className="chip" href="/beheer/bronnen">Bronnen beoordelen</Link><Link className="chip" href="/beheer">Monitoring</Link></p>}

      <section className="sectie">
        <h2>Nieuws</h2>
        <ul className="bronlijst">
          <li><Link className="menu-item" href="/filters"><Icoon naam="filter" />Mijn filters</Link></li>
          <li><Link className="menu-item" href="/start"><Icoon naam="ster" />Onderwerpen opnieuw kiezen</Link></li>
          <li><Link className="menu-item" href="/bronnen"><Icoon naam="bronnen" />Bronnen per doel: status en toevoegen</Link></li>
        </ul>
      </section>

      <OfflineInstelling gebruiker={g.id} />
      <section className="sectie">
        <h2>Account</h2>
        <div className="blok">
          <p>Ingelogd als <strong>{g.email ?? 'testgebruiker'}</strong> (craftstudio-account).</p>
          <form action="/uitloggen" method="post"><button className="knop knop-klein"><Icoon naam="uitloggen" grootte={16} />Uitloggen</button></form>
        </div>
      </section>

      <p className="zacht">NewsZoom {pakket.version}{commit ? ` · ${commit}` : ''}</p>
    </main>
  );
}
