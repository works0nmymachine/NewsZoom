import 'server-only';
import { BESTEMMINGEN, PASSEND } from '../../scripts/bronnen/routering.mjs';
import { STANDAARD_INTERVAL } from '../../scripts/bronnen/sync.mjs';
import { pool } from './db';

export { BESTEMMINGEN, PASSEND, STANDAARD_INTERVAL };
export type Inhoudtype = 'nieuws' | 'evenementen' | 'films' | 'verkeer';
export const INHOUDTYPE_NAAM: Record<Inhoudtype, string> = { nieuws: 'Nieuws', evenementen: 'Evenementen', films: 'Films', verkeer: 'Verkeer en bereikbaarheid' };

export type BronRij = {
  gebeurtenissen_7d?: number;
  id: string; naam: string; homepage: string; feed_url: string; connector: string; inhoudtype: Inhoudtype; actief: boolean; gepauzeerd: boolean; herkomst: string;
  laatste_controle: Date | null; laatste_succes: Date | null; laatste_poging: Date | null; laatste_fout: string | null; laatste_aantal: number | null; fouten_op_rij: number;
  interval_minuten: number | null; volgende_sync_at: Date | null; uitgever_id: number | null; uitgever_status: string | null; uitgever_naam: string | null; vertrouwen: number | null;
  bestemmingen: string[]; items_7d: number; nieuwste: Date | null;
};

/** Alle bronnen met gezondheid, bestemmingen en hoeveel items ze de afgelopen week leverden. */
export async function bronnenOverzicht(inhoudtype?:Inhoudtype, licht=false): Promise<BronRij[]> {
  try {
    const { rows } = await pool().query(
      `SELECT b.id, b.naam, b.homepage, b.feed_url, b.connector, b.inhoudtype, b.actief, b.gepauzeerd, b.herkomst, b.laatste_controle, b.laatste_succes, b.laatste_poging,
         b.laatste_fout, b.laatste_aantal, b.fouten_op_rij, b.interval_minuten, b.volgende_sync_at, b.uitgever_id, u.status AS uitgever_status, u.naam AS uitgever_naam, u.vertrouwen,
         CASE WHEN NOT $2::boolean AND b.inhoudtype='nieuws' THEN (SELECT count(DISTINCT m.gebeurtenis)::int FROM nz_feeditems f JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id JOIN nz_uitgevers fu ON fu.id=f.uitgever_id AND fu.status='goedgekeurd' WHERE f.bron=b.id AND f.gepubliceerd>now()-interval '7 days') ELSE 0 END AS gebeurtenissen_7d,
         coalesce((SELECT array_agg(bestemming ORDER BY bestemming) FROM nz_bron_bestemmingen d WHERE d.bron = b.id AND d.aan), '{}') AS bestemmingen,
         CASE WHEN $2::boolean THEN NULL ELSE CASE b.inhoudtype
           WHEN 'nieuws' THEN (SELECT count(*)::int FROM nz_feeditems f WHERE f.bron = b.id AND f.gepubliceerd > now() - interval '7 days')
           WHEN 'verkeer' THEN (SELECT count(*)::int FROM nz_verkeer v WHERE v.bron = b.id AND v.opgeheven_at IS NULL AND (v.eind_at IS NULL OR v.eind_at > now()))
           ELSE (SELECT count(*)::int FROM nz_evenementen e WHERE e.bron = b.id AND coalesce(e.eind_at, e.start_at) > now()) END END AS items_7d,
         CASE WHEN $2::boolean THEN NULL ELSE CASE b.inhoudtype
           WHEN 'nieuws' THEN (SELECT max(gepubliceerd) FROM nz_feeditems f WHERE f.bron = b.id)
           WHEN 'verkeer' THEN (SELECT max(laatst_gezien_at) FROM nz_verkeer v WHERE v.bron = b.id)
           ELSE (SELECT max(laatst_gezien_at) FROM nz_evenementen e WHERE e.bron = b.id) END END AS nieuwste
       FROM nz_feedbronnen b LEFT JOIN nz_uitgevers u ON u.id = b.uitgever_id
       WHERE b.actief AND ($1::text IS NULL OR b.inhoudtype=$1) ORDER BY b.inhoudtype, b.naam`, [inhoudtype??null,licht],
    );
    return rows.map((r) => ({ ...r, items_7d:r.items_7d??0, uitgever_id: r.uitgever_id == null ? null : Number(r.uitgever_id) }));
  } catch {
    return [];
  }
}

export type Gezondheid = { status: 'ok' | 'storing' | 'verouderd' | 'gepauzeerd' | 'nieuw' | 'quarantaine'; tekst: string };

