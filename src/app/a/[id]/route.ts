import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { itemOpId } from '@/lib/feeds';
import { huidigeGebruiker } from '@/lib/sessie';

/**
 * Opent het origineel bij de uitgever en legt een zwak signaal vast (openen telt per onderwerp en bron,
 * begrensd in de score). Het doeladres komt altijd uit de eigen gegevens, nooit uit de aanvraag.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await itemOpId(decodeURIComponent(id).slice(0, 200));
  if (!r || !/^https?:\/\//.test(r.item.url)) return NextResponse.json({ fout: 'Onbekend bericht' }, { status: 404 });
  const g = await huidigeGebruiker();
  if (g) {
    const doelen = [...r.item.onderwerpen.map((o) => ['onderwerp', o]), ['uitgever', r.item.bron]];
    await pool().query(
      `INSERT INTO nz_signalen (gebruiker, soort, scope, doel) SELECT $1, 'open', s, d FROM unnest($2::text[], $3::text[]) AS x(s, d)`,
      [g.id, doelen.map((d) => d[0]), doelen.map((d) => d[1])],
    ).catch(() => {});
  }
  return NextResponse.redirect(r.item.url, 302);
}
