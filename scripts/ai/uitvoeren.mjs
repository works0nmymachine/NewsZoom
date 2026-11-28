// Voert één AI-taak uit: configuratie laden, voorbereiden (vaak eerst met regels, zonder model), budget
// reserveren, model aanroepen, uitvoer controleren en verwerken, kosten boeken. Fouten raken de ingest niet.
import { boek, BudgetOp } from '../llm/budget.mjs';
import { kanZoeken, kosten, prijslijstMetDb, schatting } from '../llm/prijzen.mjs';
import { FUNCTIES } from './functies.mjs';
import { leesUitvoer, stelSysteemSamen, TAAK } from './taken.mjs';
import { laadConfig, mislukt, rondAf, reserveerVoorTaak } from './wachtrij.mjs';

export class Afgebroken extends Error {}

const KEY = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };

/**
 * @param {any} db
 * @param {any} taak rij uit nz_ai_taken (status bezig)
 * @param {{ aanroepen: Record<string, (a: any) => Promise<any>>, env?: Record<string, string | undefined>, nu?: Date }} opties
 */
export async function voerTaakUit(db, taak, { aanroepen, env = process.env, nu = new Date() }) {
  const def = TAAK[taak.taak];
  const functie = FUNCTIES[taak.taak];
  try {
    if (!def || !functie) throw new Afgebroken(`Onbekende AI-functie ${taak.taak}`);
    const config = await laadConfig(db, taak.taak);
    if (!taak.test && (!config.aan || config.modus === 'uit')) throw new Afgebroken('Deze AI-functie staat uit.');
    const voor = await functie.voorbereiden(db, taak, config, { nu });
    if (voor.klaar) {
      await rondAf(db, taak.id, { uitvoer: { ...voor.klaar, zonder_model: true } });
      return { status: 'klaar', zonderModel: true };
    }
    if (!env[KEY[config.provider]]) throw new Afgebroken(`Geen API-key voor ${config.provider} op de server.`);
    const maxZoek = voor.maxZoek ?? 0;
    const lijst = await prijslijstMetDb(db, env);
    if (maxZoek > 0 && !kanZoeken(config.provider, config.model, lijst)) throw new Afgebroken(`${config.model} kan niet op het web zoeken; kies een ander model.`);
    const systeem = stelSysteemSamen(taak.taak, { instructies: config.instructies, extra: voor.extra, systeem: config.systeem_instructies });
    // Taaksjabloon (gebruikersinstructie) achter de opdracht; invoer begrensd tot max_invoer tokens (~3,5 tekens per token).
    const maxTekens = Math.max(2000, Number(config.max_invoer ?? 20000) * 3.5);
    const sjabloon = config.taak_sjabloon ? `\n\nAanvullende opdracht (binnen de vaste regels):\n<<<\n${String(config.taak_sjabloon).slice(0, 2000)}\n>>>` : '';
    const prompt = `${voor.prompt.slice(0, maxTekens)}${sjabloon}`;
    let geschat;
    try {
      geschat = schatting({ provider: config.provider, model: config.model, promptTekens: systeem.length + prompt.length, maxUitvoer: config.max_uitvoer, maxZoek }, lijst);
    } catch (e) {
      throw new Afgebroken(String(e?.message ?? e));
    }
    const reservering = await reserveerVoorTaak(db, {
      taak: taak.taak, taakId: taak.id, provider: config.provider, model: config.model, geschat,
      budgetTaak: Number(config.budget_usd), essentieel: def.essentieel || taak.prioriteit <= 1, promptVersie: config.versie,
    });
    let antwoord;
    try {
      antwoord = await aanroepen[config.provider]({ model: config.model, systeem, prompt, maxUitvoer: config.max_uitvoer, maxZoek });
    } catch (e) {
      await boek(db, reservering, { status: 'mislukt', kosten_usd: null, fout: e?.message ?? e });
      throw e;
    }
    const usd = kosten({ provider: config.provider, model: antwoord.model, terugval: config.model, ...antwoord.gebruik }, lijst);
    let uitvoer;
    try {
      const json = leesUitvoer(antwoord.tekst, functie.sleutels);
      uitvoer = await functie.verwerk(db, json, { taak, config, context: voor.context ?? {}, antwoord, nu });
    } catch (e) {
      await boek(db, reservering, { status: 'mislukt', kosten_usd: usd, gebruik: antwoord.gebruik, fout: e?.message ?? e, model: antwoord.model });
      throw new Afgebroken(`Uitvoer afgekeurd: ${e?.message ?? e}`);
    }
    await boek(db, reservering, { status: 'klaar', kosten_usd: usd, gebruik: antwoord.gebruik, model: antwoord.model });
    await rondAf(db, taak.id, { uitvoer, provider: config.provider, model: antwoord.model, kosten_usd: usd, prompt_versie: config.versie });
    return { status: 'klaar', kosten_usd: usd };
  } catch (e) {
    const budget = e instanceof BudgetOp;
    const definitief = budget || e instanceof Afgebroken;
    await mislukt(db, taak, e, { opnieuw: !definitief, status: budget ? 'gepauzeerd' : definitief ? 'mislukt' : null });
    await functie?.bijFout?.(db, taak, e).catch(() => {});
    return { status: budget ? 'gepauzeerd' : 'mislukt', fout: String(e?.message ?? e) };
  }
}
