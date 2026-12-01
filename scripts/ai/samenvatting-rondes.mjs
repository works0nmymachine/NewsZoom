// Zelfstandige geplande samenvattingsrondes: 06:00, 12:00 en 18:00 Europe/Amsterdam.
// De bestaande ingest blijft onafhankelijk elke ~20 minuten nieuws ophalen.
// De ronde maakt uitsluitend AI-opdrachten voor meerdere goedgekeurde bronnen over hetzelfde nieuwsfeit.
import { bundel } from '../../src/lib/rangorde.ts';
import { laadConfig, zetInWachtrij } from './wachtrij.mjs';
import { financeVasteRonde } from './finance-nieuws.mjs';

export const TIJDVAKKEN = [6, 12, 18];
const tijdzone = 'Europe/Amsterdam';
const onderdelen = new Intl.DateTimeFormat('en-GB', {
  timeZone: tijdzone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});

/** Laatste geldig vast tijdstip, hoogstens twee uur geleden (DST wordt door Intl afgehandeld). */
export function geplandSlot(nu = new Date()) {
  const p = Object.fromEntries(onderdelen.formatToParts(nu).map((x) => [x.type, x.value]));
  const uur = Number(p.hour);
  const slot = TIJDVAKKEN.find((h) => uur >= h && uur < h + 2);
  return slot === undefined ? null : `${p.year}-${p.month}-${p.day}:${String(slot).padStart(2, '0')}`;
}

/** Eén ronde per tijdvak, ook bij meerdere workerprocessen of herstarts. */
export function inhaalSlot(nu = new Date()) {
  const p = Object.fromEntries(onderdelen.formatToParts(nu).map(x => [x.type,x.value]));
  const h = [...TIJDVAKKEN].reverse().find(x => Number(p.hour) >= x);
  if (h !== undefined) return `${p.year}-${p.month}-${p.day}:${String(h).padStart(2,'0')}`;
  const gisteren = new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)-1));
  return `${gisteren.toISOString().slice(0,10)}:18`;
}

export async function planVasteRonde(db, nu = new Date()) {
  const slot = geplandSlot(nu) ?? inhaalSlot(nu);
  if (!slot) return false;
  const r = await db.query(
    `INSERT INTO nz_samenvatting_rondes (soort, slot) VALUES ('gepland', $1) ON CONFLICT (slot) DO NOTHING RETURNING id`,
    [slot],
  );
  return !!r.rowCount;
}

export async function volgendeRonde(db) {
  // Na een workercrash is dezelfde ronde opnieuw uitvoerbaar. AI-wachtrij is idempotent.
  await db.query(`UPDATE nz_samenvatting_rondes SET status = 'wachtend', gestart_at = NULL
                  WHERE status = 'bezig' AND gestart_at < now() - interval '30 minutes'`);
  const { rows } = await db.query(`UPDATE nz_samenvatting_rondes SET status = 'bezig', gestart_at = now(), fout = NULL
    WHERE id = (SELECT id FROM nz_samenvatting_rondes WHERE status = 'wachtend'
      ORDER BY aangevraagd_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`);
  return rows[0] ?? null;
}

/** Korte, onderbouwde bundels. Vermijd het samenvoegen van een heel breed langdurig verhaal. */
export async function maakBundels(db, { uren = 24, maximaal = 80 } = {}) {
  const { rows } = await db.query(`SELECT f.id, f.titel, f.url, f.gepubliceerd, u.id AS uitgever_id, m.gebeurtenis
    FROM nz_feeditems f JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
    LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id
    WHERE f.gepubliceerd > now() - make_interval(hours => $1) AND f.gepubliceerd <= now()
    ORDER BY f.gepubliceerd DESC LIMIT 2000`, [uren]);
  const artikelen = rows.map((r) => ({
    id: String(r.id), gebeurtenis: r.gebeurtenis ? String(r.gebeurtenis) : undefined, titel: r.titel, url: r.url,
    gepubliceerd: new Date(r.gepubliceerd).toISOString(),
    bron: String(r.uitgever_id), uitgever: String(r.uitgever_id),
    belang: 1,
  }));
  return bundel(artikelen)
    .filter((b) => new Set([b.hoofd, ...b.ook].map((x) => x.uitgever)).size >= 2)
    .map((b) => [b.hoofd, ...b.ook].sort((a, z) => z.gepubliceerd.localeCompare(a.gepubliceerd)).slice(0, 6))
    .sort((a, b) => b[0].gepubliceerd.localeCompare(a[0].gepubliceerd))
    .slice(0, maximaal)
    .map((groep) => groep.map((x) => Number(x.id)).sort((a, b) => a - b));
}

