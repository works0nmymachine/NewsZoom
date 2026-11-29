import Link from 'next/link';
import { notFound } from 'next/navigation';
import { verhaalAanpassen, verhaalBeheer } from '@/app/acties-beheer';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { inhoudMetFeeds } from '@/lib/feeds';
import { inhoud } from '@/lib/inhoud';
import { vereisGebruiker } from '@/lib/sessie';
import { schrijfTrefwoorden } from '@/lib/verhalen-beheer';
import { wanneerKort } from '@/lib/weergave';

export const metadata = { title: 'Verhaal bewerken · NewsZoom' };

/** Eén verhaal bekijken en bewerken: naam, omschrijving, onderwerpen, Nederland/Wereld/Lokaal en trefwoorden. */
export default async function VerhaalBewerken({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ opgeslagen?: string; fout?: string; herstel?: string; origineel?: string }> }) {
  const [{ id: ruw }, z] = await Promise.all([params, searchParams]);
  const id = decodeURIComponent(ruw);
  const g = await vereisGebruiker();
  const beheerder = g.rol === 'beheerder';
  const orig = inhoud().verhalen.get(id);
  if (!orig) notFound();
  const i = await inhoudMetFeeds();
  const v = i.verhalen.get(id);
  const aanpassing = (await pool().query(`SELECT verwijderd, gewijzigd_at FROM nz_verhaal_aanpassingen WHERE verhaal = $1`, [id]).catch(() => ({ rows: [] }))).rows[0];
  const huidig = v ?? orig;
  const berichten = i.items.filter((x) => x.verhaal === id && x.herkomst === 'feed').sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 8);
  const onderwerpen = [...i.onderwerpen.values()].sort((a, b) => a.naam.localeCompare(b.naam));
  return (
    <main className="pagina">
      <Kop titel={huidig.titel} sub={aanpassing?.verwijderd ? 'Verwijderd' : aanpassing ? 'Bewerkt' : 'Origineel uit de voorbeeldset'} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: 'Verhalen', href: '/verhalen' }]} />
      {z.opgeslagen && <p className="gelukt" role="status">Opgeslagen. Nieuwe en bestaande berichten krijgen het label volgens de nieuwe trefwoorden.</p>}
      {z.herstel && <p className="gelukt" role="status">Hersteld.</p>}
      {z.origineel && <p className="gelukt" role="status">Teruggezet naar het origineel.</p>}
      {z.fout === 'titel' && <p className="fout">Geef het verhaal een naam.</p>}
      {aanpassing?.verwijderd && (
        <div className="melding">Dit verhaal is verwijderd: het label verschijnt nergens.{beheerder && <> <form action={verhaalBeheer} className="inline-form"><input type="hidden" name="id" value={id} /><input type="hidden" name="wat" value="herstel" /><button className="chip">Herstellen</button></form></>}</div>
      )}
      {!aanpassing?.verwijderd && <p className="snel-links"><Link className="chip" href={`/verhaal/${encodeURIComponent(id)}`}>Verhaalpagina openen</Link></p>}

      <section className="sectie">
        <h2>Berichten met dit label nu ({berichten.length})</h2>
        {berichten.length === 0 ? <p className="zacht">Op dit moment geen berichten van de afgelopen week.</p> : (
          <ul className="compact-lijst">{berichten.map((b) => <li key={b.id}>{b.titel} <span className="zacht">· {i.bronnen.get(b.bron)?.naam ?? b.bron} · {wanneerKort(b.gepubliceerd)}</span></li>)}</ul>
        )}
      </section>

      {beheerder ? (
        <BewaarFormulier action={verhaalAanpassen} className="formulier sectie">
          <input type="hidden" name="id" value={id} />
          <label>Naam<input name="titel" required maxLength={200} defaultValue={huidig.titel} /></label>
          <label>Omschrijving (laatste ontwikkeling)<textarea name="omschrijving" rows={3} maxLength={1000} defaultValue={huidig.laatsteOntwikkeling} /></label>
          <fieldset className="filtergroep"><legend>Waar</legend><div className="keuzes">
            {[['nederland', 'Nederland'], ['wereld', 'Wereld'], ['lokaal', 'Lokaal']].map(([k, n]) => <label key={k} className="keuze"><input type="radio" name="reikwijdte" value={k} defaultChecked={huidig.reikwijdte === k} /><span>{n}</span></label>)}
          </div></fieldset>
          <fieldset className="filtergroep"><legend>Onderwerpen</legend><div className="keuzes">
            {onderwerpen.map((o) => <label key={o.id} className="keuze"><input type="checkbox" name="onderwerp" value={o.id} defaultChecked={huidig.onderwerpen.includes(o.id)} /><span>{o.naam}</span></label>)}
          </div></fieldset>
          <label>Trefwoorden
            <textarea name="trefwoorden" rows={6} defaultValue={schrijfTrefwoorden(huidig.koppel)} />
          </label>
          <p className="zacht">Eén regel per combinatie. Een bericht krijgt het label als alle woorden van één regel erin staan: een los woord moet in de kop staan, een combinatie van twee of meer woorden mag ook in de inleiding staan. Voorbeeld: <code>Oekraïne</code> of <code>Poetin, vredesplan</code>. Leeg = geen nieuwe berichten meer koppelen.</p>
        </BewaarFormulier>
      ) : (
        <p className="zacht">Alleen een beheerder kan verhalen bewerken. Wil je dit verhaal niet zien? Kies ⋯ → Niet interessant bij een bericht.</p>
      )}

      {beheerder && (
        <div className="knoppenrij sectie">
          {!aanpassing?.verwijderd && <form action={verhaalBeheer}><input type="hidden" name="id" value={id} /><input type="hidden" name="wat" value="verwijder" /><button className="knop knop-klein knop-zacht">Verhaal verwijderen</button></form>}
          {aanpassing && !aanpassing.verwijderd && <form action={verhaalBeheer}><input type="hidden" name="id" value={id} /><input type="hidden" name="wat" value="origineel" /><button className="chip chip-zacht">Terug naar origineel</button></form>}
        </div>
      )}
    </main>
  );
}
