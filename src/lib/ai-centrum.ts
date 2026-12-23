import 'server-only';
import { promptDelen, TAKEN } from '../../scripts/ai/taken.mjs';
import { laadConfig } from '../../scripts/ai/wachtrij.mjs';
import { AANBEVOLEN, maandVan, prijslijst, prijslijstMetDb, schatting } from '../../scripts/llm/prijzen.mjs';
import { pool } from './db';

export type Model = {
  provider: string; id: string; niveau: string; webzoeken: boolean; invoer: number | null; uitvoer: number | null; zoeken: number;
  bron: string | null; beschikbaar: boolean | null; prijsBekend: boolean; handmatig: boolean; gecontroleerd: string | null;
};

type Lijst = Record<string, { zoeken_per_1000: number; modellen: Record<string, { invoer: number; uitvoer: number; niveau?: string; webzoeken?: boolean; zoeken_per_1000?: number; bron?: string; beschikbaar?: boolean | null }> }>;

/** Alle modellen: de ingebouwde prijslijst plus het register (opgehaald bij de provider of handmatig ingevoerd). */
export async function modellen(): Promise<Model[]> {
  const lijst = (await prijslijstMetDb(pool())) as Lijst;
  const register = (await pool().query(`SELECT * FROM nz_ai_modellen`).catch(() => ({ rows: [] }))).rows as { provider: string; model: string; beschikbaar: boolean | null; handmatig: boolean; gecontroleerd_at: Date | null }[];
  const uit: Model[] = Object.entries(lijst).flatMap(([provider, p]) => Object.entries(p.modellen).map(([id, m]) => {
    const r = register.find((x) => x.provider === provider && x.model === id);
    return {
      provider, id, niveau: m.niveau ?? 'onbekend', webzoeken: !!m.webzoeken, invoer: m.invoer, uitvoer: m.uitvoer, zoeken: m.zoeken_per_1000 ?? p.zoeken_per_1000,
      bron: m.bron ?? 'prijslijst in de code', beschikbaar: r?.beschikbaar ?? null, prijsBekend: true, handmatig: !!r?.handmatig, gecontroleerd: r?.gecontroleerd_at ? new Date(r.gecontroleerd_at).toISOString() : null,
    };
  }));
  // Modellen die de provider aanbiedt maar waarvan we geen betrouwbare prijs hebben: tonen, niet kiesbaar.
  for (const r of register) {
    if (uit.some((m) => m.provider === r.provider && m.id === r.model)) continue;
    const basis = uit.find((m) => m.provider === r.provider && (r.model.startsWith(`${m.id}-20`) || r.model === `${m.id}-latest`));
    uit.push({
      provider: r.provider, id: r.model, niveau: basis?.niveau ?? 'onbekend', webzoeken: basis?.webzoeken ?? false, invoer: basis?.invoer ?? null, uitvoer: basis?.uitvoer ?? null,
      zoeken: basis?.zoeken ?? 10, bron: basis ? `prijs van ${basis.id}` : null, beschikbaar: r.beschikbaar, prijsBekend: !!basis, handmatig: r.handmatig,
      gecontroleerd: r.gecontroleerd_at ? new Date(r.gecontroleerd_at).toISOString() : null,
    });
  }
  return uit.sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
}

/** Synchrone variant zonder register (voor plekken zonder database). */
export function standaardModellen() {
  const lijst = prijslijst() as Lijst;
  return Object.entries(lijst).flatMap(([provider, p]) => Object.entries(p.modellen).map(([id, m]) => ({ provider, id, invoer: m.invoer, uitvoer: m.uitvoer })));
}

