import Link from 'next/link';
import { verhaalVolgen } from '@/app/acties-lezer';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { verhaallijnenVan } from '@/lib/profiel';
import { vereisGebruiker } from '@/lib/sessie';

export const metadata = { title: 'Volgen · NewsZoom' };

/** Gevolgde verhalen en brede interesses. Volgen begint direct; de afbakening blijft concept tot je hem opslaat. */
export default async function Volgen({ searchParams }: { searchParams: Promise<{ fout?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const lijnen = await verhaallijnenVan(g.id);
  const tellingen = lijnen.length
    ? (await pool().query(`SELECT verhaallijn, count(*) FILTER (WHERE status = 'actief')::int AS n FROM nz_artikel_koppelingen WHERE verhaallijn = ANY($1) GROUP BY 1`, [lijnen.map((l) => Number(l.id))])).rows
    : [];
  const aantal = (id: string) => tellingen.find((t) => String(t.verhaallijn) === id)?.n ?? 0;
  return (
    <main className="pagina">
      <Kop titel="Volgen" sub="Lopende verhalen en brede interesses" terug="/mijn-nieuws" />
      <details className="blok" open={lijnen.length === 0 || !!z.fout}>
        <summary><strong>Iets nieuws volgen</strong></summary>
        {z.fout === 'titel' && <p className="fout">Geef een naam.</p>}
        <form action={verhaalVolgen} className="formulier">
          <label>Wat wil je volgen?<input name="titel" required maxLength={200} placeholder="Bijvoorbeeld: oorlog in Oekraïne, AI-modellen" /></label>
          <label>Omschrijving (optioneel)<textarea name="omschrijving" rows={2} maxLength={1000} placeholder="Wat hoort erbij, wat niet?" /></label>
          <fieldset className="filtergroep"><legend>Soort</legend><div className="keuzes">
            <label className="keuze"><input type="radio" name="soort" value="verhaal" defaultChecked /><span>Lopend verhaal</span></label>
            <label className="keuze"><input type="radio" name="soort" value="interesse" /><span>Brede interesse</span></label>
          </div></fieldset>
          <button className="knop knop-hoofd knop-klein">Volgen</button>
          <p className="zacht">Je volgt meteen, met een voorlopige afbakening. NewsZoom stelt daarna een concept op dat je kunt aanpassen en opslaan.</p>
        </form>
      </details>
      {lijnen.length === 0 ? <p className="leeg">Je volgt nog niets.</p> : (
        <ul className="compact-lijst lijn-lijst">
          {lijnen.map((l) => (
            <li key={l.id}>
              <Link href={`/volgen/${l.id}`}><strong>{l.titel}</strong></Link>
              {l.status === 'concept' && <span className="label label-zacht">Conceptafbakening</span>}
              {l.soort === 'interesse' && <span className="label label-zacht">Interesse</span>}
              <span className="zacht"> · {aantal(l.id)} artikelen</span>
              <span className="zacht"> · <Link href={`/dossier/${encodeURIComponent(`verhaallijn:${l.id}`)}`}>Dossier</Link></span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
