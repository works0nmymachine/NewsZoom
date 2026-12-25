import Link from 'next/link';
import { verhaalMaken } from '@/app/acties-beheer';
import { Kop } from '@/components/kop';
import { VerhaalVelden } from '@/components/verhaal-velden';
import { inhoudMetFeeds } from '@/lib/feeds';
import { koppelVerhaal } from '@/lib/herkenning';
import { vereisGebruiker } from '@/lib/sessie';
import { verhaalVoorstellen } from '@/lib/verhaal-voorstellen';
import { leesTrefwoorden } from '@/lib/verhalen-beheer';

export const metadata = { title: 'Nieuw verhaal · NewsZoom' };

/** Zelf een verhaal maken: naam en trefwoorden, of beginnen met een voorstel uit het nieuws van deze week. */
export default async function NieuwVerhaal({ searchParams }: { searchParams: Promise<{ termen?: string; fout?: string }> }) {
  const [z, g] = await Promise.all([searchParams, vereisGebruiker()]);
  const i = await inhoudMetFeeds();
  const koppel = leesTrefwoorden(String(z.termen ?? '').slice(0, 500));
  const feed = i.items.filter((x) => x.herkomst === 'feed');
  const voorstellen = verhaalVoorstellen(feed.map((x) => ({ titel: x.titel, bron: x.uitgever ?? x.bron, gepubliceerd: x.gepubliceerd, verhaal: x.verhaal })));
  const passend = koppel.length ? feed.filter((x) => koppelVerhaal({ titel: x.titel, samenvatting: x.samenvatting }, [{ id: 'proef', koppel }])) : [];
  const telReik = (r: string) => passend.filter((x) => x.reikwijdte === r).length;
  const reikwijdte = telReik('wereld') > telReik('nederland') ? 'wereld' : 'nederland';
  const onderwerpen = [...i.onderwerpen.values()].sort((a, b) => a.naam.localeCompare(b.naam));
  const vaak = [...passend.flatMap((x) => x.onderwerpen).reduce((m, o) => m.set(o, (m.get(o) ?? 0) + 1), new Map<string, number>())].filter(([, n]) => n >= passend.length / 2).map(([o]) => o).slice(0, 3);
  return (
    <main className="pagina">
      <Kop titel="Nieuw verhaal" pad={[{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }, { naam: 'Verhalen', href: '/verhalen' }]} />
      {g.rol !== 'beheerder' ? (
        <p className="leeg">Alleen een beheerder maakt verhalen voor iedereen. Voor jezelf volg je iets via <Link href="/volgen">Interesse toevoegen</Link>.</p>
      ) : <>
        {z.fout === 'titel' && <p className="fout" role="alert">Geef het verhaal een naam.</p>}
        {z.fout === 'trefwoorden' && <p className="fout" role="alert">Vul minstens één trefwoord in, anders komt er geen bericht bij.</p>}
        {voorstellen.length > 0 && (
          <section className="sectie">
            <h2>Voorstellen uit deze week</h2>
            <p className="zacht">Namen die bij meerdere redacties samen in de koppen staan en nog bij geen verhaal horen.</p>
            <ul className="bron-rijen">{voorstellen.map((v) => (
              <li key={v.termen.join()} className="bron-rij">
                <Link className="bron-naam" href={`/verhalen/nieuw?termen=${encodeURIComponent(v.termen.join(', '))}`} aria-current={koppel[0]?.join() === v.termen.join() ? 'true' : undefined}>{v.termen.join(' en ')}<br /><span className="zacht">{v.koppen[0]}</span></Link>
                <span className="bron-aantal">{v.aantal} berichten · {v.bronnen} bronnen</span>
              </li>
            ))}</ul>
          </section>
        )}
        {passend.length > 0 && (
          <details className="blok sectie"><summary><strong>{passend.length} berichten van deze week passen</strong></summary>
            <ul className="compact-lijst">{passend.slice(0, 12).map((x) => <li key={x.id}>{x.titel} <span className="zacht">· {x.uitgever ?? i.bronnen.get(x.bron)?.naam}</span></li>)}</ul>
          </details>
        )}
        <form action={verhaalMaken} className="formulier sectie" key={z.termen ?? ''}>
          <h2>Naam en trefwoorden</h2>
          <VerhaalVelden v={{ titel: koppel[0]?.join(' en ') ?? '', omschrijving: '', reikwijdte, onderwerpen: vaak, koppel }} onderwerpen={onderwerpen} />
          <button className="knop knop-hoofd">Verhaal maken</button>
        </form>
      </>}
    </main>
  );
}