/** Cache-check voorkomt onnodige AI-taken. Alleen gewijzigde artikelsamenstelling wordt opnieuw verwerkt. */
export async function voerSamenvattingsRondeUit(db, ronde) {
  const groepen = await maakBundels(db);
  const cfg = await laadConfig(db, 'samenvatting');
  // Bundelen is altijd gratis en deterministisch. Een ontbrekend AI-model mag de ronde
  // niet laten mislukken; er komt dan alleen geen synthetische samenvatting.
  const aiAan = cfg.aan && cfg.modus !== 'uit' && !!process.env[({ openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' })[cfg.provider]];
  let nieuw = 0;
  for (const ids of groepen) {
    if (!aiAan) continue;
    const gebeurtenis = (await db.query(`SELECT g.id,g.inhoud_hash FROM nz_gebeurtenissen g JOIN nz_gebeurtenis_artikelen m ON m.gebeurtenis=g.id WHERE m.artikel=ANY($1::bigint[]) AND g.inhoud_hash IS NOT NULL GROUP BY g.id HAVING count(*)=$2`,[ids,ids.length])).rows[0];
    const sleutel = gebeurtenis ? `g:${gebeurtenis.id}:${gebeurtenis.inhoud_hash}` : ids.join(',');
    const { rows } = await db.query(`SELECT 1 FROM nz_bundel_samenvattingen WHERE sleutel = $1`, [sleutel]);
    if (rows.length) continue;
    const r = await zetInWachtrij(db, {
      taak: 'samenvatting', sleutel: `bundel:${sleutel}`,
      invoer: { artikelen: ids.map((id) => `feed-${id}`), geplande_ronde: ronde.id, gebeurtenisSleutel: gebeurtenis ? sleutel : null },
      prioriteit: 3, gebruiker: ronde.gebruiker ?? null, opnieuw: true,
    });
    if (r.nieuw) nieuw++;
  }
  // Finance draait mee in dezelfde drie tijdvakken, ook zonder actieve app-sessie.
  // Handmatig vernieuwen op Vandaag betreft alleen algemeen nieuws, niet willekeurige instrumenten.
  const finance = ronde.soort === 'gepland' ? await financeVasteRonde(db) : [];
  await db.query(`UPDATE nz_samenvatting_rondes SET status = 'klaar', klaar_at = now(), groepen = $2, nieuw = $3, fout = $4 WHERE id = $1`,
    [ronde.id, groepen.length, nieuw, aiAan ? null : 'AI niet beschikbaar: bronnen alleen logisch gebundeld, niet gezamenlijk samengevat']);
  return { groepen: groepen.length, nieuw, ai: aiAan, finance: finance.length };
}

export async function verwerkRonde(db, { vooraf = null } = {}) {
  const ronde = await volgendeRonde(db);
  if (!ronde) return null;
  try {
    if (vooraf) await vooraf(ronde);
    return { id: ronde.id, ...(await voerSamenvattingsRondeUit(db, ronde)) };
  } catch (e) {
    await db.query(`UPDATE nz_samenvatting_rondes SET status = 'mislukt', klaar_at = now(), fout = $2 WHERE id = $1`,
      [ronde.id, String(e?.message ?? e).slice(0, 500)]);
    return { id: ronde.id, fout: String(e?.message ?? e) };
  }
}
