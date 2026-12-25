import 'server-only';
import {cache} from 'react';
import {groepeerVerkeer,OV_SOORTEN} from './verkeer-groepen.mjs';
import { verkeerStatus } from '../../scripts/connectors/datex2.mjs';
import { routeer, STANDAARD_GEBIED } from '../../scripts/bronnen/routering.mjs';
import { pool } from './db';
import { gezondheid, type BronRij } from './bronbeheer';
import type { VerkeerStatus } from './agenda-filter';

export type AgendaItem = {
  id: number; bron: string; bron_naam: string; hoofdcategorie: 'evenement' | 'film'; categorie: string; titel: string; beschrijving: string;
  start: string | null; eind: string | null; hele_dag: boolean; locatie: string | null; plaats: string | null; lat: number | null; lon: number | null;
  url: string | null; prijs: string | null; gratis: boolean | null; binnen: boolean | null; familie: boolean | null; status: string; extra: Record<string, unknown>;
};

export type VerkeerItem = {
  id: number; bron: string; bron_naam: string; type: string; titel: string; beschrijving: string; wegen: string[]; start: string | null; eind: string | null;
  status: VerkeerStatus; ernst: 'laag' | 'middel' | 'hoog'; lat: number | null; lon: number | null; plaats: string | null; beheerder: string | null; url: string | null;
  bijgewerkt: string; bronnen: number; geannuleerd: boolean; opgeheven_at: string | null;
  meldingen?: number; leden?: number[]; bronIds?: string[]; ontdubbel_sleutel?:string|null;
  adres: string | null; // straat en plaats bij de coördinaten (OpenStreetMap), als die al is opgezocht
  richting?: string | null; koers?: number | null; // 'beide', of één rijrichting met koers in graden
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** Evenementen of films van goedgekeurde bronnen met die bestemming, zonder dubbele en zonder afgelopen items. */
export async function agendaItems(hoofdcategorie: 'evenement' | 'film', nu = new Date()): Promise<AgendaItem[]> {
  const bestemming = hoofdcategorie === 'film' ? 'agenda-films' : 'agenda-evenementen';
  try {
    const { rows } = await pool().query(
      `SELECT e.*, b.naam AS bron_naam FROM nz_evenementen e
       JOIN nz_feedbronnen b ON b.id = e.bron AND b.actief
       JOIN nz_uitgevers u ON u.id = b.uitgever_id AND u.status = 'goedgekeurd'
       WHERE e.hoofdcategorie = $1 AND e.dubbel_van IS NULL AND $2 = ANY(e.bestemmingen)
         AND (coalesce(e.eind_at, e.start_at) IS NULL OR coalesce(e.eind_at + CASE WHEN e.hele_dag THEN interval '1 day' ELSE interval '0' END, e.start_at + interval '1 day') > $3::timestamptz OR ($1 = 'film' AND e.start_at > $3::timestamptz - interval '60 days'))
       ORDER BY e.start_at NULLS LAST LIMIT 3000`,
      [hoofdcategorie, bestemming, nu],
    );
    return rows.map((r) => ({ ...r, id: Number(r.id), start: iso(r.start_at), eind: iso(r.eind_at) }));
  } catch (e) {
    console.error('agendaItems', e);
    return [];
  }
}

/** Verkeersmeldingen van goedgekeurde bronnen met bestemming Bereikbaarheid. Status wordt nu berekend, nooit verouderd. */
type VerkeerOpties={metOpgeheven?:boolean; modus?:'weg'|'ov'; gebied?:{lat:number;lon:number;naam:string;straal:number}; wegen?:string[]; weg?:string; tot?:string; id?:number; strict?:boolean};
export async function verkeerItems(nu = new Date(), { metOpgeheven = false,modus,gebied,wegen=[],weg,tot,id,strict=false }:VerkeerOpties = {}): Promise<VerkeerItem[]> {
  const begin=performance.now();
  const latMarge=gebied?gebied.straal/110:0;
  const lonMarge=gebied?gebied.straal/(110*Math.max(0.1,Math.cos(gebied.lat*Math.PI/180))):0;
  try {
    const { rows } = await pool().query(
      `SELECT v.*, b.naam AS bron_naam, 1 AS bronnen FROM nz_verkeer v
       JOIN nz_feedbronnen b ON b.id = v.bron AND b.actief
       JOIN nz_uitgevers u ON u.id = b.uitgever_id AND u.status = 'goedgekeurd'
       JOIN nz_bron_bestemmingen d ON d.bron = v.bron AND d.bestemming = 'agenda-verkeer' AND d.aan
       WHERE ($3::text IS NULL OR (v.soort=ANY($4::text[]))=($3='ov'))
         AND ($12::bigint IS NOT NULL OR (($2::boolean OR v.opgeheven_at IS NULL) AND (v.eind_at IS NULL OR v.eind_at > $1::timestamptz - interval '12 hours')))
         AND ($11::date IS NULL OR v.start_at IS NULL OR v.start_at < (($11::date+1)::timestamp AT TIME ZONE 'Europe/Amsterdam'))
         AND ($5::float8 IS NULL OR (v.lat BETWEEN $5::float8-$7::float8 AND $5::float8+$7::float8 AND v.lon BETWEEN $6::float8-$8::float8 AND $6::float8+$8::float8) OR lower(v.plaats)=lower($9) OR v.wegen && $10::text[] OR ($3='ov' AND (v.lat IS NULL OR v.lon IS NULL)))
         AND ($13::text IS NULL OR ($13='gevolgd' AND v.wegen && $10::text[]) OR $13=ANY(v.wegen))
         AND ($12::bigint IS NULL OR v.id=$12 OR v.ontdubbel_sleutel=(SELECT ontdubbel_sleutel FROM nz_verkeer WHERE id=$12) OR (length(v.beschrijving)>=25 AND v.beschrijving=(SELECT beschrijving FROM nz_verkeer WHERE id=$12)) OR EXISTS (SELECT 1 FROM nz_verkeer p WHERE p.id=$12 AND p.wegen && v.wegen AND abs(p.lat-v.lat)<=0.005 AND abs(p.lon-v.lon)<=0.008 AND v.start_at BETWEEN p.start_at-interval '15 minutes' AND p.start_at+interval '15 minutes'))
       ORDER BY (v.id=$12) DESC NULLS LAST, (v.start_at IS NULL OR v.start_at<=$1) DESC, v.start_at NULLS FIRST LIMIT 5000`,
      [nu,metOpgeheven,modus??null,OV_SOORTEN,gebied?.lat??null,gebied?.lon??null,latMarge,lonMarge,gebied?.naam??null,wegen,tot??null,id??null,weg??null],
    );
    const queryKlaar=performance.now();
    const items:VerkeerItem[]=rows.map((r) => {
      const m = { ...r, start: iso(r.start_at), eind: iso(r.eind_at), beeindigd: false };
      return {
        id: Number(r.id), bron: r.bron, bron_naam: r.bron_naam, type: r.soort, titel: r.titel, beschrijving: r.beschrijving, wegen: r.wegen, start: m.start, eind: m.eind,
        status: verkeerStatus(m, nu) as VerkeerStatus, ernst: r.ernst, lat: r.lat, lon: r.lon, plaats: r.plaats, beheerder: r.beheerder, url: r.url, bijgewerkt: iso(r.laatst_gezien_at)!,
        ontdubbel_sleutel:r.ontdubbel_sleutel, bronnen: r.bronnen, geannuleerd: r.geannuleerd, opgeheven_at: iso(r.opgeheven_at), adres: r.adres || null, richting: r.richting ?? null, koers: r.koers == null ? null : Number(r.koers),
      };
    });
    const groepen=groepeerVerkeer(items);
    const klaar=performance.now();
    if(klaar-begin>250)console.info('[nz-perf] verkeer',JSON.stringify({query_ms:Math.round(queryKlaar-begin),groep_ms:Math.round(klaar-queryKlaar),rijen:rows.length,groepen:groepen.length}));
    return groepen;
  } catch (e) {
    console.error('verkeerItems', e);
    if(strict)throw e;
    return [];
  }
}

const verkeerVandaag=cache((nu:number)=>verkeerItems(new Date(nu),{modus:'weg'}));

/**
 * Belangrijke verkeersverstoringen voor Vandaag → Lokaal of Vandaag → Nederland: dezelfde routering als bij de
 * ingest, maar met de status van nu, zodat een afsluiting zichtbaar blijft zolang ze speelt en verdwijnt als ze
 * is opgeheven. Alleen van bronnen die die bestemming aan hebben. Nederland: alleen actieve, volledige
 * afsluitingen van snelwegen (overal in het land).
 */
export async function verkeerVoorVandaag(gebied: { naam: string; lat: number; lon: number; straal_km: number }, nu = new Date(),
  bestemming: 'vandaag-lokaal' | 'vandaag-nederland' = 'vandaag-lokaal'): Promise<VerkeerItem[]> {
  const alles = await verkeerVandaag(nu.getTime());
  const bronnen = await pool().query(`SELECT bron FROM nz_bron_bestemmingen WHERE bestemming = $1 AND aan`, [bestemming]).then((r) => new Set(r.rows.map((x) => x.bron))).catch(() => new Set<string>());
  const ctx = { gebied: { ...STANDAARD_GEBIED, ...gebied, termen: [...STANDAARD_GEBIED.termen, gebied.naam] }, nu };
  const DAG = 86_400_000;
  // Nieuwswaardig voor Vandaag: kort (hooguit twee weken) of net begonnen/net beginnend. Langlopende
  // werkzaamheden staan in de Agenda, niet maandenlang bovenaan Vandaag.
  const nieuwswaardig = (v: VerkeerItem) => {
    const start = v.start ? new Date(v.start).getTime() : null;
    const eind = v.eind ? new Date(v.eind).getTime() : null;
    const kort = start != null && eind != null && eind - start <= 14 * DAG;
    const vers = start != null && Math.abs(nu.getTime() - start) <= 2 * DAG;
    return kort || vers;
  };
  const gewicht = (v: VerkeerItem) => (v.status === 'actief' ? 0 : 10) + (v.wegen.some((w) => /^A/.test(w)) ? 0 : 5) + (v.ernst === 'hoog' ? 0 : 2);
  return alles
    .filter((v) => (v.bronIds??[v.bron]).some(b=>bronnen.has(b)) && (v.status === 'actief' || v.status === 'gepland') && nieuwswaardig(v))
    .filter((v) => routeer({ soort: 'verkeer', ...v, type: v.type, opgeheven_at: v.opgeheven_at }, new Set([bestemming]), ctx).includes(bestemming))
    .sort((a, b) => gewicht(a) - gewicht(b))
    .slice(0, 3);
}

/** Bronnen voor een agenda-onderdeel met hun gezondheid: voor de status onderaan en voor lege schermen. */
export async function agendaBronnen(inhoudtype: 'evenementen' | 'films' | 'verkeer') {
  const { bronnenOverzicht } = await import('./bronbeheer');
  const alle = await bronnenOverzicht(inhoudtype,true);
  return alle.map((b: BronRij) => ({ ...b, gz: gezondheid(b) }));
}

export async function gevolgdeWegen(gebruiker: string): Promise<string[]> {
  try {
    return (await pool().query(`SELECT weg FROM nz_gevolgde_wegen WHERE gebruiker = $1 ORDER BY weg`, [gebruiker])).rows.map((r) => r.weg);
  } catch {
    return [];
  }
}

/** Waarom is de lijst leeg? Geen bronnen, bronnen in storing of quarantaine, filters, of gewoon niets. */
export function waaromLeeg(bronnen: { gz: { status: string } }[], totaal: number): 'geen-bronnen' | 'storing' | 'quarantaine' | 'filters' | 'niets' {
  if (!bronnen.length) return 'geen-bronnen';
  if (bronnen.every((b) => b.gz.status === 'quarantaine')) return 'quarantaine';
  if (bronnen.every((b) => b.gz.status === 'storing' || b.gz.status === 'nieuw' || b.gz.status === 'gepauzeerd')) return 'storing';
  if (totaal > 0) return 'filters';
  return 'niets';
}

/** Eén evenement of film uit de database (alleen van goedgekeurde uitgevers). */
export async function agendaItemOpId(id: number): Promise<AgendaItem | null> {
  try {
    const { rows } = await pool().query(
      `SELECT e.*, b.naam AS bron_naam FROM nz_evenementen e
       JOIN nz_feedbronnen b ON b.id = e.bron JOIN nz_uitgevers u ON u.id = b.uitgever_id AND u.status = 'goedgekeurd'
       WHERE e.id = $1`, [id]);
    const r = rows[0];
    return r ? { ...r, id: Number(r.id), start: iso(r.start_at), eind: iso(r.eind_at) } : null;
  } catch {
    return null;
  }
}

/** Titels bij opgeslagen keuzes, ook van evenementen die al voorbij zijn. */
export async function evenementTitels(ids: string[]): Promise<Map<string, string>> {
  const getallen = ids.filter((i) => /^\d{1,12}$/.test(i)).map(Number);
  if (!getallen.length) return new Map();
  const { rows } = await pool().query(`SELECT id, titel FROM nz_evenementen WHERE id = ANY($1::bigint[])`, [getallen]);
  return new Map(rows.map((r) => [String(r.id), r.titel]));
}

export type PaginaDetail = { beschrijving: string | null; prijs: string | null; adres: string | null; afbeelding: string | null; deuren: string | null; at: string };

/**
 * Extra informatie van de evenementpagina (beschrijving, prijs, adres), één keer opgehaald en bewaard in extra.detail;
 * na drie dagen opnieuw. Via de SSRF-veilige ophaler.
 */
export async function evenementDetail(e: AgendaItem): Promise<PaginaDetail | null> {
  const bestaand = (e.extra as { detail?: PaginaDetail }).detail;
  if (bestaand && Date.now() - new Date(bestaand.at).getTime() < 3 * 86_400_000) return bestaand;
  if (!e.url || !/^https?:\/\//.test(e.url)) return bestaand ?? null;
  const { veiligOphalen } = await import('../../scripts/veilig-ophalen.mjs');
  const { haalPaginaDetails } = await import('../../scripts/nieuws/paginadetails.mjs');
  const d = await haalPaginaDetails(e.url, (u: string, o: Record<string, unknown> = {}) => veiligOphalen(u, { ...o, headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.5; +https://newszoom.craftstudio.work)', ...((o.headers as object) ?? {}) } }));
  if (!d) return bestaand ?? null;
  const detail = { ...d, at: new Date().toISOString() };
  await pool().query(`UPDATE nz_evenementen SET extra = extra || jsonb_build_object('detail', $2::jsonb) WHERE id = $1`, [e.id, JSON.stringify(detail)]).catch(() => null);
  return detail;
}
