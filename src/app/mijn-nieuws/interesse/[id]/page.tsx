import Link from 'next/link';
import { notFound } from 'next/navigation';
import { interesseWijzig } from '@/app/acties';
import { InteresseOverzicht } from '@/components/interesse-overzicht';
import { interesseTekst, past } from '@/lib/interesses';
import { interessesVan } from '@/lib/interesses-db';
import { paginaContext } from '@/lib/pagina';
import { interesseLijn } from '@/lib/interesse-dossier';

export const metadata = { title: 'Interesse · NewsZoom' };

/** Een zelf ingetypte interesse (bijvoorbeeld Databricks): samenvatting, achtergrond, laatste artikelen en beheer. */
export default async function InteressePagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ laag?: string; alle?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const ctx = await paginaContext();
  const it = (await interessesVan(ctx.gebruiker.id)).find((i) => i.id === Number(id));
  if (!it) notFound();
  const items = it.gedempt ? [] : ctx.inhoud.items.filter((i) => past(interesseTekst(i), it));
  const hier = `/mijn-nieuws/interesse/${it.id}`;
  // Groeiend dossier: verhaallijn aanmaken (bestaande interesses) en de artikelen van deze week koppelen.
  const lijn = await interesseLijn(ctx.gebruiker.id, it, ctx.inhoud);
  return (
    <InteresseOverzicht titel={it.naam} ctx={ctx} items={items} hier={hier} soort="interesse" id={String(it.id)} laag={z.laag} alle={!!z.alle} lijn={lijn}
      sub={`Eigen interesse · zoekt op ${(it.zoektermen.length ? it.zoektermen : [it.naam]).join(', ')}${it.uitsluitingen.length ? `; niet: ${it.uitsluitingen.join(', ')}` : ''}${it.gedempt ? ' · gedempt' : ''}`}
      extra={(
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
      )} />
  );
}
