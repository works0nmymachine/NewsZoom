import { notFound } from 'next/navigation';
import { InteresseOverzicht } from '@/components/interesse-overzicht';
import { paginaContext } from '@/lib/pagina';

export const metadata = { title: 'Onderwerp · NewsZoom' };

/** Een gevolgd onderwerp (bijvoorbeeld Technologie): samenvatting, achtergrond en laatste artikelen. */
export default async function OnderwerpPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await paginaContext();
  const o = ctx.inhoud.onderwerpen.get(decodeURIComponent(id));
  if (!o) notFound();
  const items = ctx.inhoud.items.filter((i) => i.onderwerpen.includes(o.id));
  return <InteresseOverzicht titel={o.naam} sub="Gevolgd onderwerp" ctx={ctx} items={items} hier={`/mijn-nieuws/onderwerp/${encodeURIComponent(o.id)}`} zoekLink={`/zoeken?o=${encodeURIComponent(o.id)}`} />;
}
