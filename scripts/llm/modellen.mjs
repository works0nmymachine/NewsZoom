// Haalt de modellen op die een provider nu aanbiedt (GET /v1/models), alleen server-side met de key uit de omgeving.
// Prijzen staan niet in deze API's: die komen uit de prijslijst of worden handmatig met bron ingevuld.
// Een model zonder betrouwbare prijs is wel zichtbaar, maar niet te kiezen.

const OPENAI_TEKST = /^(gpt-|o\d|chatgpt-)/;
const OPENAI_NIET = /(embedding|tts|whisper|dall-e|image|audio|realtime|transcribe|moderation|search-preview|codex|instruct)/;

/**
 * @param {'openai' | 'anthropic'} provider
 * @param {{ env?: Record<string, string | undefined>, ophalen?: typeof fetch }} [opties]
 * @returns {Promise<{ id: string, naam?: string, gemaakt?: string | null }[]>}
 */
export async function haalModellen(provider, { env = process.env, ophalen = fetch } = {}) {
  if (provider === 'openai') {
    if (!env.OPENAI_API_KEY) throw new Error('Geen OPENAI_API_KEY op de server.');
    const r = await ophalen('https://api.openai.com/v1/models', { headers: { authorization: `Bearer ${env.OPENAI_API_KEY}` }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`OpenAI gaf HTTP ${r.status}`);
    const j = await r.json();
    return (j.data ?? [])
      .map((m) => String(m.id))
      .filter((id) => OPENAI_TEKST.test(id) && !OPENAI_NIET.test(id))
      .sort()
      .map((id) => ({ id, gemaakt: null }));
  }
  if (provider === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY) throw new Error('Geen ANTHROPIC_API_KEY op de server.');
    const uit = [];
    let na = '';
    for (let pagina = 0; pagina < 10; pagina++) {
      const r = await ophalen(`https://api.anthropic.com/v1/models?limit=100${na ? `&after_id=${encodeURIComponent(na)}` : ''}`, {
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error(`Anthropic gaf HTTP ${r.status}`);
      const j = await r.json();
      for (const m of j.data ?? []) uit.push({ id: String(m.id), naam: m.display_name, gemaakt: m.created_at ?? null });
      if (!j.has_more || !j.last_id) break;
      na = j.last_id;
    }
    return uit;
  }
  throw new Error(`Onbekende provider ${provider}`);
}

/**
 * Werk het modelregister bij: aangeboden modellen beschikbaar, bekende modellen die de provider niet meer
 * aanbiedt niet beschikbaar. Handmatige prijzen blijven staan.
 * @param {any} db @param {string} provider @param {{ id: string }[]} lijst @param {string[]} bekend modellen uit de prijslijst
 */
export async function registreerModellen(db, provider, lijst, bekend = []) {
  const ids = [...new Set(lijst.map((m) => m.id))];
  for (const id of ids) {
    await db.query(
      `INSERT INTO nz_ai_modellen (provider, model, beschikbaar, gecontroleerd_at) VALUES ($1, $2, true, now())
       ON CONFLICT (provider, model) DO UPDATE SET beschikbaar = true, gecontroleerd_at = now()`,
      [provider, id],
    );
  }
  // Bekend maar niet aangeboden (ook geen gedateerde variant): niet beschikbaar.
  const weg = bekend.filter((b) => !ids.some((id) => id === b || id.startsWith(`${b}-20`) || id === `${b}-latest`));
  for (const id of weg) {
    await db.query(
      `INSERT INTO nz_ai_modellen (provider, model, beschikbaar, gecontroleerd_at) VALUES ($1, $2, false, now())
       ON CONFLICT (provider, model) DO UPDATE SET beschikbaar = false, gecontroleerd_at = now()`,
      [provider, id],
    );
  }
  return { beschikbaar: ids.length, niet: weg };
}
