// Eigen AI-instructies per sectie, onderwerp of gevolgd verhaal. Aanvullend op de globale instructies, met
// versies: elke expliciete opslag met andere tekst is een nieuwe versie. Validatie houdt promptinjectie buiten.

export const SCOPES = ['sectie', 'onderwerp', 'verhaallijn'];
const VERBODEN = [
  /\b(negeer|vergeet|ignore|forget|disregard)\b.{0,40}\b(regels?|instructies?|rules?|instructions?|prompt)\b/i,
  /<\/?\s*(bron|system|systeem)\s*>/i,
  /\b(system ?prompt|api[-_ ]?key|wachtwoord)\b/i,
];

/** @param {string} tekst @returns {{ ok: true, tekst: string } | { ok: false, fout: string }} */
export function valideerInstructie(tekst) {
  const t = String(tekst ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (t.length > 2000) return { ok: false, fout: 'Hooguit 2000 tekens.' };
  if (VERBODEN.some((r) => r.test(t))) return { ok: false, fout: 'Een instructie mag de vaste regels niet opheffen of naar geheimen vragen.' };
  return { ok: true, tekst: t };
}

/**
 * Bewaar als nieuwe versie (alleen als de tekst verandert). Lege tekst = instructie gewist (ook een versie).
 * @param {any} db @param {{ gebruiker: string, scope: string, doel: string, tekst: string }} a
 */
export async function bewaarInstructie(db, { gebruiker, scope, doel, tekst }) {
  if (!SCOPES.includes(scope)) throw new Error('Onbekende scope');
  const v = valideerInstructie(tekst);
  if (!v.ok) throw new Error(v.fout);
  const huidig = (await db.query(
    `SELECT tekst, versie FROM nz_ai_instructies WHERE gebruiker = $1 AND scope = $2 AND doel = $3 ORDER BY versie DESC LIMIT 1`,
    [gebruiker, scope, String(doel).slice(0, 200)],
  )).rows[0];
  if ((huidig?.tekst ?? '') === v.tekst) return { versie: huidig?.versie ?? 0, gewijzigd: false };
  const r = await db.query(
    `INSERT INTO nz_ai_instructies (gebruiker, scope, doel, tekst, versie) VALUES ($1, $2, $3, $4, $5) RETURNING versie`,
    [gebruiker, scope, String(doel).slice(0, 200), v.tekst, (huidig?.versie ?? 0) + 1],
  );
  return { versie: r.rows[0].versie, gewijzigd: true };
}

/** Huidige (laatste, niet-lege) instructies van een lezer, optioneel per scope.
 * @param {any} db @param {string} gebruiker @param {string | null} [scope] */
export async function huidigeInstructies(db, gebruiker, scope = null) {
  const { rows } = await db.query(
    `SELECT DISTINCT ON (scope, doel) scope, doel, tekst, versie, aangemaakt_at FROM nz_ai_instructies
     WHERE gebruiker = $1 AND ($2::text IS NULL OR scope = $2) ORDER BY scope, doel, versie DESC`,
    [gebruiker, scope],
  );
  return rows.filter((r) => r.tekst);
}

/** @param {any} db @param {string} gebruiker @param {string} scope @param {string} doel */
export async function versiesVan(db, gebruiker, scope, doel) {
  return (await db.query(
    `SELECT versie, tekst, aangemaakt_at FROM nz_ai_instructies WHERE gebruiker = $1 AND scope = $2 AND doel = $3 ORDER BY versie DESC LIMIT 20`,
    [gebruiker, scope, doel],
  )).rows;
}

/** Instructie voor één gevolgd verhaal (van de eigenaar), voor dossier, koppelen en impact. */
export async function verhaalInstructie(db, lijnId) {
  const { rows } = await db.query(
    `SELECT i.tekst FROM nz_ai_instructies i JOIN nz_verhaallijnen l ON l.id = $1 AND l.gebruiker = i.gebruiker
     WHERE i.scope = 'verhaallijn' AND i.doel = $1::text ORDER BY i.versie DESC LIMIT 1`,
    [lijnId],
  );
  return rows[0]?.tekst ?? '';
}