/** Kosten per dag (30 dagen) en tokens per model deze maand: voor het gebruiksoverzicht. */
export async function gebruiksoverzicht() {
  const db = pool();
  const [dagen, perModel, maanden] = await Promise.all([
    db.query(`SELECT date_trunc('day', aangemaakt_at)::date AS dag, coalesce(sum(coalesce(kosten_usd, geschat_usd)), 0)::float8 AS usd, count(*)::int AS n
              FROM nz_llm_gebruik WHERE aangemaakt_at > now() - interval '30 days' AND (status <> 'mislukt' OR kosten_usd IS NOT NULL) GROUP BY 1 ORDER BY 1`).catch(() => ({ rows: [] })),
    db.query(`SELECT provider, model, count(*)::int AS n, coalesce(sum(invoer_tokens), 0)::bigint AS invoer, coalesce(sum(cache_lees_tokens), 0)::bigint AS cache,
                coalesce(sum(uitvoer_tokens), 0)::bigint AS uitvoer, coalesce(sum(kosten_usd), 0)::float8 AS usd
              FROM nz_llm_gebruik WHERE maand = $1 GROUP BY 1, 2 ORDER BY usd DESC`, [maandVan()]).catch(() => ({ rows: [] })),
    db.query(`SELECT maand, coalesce(sum(coalesce(kosten_usd, geschat_usd)), 0)::float8 AS usd, count(*)::int AS n FROM nz_llm_gebruik
              WHERE status <> 'mislukt' OR kosten_usd IS NOT NULL GROUP BY maand ORDER BY maand DESC LIMIT 6`).catch(() => ({ rows: [] })),
  ]);
  return {
    dagen: dagen.rows.map((r) => ({ dag: new Date(r.dag).toISOString().slice(0, 10), usd: r.usd as number, n: r.n as number })),
    perModel: perModel.rows.map((r) => ({ provider: r.provider as string, model: r.model as string, n: r.n as number, invoer: Number(r.invoer), cache: Number(r.cache), uitvoer: Number(r.uitvoer), usd: r.usd as number })),
    maanden: maanden.rows as { maand: string; usd: number; n: number }[],
  };
}

/** Geschatte maximale kosten van één aanroep (ruime schatting: volle invoerlimiet, volle uitvoer). Null zonder prijs. */
function geschat(lijst: Lijst, c: { provider: string; model: string; max_uitvoer: number; max_invoer?: number }, maxZoek: number) {
  try {
    const typisch = Math.min(Number(c.max_invoer ?? 20000), 6000) * 3.5;
    return {
      typisch: schatting({ provider: c.provider, model: c.model, promptTekens: typisch, maxUitvoer: Math.min(c.max_uitvoer, 1500), maxZoek: Math.min(maxZoek, 2) }, lijst as never) as number,
      max: schatting({ provider: c.provider, model: c.model, promptTekens: Number(c.max_invoer ?? 20000) * 3.5, maxUitvoer: c.max_uitvoer, maxZoek }, lijst as never) as number,
    };
  } catch {
    return null;
  }
}

export type Functie = Awaited<ReturnType<typeof functies>>[number];

/**
 * Per AI-functie: definitie, huidige configuratie, besteding deze maand, versies en recente taken.
 * Taken bevatten uitvoer van alle gebruikers, dus die gaan alleen mee voor een beheerder.
 */
export async function functies(beheerder: boolean) {
  const db = pool();
  const maand = maandVan();
  const [besteed, versies, recent] = await Promise.all([
    db.query(`SELECT taak, coalesce(sum(coalesce(kosten_usd, geschat_usd)), 0)::float8 AS usd, count(*)::int AS n,
                coalesce(sum(invoer_tokens + cache_lees_tokens), 0)::int AS invoer, coalesce(sum(uitvoer_tokens), 0)::int AS uitvoer
              FROM nz_llm_gebruik WHERE maand = $1 AND (status <> 'mislukt' OR kosten_usd IS NOT NULL) GROUP BY taak`, [maand]),
    db.query(`SELECT taak, versie, config, gewijzigd_at FROM nz_ai_taakversies ORDER BY taak, versie DESC`),
    db.query(`SELECT * FROM (SELECT id, taak, sleutel, status, fout, kosten_usd, model, prompt_versie, test, uitvoer, aangemaakt_at, klaar_at,
                row_number() OVER (PARTITION BY taak ORDER BY aangemaakt_at DESC) AS r FROM nz_ai_taken WHERE $1) x WHERE r <= 5`, [beheerder]),
  ]);
  const lijst = (await prijslijstMetDb(db)) as Lijst;
  const uit = [];
  for (const t of TAKEN) {
    const config = await laadConfig(db, t.id);
    const b = besteed.rows.find((r) => r.taak === t.id);
    uit.push({
      def: t, config, delen: promptDelen(t.id),
      aanbevolen: (AANBEVOLEN as Record<string, Record<string, string>>)[config.provider]?.[t.niveau],
      besteed: { usd: b?.usd ?? 0, aanroepen: b?.n ?? 0, invoer: b?.invoer ?? 0, uitvoer: b?.uitvoer ?? 0 },
      geschat: geschat(lijst, config, t.maxZoek),
      versies: versies.rows.filter((v) => v.taak === t.id).slice(0, 10) as { versie: number; config: Record<string, unknown>; gewijzigd_at: Date }[],
      recent: recent.rows.filter((r) => r.taak === t.id) as { id: number; sleutel: string; status: string; fout: string | null; kosten_usd: string | null; model: string | null; prompt_versie: number | null; test: boolean; uitvoer: unknown; aangemaakt_at: Date }[],
    });
  }
  return uit;
}
