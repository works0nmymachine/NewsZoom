import { agenda } from '@/lib/agenda-data';
import { agendaItemOpId } from '@/lib/agenda-db';
import { icsVoor } from '@/lib/agenda-links';
import { huidigeGebruiker } from '@/lib/sessie';

/** Agenda-bestand (.ics) voor één evenement of film: openen zet het in de agenda van je telefoon. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await huidigeGebruiker())) return new Response('Niet ingelogd', { status: 401 });
  const id = decodeURIComponent((await params).id).slice(0, 120);
  const db = /^\d{1,12}$/.test(id) ? await agendaItemOpId(Number(id)) : null;
  const vb = db ? null : agenda().evenementen.find((e) => e.id === id);
  const a = db
    ? { id: `nz-${db.id}`, titel: db.titel, start: db.start, eind: db.eind, locatie: [db.locatie, db.plaats].filter(Boolean).join(', '), beschrijving: db.beschrijving, url: db.url }
    : vb ? { id: `nz-${vb.id}`, titel: vb.titel, start: vb.start, eind: vb.eind, locatie: [vb.locatie, vb.plaats].filter(Boolean).join(', '), beschrijving: vb.beschrijving, url: vb.bron.url } : null;
  if (!a?.start) return new Response('Onbekend', { status: 404 });
  return new Response(icsVoor(a as never), {
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${a.titel.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 60) || 'evenement'}.ics"` },
  });
}
