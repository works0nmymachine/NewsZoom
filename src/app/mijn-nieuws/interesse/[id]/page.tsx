import Link from 'next/link';
import { notFound } from 'next/navigation';
import { interesseWijzig } from '@/app/acties';
import { InteresseOverzicht } from '@/components/interesse-overzicht';
import { MarktDelen } from '@/components/markt-delen';
import { eigenTermen, interesseTekst, past } from '@/lib/interesses';
import { interessesVan } from '@/lib/interesses-db';
import { paginaContext } from '@/lib/pagina';
import { interesseLijn } from '@/lib/interesse-dossier';

export const metadata = { title: 'Interesse · NewsZoom' };

/** Een zelf ingetypte interesse (bijvoorbeeld Databricks): samenvatting, achtergrond, laatste artikelen en beheer. */
export default async function InteressePagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ laag?: string; alle?: string; deel?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const ctx = await paginaContext();
  const it = (await interessesVan(ctx.gebruiker.id)).find((i) => i.id === Number(id));
  if (!it) notFound();
  const delen = it.delen ?? [];
  const deel = delen.find((d) => d.naam === z.deel);
  const inDeel = (tekst: string, d: (typeof delen)[number]) => past(tekst, { naam: d.naam, zoektermen: d.termen, uitsluitingen: [] });
  const alles = it.gedempt ? [] : ctx.inhoud.items.filter((i) => past(interesseTekst(i), it));
  const items = deel ? alles.filter((i) => inDeel(interesseTekst(i), deel)) : alles;
  const basis = `/mijn-nieuws/interesse/${it.id}`;
  const hier = deel ? `${basis}?deel=${encodeURIComponent(deel.naam)}` : basis;
  // Groeiend dossier: verhaallijn aanmaken (bestaande interesses) en de artikelen van deze week koppelen.
  const lijn = await interesseLijn(ctx.gebruiker.id, it, ctx.inhoud);
  return (
    <InteresseOverzicht titel={it.naam} ctx={ctx} items={items} hier={hier} soort="interesse" id={String(it.id)} laag={z.laag} alle={!!z.alle} lijn={lijn} titelFilter={deel ? (t) => inDeel(t, deel) : undefined}
      sub={`Eigen interesse · zoekt op ${(eigenTermen(it).length ? eigenTermen(it) : [it.naam]).join(', ')}${delen.length ? ` en ${delen.length} ${delen.length === 1 ? 'deel' : 'delen'}` : ''}${it.uitsluitingen.length ? `; niet: ${it.uitsluitingen.join(', ')}` : ''}${it.gedempt ? ' · gedempt' : ''}`}
      extra={<>
        <div className="snel-links">
          <Link className="chip" href={`/mijn-nieuws?interesse=${it.id}#interesse`}>Te breed / aanpassen</Link>
          <form action={interesseWijzig}>
            <input type="hidden" name="interesse" value={it.id} /><input type="hidden" name="terug" value={hier} />
            <button className="chip" name="wat" value={it.gedempt ? 'activeer' : 'demp'}>{it.gedempt ? 'Activeren' : 'Dempen'}</button>
          </form>
          <form action={interesseWijzig}>
            <input type="hidden" name="interesse" value={it.id} /><input type="hidden" name="terug" value="/mijn-nieuws" />
            <button className="chip chip-zacht" name="wat" value="verwijder">Verwijderen</button>
          </form>
        </div>
        {delen.length > 0 && <MarktDelen basis={basis} actief={deel?.naam} delen={delen.map((d) => ({ ...d, aantal: alles.filter((i) => i.herkomst === 'feed' && inDeel(interesseTekst(i), d)).length }))} />}
      </>} />
  );
}
