import Link from 'next/link';
import { verhaalBeheer } from '@/app/acties-beheer';
import { Kop } from '@/components/kop';
import { pool } from '@/lib/db';
import { inhoud } from '@/lib/inhoud';
import { inhoudMetFeeds } from '@/lib/feeds';
import { vereisGebruiker } from '@/lib/sessie';

export const metadata = { title: 'Verhalen · NewsZoom' };

const REIK: Record<string, string> = { nederland: 'Nederland', wereld: 'Wereld', lokaal: 'Lokaal' };

/**
 * Alle verhalen die als label boven berichten staan (zoals "Oorlog in Oekraïne"): wat erin zit, hoeveel berichten
 * er nu bij horen, en bewerken of verwijderen. Volgen gebeurt in Mijn Nieuws.
 */
export default async function Verhalen({ searchParams }: { searchParams: Promise<{ verwijderd?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  const beheerder = g.rol === 'beheerder';
  const [i, rijen] = await Promise.all([
    inhoudMetFeeds(),
    pool().query(`SELECT verhaal, verwijderd, eigen, titel FROM nz_verhaal_aanpassingen`).then((r) => r.rows as { verhaal: string; verwijderd: boolean; eigen: boolean; titel: string | null }[]).catch(() => []),
  ]);
  const origineel = inhoud().verhalen;
  const aantal = new Map<string, number>();
  for (const it of i.items) if (it.verhaal && it.herkomst === 'feed') aantal.set(it.verhaal, (aantal.get(it.verhaal) ?? 0) + 1);
  const bewerkt = new Set(rijen.filter((r) => !r.verwijderd && !r.eigen).map((r) => r.verhaal));
  const eigen = new Set(rijen.filter((r) => r.eigen).map((r) => r.verhaal));
  const weg = rijen.filter((r) => r.verwijderd).flatMap((r) => { const titel = r.titel ?? origineel.get(r.verhaal)?.titel; return titel ? [{ id: r.verhaal, titel }] : []; });
  const lijst = [...i.verhalen.values()].sort((a, b) => (aantal.get(b.id) ?? 0) - (aantal.get(a.id) ?? 0) || a.titel.localeCompare(b.titel));
  return (
    <main className="pagina">
      <Kop titel="Verhalen" sub={`${lijst.length} verhalen als label boven berichten`} pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws#verhalen' }]} />
      <p className="zacht">Een verhaal zet een label (zoals <strong>Oorlog in Oekraïne</strong>) boven berichten die de trefwoorden bevatten, en heeft een eigen pagina met achtergrond. Volgen doe je in <Link href="/mijn-nieuws#verhalen">Mijn Nieuws</Link>.</p>
      {beheerder && <p className="snel-links"><Link className="chip" href="/verhalen/nieuw">+ Nieuw verhaal</Link></p>}
      {z.verwijderd && <p className="gelukt" role="status">Verhaal verwijderd. Het label verschijnt niet meer; herstellen kan hieronder.</p>}
      <ul className="bron-rijen">
        {lijst.map((v) => (
          <li key={v.id} className="bron-rij">
            <Link className="bron-naam" href={`/verhalen/${encodeURIComponent(v.id)}`}>{v.titel}</Link>
            {eigen.has(v.id) && <span className="label label-zacht">Zelf gemaakt</span>}
            {bewerkt.has(v.id) && <span className="label label-zacht">Bewerkt</span>}
            <span className="bron-aantal">{REIK[v.reikwijdte]} · {aantal.get(v.id) ?? 0} nu</span>
          </li>
        ))}
      </ul>
      {weg.length > 0 && (
        <details className="blok sectie" open={!!z.verwijderd}>
          <summary><strong>Verwijderd ({weg.length})</strong></summary>
          <ul className="compact-lijst">{weg.map((v) => (
            <li key={v.id} className="artikel-rij"><span className="artikel-rij-tekst">{v.titel}</span>
              {beheerder && <form action={verhaalBeheer}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="wat" value="herstel" /><button className="chip">Herstellen</button></form>}
            </li>
          ))}</ul>
        </details>
      )}
    </main>
  );
}