/** Korte status van een bron: verbinding, versheid en quarantaine in één woord met uitleg. */
export function gezondheid(b: Pick<BronRij, 'gepauzeerd' | 'laatste_fout' | 'laatste_succes' | 'laatste_controle' | 'fouten_op_rij' | 'interval_minuten' | 'inhoudtype' | 'uitgever_status'>, nu = new Date()): Gezondheid {
  if (b.uitgever_status && b.uitgever_status !== 'goedgekeurd') return { status: 'quarantaine', tekst: b.uitgever_status === 'afgewezen' ? 'Uitgever afgewezen' : 'Wacht op goedkeuring' };
  if (b.gepauzeerd) return { status: 'gepauzeerd', tekst: 'Gepauzeerd' };
  if (!b.laatste_controle) return { status: 'nieuw', tekst: 'Nog niet gesynchroniseerd' };
  if (b.laatste_fout) return { status: 'storing', tekst: `${b.fouten_op_rij > 1 ? `${b.fouten_op_rij}× ` : ''}mislukt: ${b.laatste_fout}` };
  const interval = b.interval_minuten ?? STANDAARD_INTERVAL[b.inhoudtype] ?? 60;
  const oud = b.laatste_succes ? (nu.getTime() - new Date(b.laatste_succes).getTime()) / 60000 : Infinity;
  if (oud > Math.max(interval * 3, 90)) return { status: 'verouderd', tekst: 'Al lang niet bijgewerkt' };
  return { status: 'ok', tekst: 'Werkt' };
}

export async function bronDetail(id: string) {
  const db = pool();
  const b = (await bronnenOverzicht()).find((x) => x.id === id);
  if (!b) return null;
  const [syncs, best, config, kwaliteit] = await Promise.all([
    db.query(`SELECT * FROM nz_bron_syncs WHERE bron = $1 ORDER BY gestart_at DESC LIMIT 20`, [id]),
    db.query(`SELECT * FROM nz_bron_bestemmingen WHERE bron = $1`, [id]),
    db.query(`SELECT config, ontdekking_id FROM nz_feedbronnen WHERE id = $1`, [id]),
    db.query(`SELECT count(*)::int AS berichten,count(*) FILTER(WHERE f.syndicatie_van IS NOT NULL)::int AS kopieen,count(DISTINCT m.gebeurtenis) FILTER(WHERE f.syndicatie_van IS NULL AND NOT EXISTS(SELECT 1 FROM nz_gebeurtenis_artikelen x JOIN nz_feeditems y ON y.id=x.artikel JOIN nz_uitgevers yu ON yu.id=y.uitgever_id AND yu.status='goedgekeurd' WHERE x.gebeurtenis=m.gebeurtenis AND y.uitgever_id IS DISTINCT FROM f.uitgever_id AND y.syndicatie_van IS NULL AND (y.gepubliceerd,y.id)<(f.gepubliceerd,f.id)))::int AS eerst FROM nz_feeditems f JOIN nz_uitgevers u ON u.id=f.uitgever_id AND u.status='goedgekeurd' LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id WHERE f.bron=$1 AND f.gepubliceerd>now()-interval '7 days'`,[id]),
  ]);
  return {
    bron: b, kwaliteit:kwaliteit.rows[0] as {berichten:number;kopieen:number;eerst:number}, config: config.rows[0]?.config ?? {}, ontdekking: config.rows[0]?.ontdekking_id ?? null,
    syncs: syncs.rows as { id: number; gestart_at: Date; klaar_at: Date | null; status: string; opgehaald: number; nieuw: number; bijgewerkt: number; fout: string | null; duur_ms: number | null }[],
    bestemmingen: best.rows as { bestemming: string; aan: boolean; aanbevolen: boolean; reden: string; categorie: string | null }[],
  };
}

export type Kandidaat = {
  id: string; naam: string; aanbieder?: string; connector: string; config: Record<string, unknown>; inhoudtype?: Inhoudtype; interval?: number; bron: string;
  status: 'werkt' | 'leeg' | 'fout' | 'key-nodig'; fout?: string; aantal?: number; info?: string; kwaliteit?: number; oordeel?: string; toelichting?: string;
  sleutel?: { aanvragen: string | null; instructie: string | null } | null; // volgens de AI vraagt deze API een sleutel of account
  versheid?: { nieuwste: string; dagen: number; komend: number } | null;
  voorbeelden?: { soort: string; titel: string; datum: string | null; url: string | null; plaats: string | null; categorie: string | null }[];
  aanbevelingen?: { bestemming: string; naam: string; aanbevolen: boolean; voorbeelden: string[]; aantal: number; reden: string }[];
};

export async function ontdekkingVan(id: number) {
  const { rows } = await pool().query(
    `SELECT o.*, t.status AS ai_status, t.fout AS ai_fout FROM nz_bronontdekkingen o LEFT JOIN nz_ai_taken t ON t.id = o.ai_taak WHERE o.id = $1`, [id],
  );
  const o = rows[0];
  if (!o) return null;
  return o as { id: number; gebruiker: string | null; invoer: { naam?: string; url?: string }; status: string; organisatie: { naam?: string; domein?: string | null; land?: string | null; taal?: string | null; aanbieders?: string[]; uit_register?: boolean };
    kandidaten: Kandidaat[]; meldingen: string[]; ai_taak: number | null; ai_status: string | null; ai_fout: string | null; fout: string | null; aangemaakt_at: Date };
}

/** Bronnen die een andere bron (bijvoorbeeld dezelfde feed) al dekt, om dubbele koppelingen te voorkomen. */
export async function bestaandeFeeds(): Promise<Set<string>> {
  const { rows } = await pool().query(`SELECT coalesce(config->>'url', feed_url) AS url FROM nz_feedbronnen WHERE actief`);
  return new Set(rows.map((r) => r.url));
}
