import 'server-only';
import { alsGebruiker, pool } from './db';

export type WorkerStatus = { naam: string; hartslag_at: Date; versie: string | null; info: Record<string, unknown> };
export type TaakTelling = { taak: string; status: string; n: number };
export type AdapterStatus = {
  adapter: string; aan: boolean; instellingen: Record<string, unknown>; checkpoint: Record<string, unknown>;
  laatste_run_at: Date | null; laatste_fout: string | null; laatste_aantal: number | null; totaal: number;
};

/** Monitoring: hartslag van worker en AI-lus, wachtrij per functie, adapters, recente fouten. */
export async function monitoring() {
  const db = pool();
  const [workers, taken, fouten, adapters, uitgevers] = await Promise.all([
    db.query(`SELECT * FROM nz_worker_status ORDER BY naam`),
    db.query(`SELECT taak, status, count(*)::int AS n FROM nz_ai_taken WHERE aangemaakt_at > now() - interval '7 days' GROUP BY 1, 2 ORDER BY 1, 2`),
    db.query(`SELECT id, taak, sleutel, status, fout, pogingen, klaar_at FROM nz_ai_taken WHERE status IN ('mislukt', 'gepauzeerd') ORDER BY klaar_at DESC NULLS LAST LIMIT 15`),
    db.query(`SELECT * FROM nz_adapter_status ORDER BY adapter`),
    db.query(`SELECT status, count(*)::int AS n FROM nz_uitgevers GROUP BY 1`),
  ]);
  return {
    workers: workers.rows as WorkerStatus[],
    taken: taken.rows as TaakTelling[],
    fouten: fouten.rows as { id: number; taak: string; sleutel: string; status: string; fout: string | null; pogingen: number; klaar_at: Date | null }[],
    adapters: adapters.rows as AdapterStatus[],
    uitgevers: Object.fromEntries(uitgevers.rows.map((r) => [r.status, r.n])) as Record<string, number>,
  };
}

export type Uitgever = {
  id: number; domein: string; naam: string; land: string | null; taal: string | null; status: 'goedgekeurd' | 'wachtend' | 'afgewezen' | 'uitgesteld';
  vertrouwen: number; beoordeling: Record<string, unknown>; ontdekt_via: string; besluit_bron: string | null; besluit_at: Date | null;
  uitgesteld_tot: Date | null; eerst_gezien_at: Date; aantal_artikelen: number; voorbeelden: { titel: string; url: string; gepubliceerd: Date }[];
};

/** Uitgevers per status met voorbeeldartikelen (alleen voor de beoordeling, nooit in het nieuws). */
export async function uitgevers(status: string): Promise<Uitgever[]> {
  const { rows } = await pool().query(
    `SELECT u.*, coalesce((SELECT json_agg(x) FROM (SELECT titel, url, gepubliceerd FROM nz_feeditems f WHERE f.uitgever_id = u.id
       ORDER BY gepubliceerd DESC LIMIT 3) x), '[]') AS voorbeelden,
       (SELECT count(*)::int FROM nz_feeditems f WHERE f.uitgever_id = u.id) AS artikelen_opgeslagen
     FROM nz_uitgevers u
     WHERE ($1 = 'alle' OR u.status = $1 OR ($1 = 'migratie' AND u.besluit_bron IN ('migratie', 'configuratie')))
       AND ($1 <> 'wachtend' OR u.uitgesteld_tot IS NULL OR u.uitgesteld_tot < now())
     ORDER BY u.aantal_artikelen DESC, u.eerst_gezien_at DESC LIMIT 200`,
    [status],
  );
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

export type Melding = { id: number; soort: string; titel: string; tekst: string; link: string | null; aantal: number; gelezen_at: Date | null; bijgewerkt_at: Date };

export async function meldingenVan(gebruiker: string): Promise<Melding[]> {
  try {
    const { rows } = await alsGebruiker(gebruiker, (c) => c.query(`SELECT * FROM nz_meldingen WHERE gebruiker = $1 ORDER BY gelezen_at NULLS FIRST, bijgewerkt_at DESC LIMIT 50`, [gebruiker]));
    return rows.map((r) => ({ ...r, id: Number(r.id) }));
  } catch {
    return [];
  }
}

export async function ongelezen(gebruiker: string): Promise<number> {
  try {
    const { rows } = await alsGebruiker(gebruiker, (c) => c.query(`SELECT count(*)::int AS n FROM nz_meldingen WHERE gebruiker = $1 AND gelezen_at IS NULL`, [gebruiker]));
    return rows[0].n;
  } catch {
    return 0;
  }
}
