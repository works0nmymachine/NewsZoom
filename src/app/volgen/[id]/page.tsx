import Link from 'next/link';
import { notFound } from 'next/navigation';
import { afbakeningOpslaan, verhaalOntvolgen } from '@/app/acties-lezer';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { vereisGebruiker } from '@/lib/sessie';
import { versiesVan } from '../../../../scripts/ai/instructies.mjs';
import { lijnDetail, type Artikel } from '@/lib/verhaallijnen';
import { wanneer, wanneerKort } from '@/lib/weergave';

export const metadata = { title: 'Afbakening · NewsZoom' };

const BRON = { voorlopig: 'Voorlopig (uit de titel)', 'ai-concept': 'Concept van NewsZoom', gebruiker: 'Door jou opgeslagen' } as const;

/**
 * Afbakening van een gevolgd verhaal, naast voorbeelden die erbij horen en die er (net) buiten vallen.
 * Bewerken gebeurt hier inline; pas Opslaan maakt het definitief. Elke opslag is een nieuwe versie.
 */
export default async function Afbakening({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ opgeslagen?: string; fout?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const g = await vereisGebruiker();
  const d = await lijnDetail(Number(id), g.id);
  if (!d) notFound();
  const { lijn, afbakening } = d;
  const concept = lijn.status === 'concept';
  const instructies = (await versiesVan(pool(), g.id, 'verhaallijn', String(lijn.id)).catch(() => [])) as { versie: number; tekst: string; aangemaakt_at: Date }[];
  return (
    <main className="pagina">
      <Kop titel={lijn.titel} sub={lijn.soort === 'interesse' ? 'Brede interesse' : 'Lopend verhaal'} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: 'Volgen', href: '/volgen' }]} />
      <nav className="snel-links">
        <Link className="chip" href={`/dossier/${encodeURIComponent(`verhaallijn:${lijn.id}`)}`}>Dossier</Link>
        {lijn.verhaal_ref && <Link className="chip" href={`/verhaal/${lijn.verhaal_ref}`}>Verhaalpagina</Link>}
        <span className="zacht">{d.totaal} gekoppelde artikelen</span>
      </nav>
      {concept && <p className="melding" role="status"><strong>Conceptafbakening.</strong> Je volgt dit al. {BRON[d.bron]}. Controleer de afbakening en voorbeelden en sla op; tot dan blijft het een concept.</p>}
      {z.opgeslagen && <p className="gelukt" role="status">Opgeslagen als versie {lijn.versie}.</p>}
      {z.fout === 'trefwoorden' && <p className="fout">Geef minstens één trefwoord.</p>}
      {z.fout === 'instructie' && <p className="fout">De AI-instructie is niet bewaard: hooguit 2000 tekens, en ze mag de vaste regels niet opheffen.</p>}

      <BewaarFormulier action={afbakeningOpslaan} className="formulier afbakening" opslaanTekst={concept ? 'Afbakening opslaan' : 'Opslaan'}>
        <input type="hidden" name="id" value={lijn.id} />
        <label>Naam<input name="titel" defaultValue={lijn.titel} maxLength={200} /></label>
        <label>Omschrijving<textarea name="omschrijving" rows={2} maxLength={1000} defaultValue={lijn.omschrijving} /></label>
        <div className="twee-kolommen">
          <label>Hoort erbij (één per regel)<textarea name="omvat" rows={3} defaultValue={afbakening.omvat.join('\n')} /></label>
          <label>Hoort er niet bij<textarea name="uitgesloten" rows={3} defaultValue={afbakening.uitgesloten.join('\n')} /></label>
          <label>Trefwoorden (komma&apos;s)<textarea name="trefwoorden" rows={2} defaultValue={afbakening.trefwoorden.join(', ')} /></label>
          <label>Uitsluitwoorden<textarea name="uitsluiten" rows={2} defaultValue={afbakening.uitsluiten.join(', ')} /></label>
          <label>Personen en organisaties<textarea name="entiteiten" rows={2} defaultValue={(afbakening.entiteiten ?? []).join(', ')} /></label>
          <label>Locaties<textarea name="locaties" rows={2} defaultValue={(afbakening.locaties ?? []).join(', ')} /></label>
        </div>
        <details className="geavanceerd">
          <summary>Historische context en AI-instructie</summary>
          <label>Historische context<textarea name="context" rows={3} maxLength={2000} defaultValue={afbakening.context ?? ''} /></label>
          <label>AI-instructie voor dit verhaal (aanvullend op de globale; geldt voor koppelen, dossier en impact)
            <textarea name="ai_instructie" rows={2} maxLength={2000} defaultValue={instructies[0]?.tekst ?? ''} placeholder="bijv. Leg de nadruk op humanitaire gevolgen." />
          </label>
          {instructies.length > 0 && <p className="zacht">Versie {instructies[0].versie}{instructies.length > 1 ? ` · eerdere: ${instructies.slice(1, 4).map((i) => `v${i.versie} “${i.tekst.slice(0, 40)}”`).join(', ')}` : ''}</p>}
        </details>
        <label className="inline">Voorbeelden per kant
          <select name="voorbeelden_aantal" defaultValue={String(lijn.voorbeelden_aantal)}>{[3, 5, 8, 10].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <p className="zacht">Hieronder {lijn.voorbeelden_aantal} voorbeelden die erbij horen en {lijn.voorbeelden_aantal} die er buiten vallen (afgewezen of bijna-treffers). Zet ze om als het niet klopt; dat telt alleen voor dit verhaal.</p>
        <Voorbeelden titel="Hoort erbij" lijst={d.voorbeeldenIn.map((a) => ({ ...a, stand: 'in' as const }))} />
        <Voorbeelden titel="Valt erbuiten" lijst={d.voorbeeldenUit.map((a) => ({ ...a, stand: a.afgewezen ? 'uit' as const : 'open' as const }))} />
      </BewaarFormulier>

      <details className="blok sectie">
        <summary><strong>Versies ({d.versies.length})</strong></summary>
        <ul className="compact-lijst">
          {d.versies.map((v) => <li key={v.versie}>v{v.versie} · {BRON[v.bron as keyof typeof BRON] ?? v.bron} · {wanneer(new Date(v.at).toISOString())} · {v.afbakening.trefwoorden.slice(0, 6).join(', ')}</li>)}
        </ul>
      </details>
      <form action={verhaalOntvolgen}>
        <input type="hidden" name="id" value={lijn.id} />
        <button className="knop knop-klein knop-zacht">Niet meer volgen</button>
      </form>
    </main>
  );
}

function Voorbeelden({ titel, lijst }: { titel: string; lijst: (Artikel & { stand: 'in' | 'uit' | 'open' })[] }) {
  return (
    <fieldset className="voorbeelden">
      <legend>{titel} ({lijst.length})</legend>
      {lijst.length === 0 && <p className="zacht">Nog geen voorbeelden.</p>}
      {lijst.map((a) => (
        <div key={a.id} className="voorbeeld-rij">
          <span className="voorbeeld-titel"><a href={`/a/feed-${a.id}`} target="_blank" rel="noopener noreferrer">{a.titel}</a> <span className="zacht">{a.uitgever} · {wanneerKort(a.gepubliceerd)}</span></span>
          <span className="segment" role="radiogroup" aria-label={`Hoort “${a.titel}” erbij?`}>
            <label className="segment-keuze"><input type="radio" name={`voorbeeld_${a.id}`} value="in" defaultChecked={a.stand === 'in'} /><span>Erbij</span></label>
            <label className="segment-keuze"><input type="radio" name={`voorbeeld_${a.id}`} value="uit" defaultChecked={a.stand === 'uit'} /><span>Niet</span></label>
          </span>
        </div>
      ))}
    </fieldset>
  );
}
