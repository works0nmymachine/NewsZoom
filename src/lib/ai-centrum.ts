import 'server-only';
import { promptDelen, TAKEN } from '../../scripts/ai/taken.mjs';
import { laadConfig } from '../../scripts/ai/wachtrij.mjs';
import { AANBEVOLEN, maandVan, prijslijst } from '../../scripts/llm/prijzen.mjs';
import { pool } from './db';

export type Model = { provider: string; id: string; niveau: string; webzoeken: boolean; invoer: number; uitvoer: number; zoeken: number };

/** Alle modellen uit de prijslijst, met niveau en of ze kunnen zoeken. */
export function modellen(): Model[] {
  const lijst = prijslijst() as Record<string, { zoeken_per_1000: number; modellen: Record<string, { invoer: number; uitvoer: number; niveau?: string; webzoeken?: boolean; zoeken_per_1000?: number }> }>;
  return Object.entries(lijst).flatMap(([provider, p]) => Object.entries(p.modellen).map(([id, m]) => ({
    provider, id, niveau: m.niveau ?? 'onbekend', webzoeken: !!m.webzoeken, invoer: m.invoer, uitvoer: m.uitvoer, zoeken: m.zoeken_per_1000 ?? p.zoeken_per_1000,
  })));
}

export type Functie = Awaited<ReturnType<typeof functies>>[number];

/** Per AI-functie: definitie, huidige configuratie, besteding deze maand, versies en recente taken. */
export async function functies() {
  const db = pool();
  const maand = maandVan();
  const [besteed, versies, recent] = await Promise.all([
    db.query(`SELECT taak, coalesce(sum(coalesce(kosten_usd, geschat_usd)), 0)::float8 AS usd, count(*)::int AS n,
                coalesce(sum(invoer_tokens + cache_lees_tokens), 0)::int AS invoer, coalesce(sum(uitvoer_tokens), 0)::int AS uitvoer
              FROM nz_llm_gebruik WHERE maand = $1 AND (status <> 'mislukt' OR kosten_usd IS NOT NULL) GROUP BY taak`, [maand]),
    db.query(`SELECT taak, versie, config, gewijzigd_at FROM nz_ai_taakversies ORDER BY taak, versie DESC`),
    db.query(`SELECT * FROM (SELECT id, taak, sleutel, status, fout, kosten_usd, model, prompt_versie, test, uitvoer, aangemaakt_at, klaar_at,
                row_number() OVER (PARTITION BY taak ORDER BY aangemaakt_at DESC) AS r FROM nz_ai_taken) x WHERE r <= 5`),
  ]);
  const uit = [];
  for (const t of TAKEN) {
    const config = await laadConfig(db, t.id);
    const b = besteed.rows.find((r) => r.taak === t.id);
    uit.push({
      def: t, config, delen: promptDelen(t.id),
      aanbevolen: (AANBEVOLEN as Record<string, Record<string, string>>)[config.provider]?.[t.niveau],
      besteed: { usd: b?.usd ?? 0, aanroepen: b?.n ?? 0, invoer: b?.invoer ?? 0, uitvoer: b?.uitvoer ?? 0 },
      versies: versies.rows.filter((v) => v.taak === t.id).slice(0, 10) as { versie: number; config: Record<string, unknown>; gewijzigd_at: Date }[],
      recent: recent.rows.filter((r) => r.taak === t.id) as { id: number; sleutel: string; status: string; fout: string | null; kosten_usd: string | null; model: string | null; prompt_versie: number | null; test: boolean; uitvoer: unknown; aangemaakt_at: Date }[],
    });
  }
  return uit;
}
