import Link from 'next/link';
import { notFound } from 'next/navigation';
import { verhaalAanpassen, verhaalBeheer } from '@/app/acties-beheer';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { inhoudMetFeeds } from '@/lib/feeds';
import { inhoud } from '@/lib/inhoud';
import { vereisGebruiker } from '@/lib/sessie';
import { VerhaalVelden } from '@/components/verhaal-velden';
import { pasAanpassingenToe } from '@/lib/verhalen-beheer';
import { wanneerKort } from '@/lib/weergave';

export const metadata = { title: 'Verhaal bewerken · NewsZoom' };

/** Eén verhaal bekijken en bewerken: naam, omschrijving, onderwerpen, Nederland/Wereld/Lokaal en trefwoorden. */
export default async function VerhaalBewerken({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ opgeslagen?: string; gemaakt?: string; fout?: string; herstel?: string; origineel?: string }> }) {
  const [{ id: ruw }, z] = await Promise.all([params, searchParams]);
  const id = decodeURIComponent(ruw);
  const g = await vereisGebruiker();
  const beheerder = g.rol === 'beheerder';
  const i = await inhoudMetFeeds();
  const v = i.verhalen.get(id);
  const aanpassing = (await pool().query(`SELECT * FROM nz_verhaal_aanpassingen WHERE verhaal = $1`, [id]).catch(() => ({ rows: [] }))).rows[0];
  const eigen = !!aanpassing?.eigen;
  // Een verwijderd eigen verhaal staat nergens meer in de lijst; hier nog wel, zodat herstellen kan.
  const huidig = v ?? inhoud().verhalen.get(id) ?? (eigen ? pasAanpassingenToe(inhoud(), [{ ...aanpassing, verwijderd: false }]).verhalen.get(id) : undefined);
  if (!huidig) notFound();
  const berichten = i.items.filter((x) => x.verhaal === id && x.herkomst === 'feed').sort((a, b) => b.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 8);
  const onderwerpen = [...i.onderwerpen.values()].sort((a, b) => a.naam.localeCompare(b.naam));
  return (
    <main className="pagina">
      <Kop titel={huidig.titel} sub={aanpassing?.verwijderd ? 'Verwijderd' : eigen ? 'Zelf gemaakt' : aanpassing ? 'Bewerkt' : 'Origineel uit de voorbeeldset'} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: 'Verhalen', href: '/verhalen' }]} />
      {z.opgeslagen && <p className="gelukt" role="status">Opgeslagen. Nieuwe en bestaande berichten krijgen het label volgens de nieuwe trefwoorden.</p>}
      {z.gemaakt && <p className="gelukt" role="status">Verhaal gemaakt. Berichten die passen krijgen het label meteen. Volgen doe je op de verhaalpagina.</p>}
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
          <VerhaalVelden v={{ titel: huidig.titel, omschrijving: huidig.laatsteOntwikkeling, reikwijdte: huidig.reikwijdte, onderwerpen: huidig.onderwerpen, koppel: huidig.koppel ?? [] }} onderwerpen={onderwerpen} />
        </BewaarFormulier>
      ) : (
        <p className="zacht">Alleen een beheerder kan verhalen bewerken. Wil je dit verhaal niet zien? Kies ⋯ → Niet interessant bij een bericht.</p>
      )}

      {beheerder && (
        <div className="knoppenrij sectie">
          {!aanpassing?.verwijderd && <form action={verhaalBeheer}><input type="hidden" name="id" value={id} /><input type="hidden" name="wat" value="verwijder" /><button className="knop knop-klein knop-zacht">Verhaal verwijderen</button></form>}
          {aanpassing && !eigen && !aanpassing.verwijderd && <form action={verhaalBeheer}><input type="hidden" name="id" value={id} /><input type="hidden" name="wat" value="origineel" /><button className="chip chip-zacht">Terug naar origineel</button></form>}
        </div>
      )}
    </main>
  );
}
