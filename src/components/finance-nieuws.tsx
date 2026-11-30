import Link from 'next/link';
import { financeInteresseAanpassen, financeNieuwsVernieuwen } from '@/app/acties-finance';
import { LokaleTijd } from '@/components/lokale-tijd';
import { pool } from '@/lib/db';
import { scopeSleutel, relatieFinance } from '@/lib/finance-nieuws.mjs';
import { financeArtikelen } from '../../scripts/ai/finance-nieuws.mjs';
import { bundel } from '@/lib/rangorde';

type Scope = { soort: 'algemeen' | 'index' | 'instrument' | 'fonds'; id: string; naam: string; ticker?: string };
type Rij = { inhoud_hash: string | null; samenvatting: string | null; bijgewerkt_at: Date; samengevat_at: Date | null; artikelen: string[]; model: string | null };
type Artikel = { id: string; gebeurtenis?: string; titel: string; gepubliceerd: Date; uitgever: string; uitgever_id: number; url: string; samenvatting: string };

export async function FinanceNieuws({ scope, gebruiker, terug }: { scope: Scope; gebruiker: string; terug: string }) {
  const sleutel = scopeSleutel(scope.soort, scope.id);
  const [rij, gevolgd] = await Promise.all([
    pool().query('SELECT inhoud_hash, samenvatting, bijgewerkt_at, samengevat_at, artikelen, model FROM nz_finance_nieuws WHERE sleutel = $1', [sleutel])
      .then((r) => r.rows[0] as Rij | undefined).catch(() => undefined),
    scope.soort === 'algemeen' ? Promise.resolve(true) :
      pool().query('SELECT 1 FROM nz_finance_interesses WHERE gebruiker = $1 AND sleutel = $2', [gebruiker, sleutel])
        .then((r) => !!r.rowCount).catch(() => false),
  ]);
  const ids = (rij?.artikelen ?? []).map(Number).filter(Number.isInteger).slice(0, 12);
  const artikelen: Artikel[] = ids.length ? (await pool().query(`SELECT f.id, f.titel, f.gepubliceerd, f.url,
      coalesce(f.samenvatting, '') AS samenvatting, u.naam AS uitgever, u.id AS uitgever_id, m.gebeurtenis
      FROM nz_feeditems f JOIN nz_uitgevers u ON u.id = f.uitgever_id AND u.status = 'goedgekeurd'
      LEFT JOIN nz_gebeurtenis_artikelen m ON m.artikel=f.id
      WHERE f.id = ANY($1::bigint[]) ORDER BY f.gepubliceerd DESC`, [ids]).catch(() => ({ rows: [] }))).rows
    : (await financeArtikelen(pool(), scope).catch(() => [])) as Artikel[];
  // Eén nieuwsfeit met bronvermeldingen, niet dezelfde gebeurtenis als losse kaarten.
  const bundels = bundel(artikelen.map((a) => ({
    ...a, gebeurtenis: a.gebeurtenis ?? undefined, id: String(a.id), bron: String(a.uitgever_id), uitgever: a.uitgever,
    gepubliceerd: new Date(a.gepubliceerd).toISOString(), belang: 1,
  })));
  const taakSleutel = `finance:${sleutel}:${rij?.inhoud_hash ?? ids.join(',')}`;
  const status = ids.length ? (await pool().query(`SELECT status FROM nz_ai_taken WHERE taak = 'samenvatting'
    AND sleutel = $1 ORDER BY aangemaakt_at DESC LIMIT 1`, [taakSleutel]).catch(() => ({ rows: [] }))).rows[0]?.status : null;
  return (
    <section className="sectie" id="finance-nieuws">
      <h2>{scope.soort === 'algemeen' ? 'Financieel nieuws — nieuwste ontwikkelingen' : `Nieuws over ${scope.naam}`}</h2>
      <p className="zacht">
        {rij ? <>Laatst gecontroleerd: <LokaleTijd iso={new Date(rij.bijgewerkt_at).toISOString()} fallback={new Date(rij.bijgewerkt_at).toISOString().slice(0, 16).replace('T', ' ')}/></> : 'Voorlopig overzicht uit de opgeslagen nieuwsfeeds (nog geen AI-analyse).'}
        {gevolgd && <> · Automatische ronde 06:00, 12:00 en 18:00</>}
      </p>
      {rij?.samenvatting ? <>
        <p>{rij.samenvatting}</p>
        <p className="zacht">AI-samenvatting uit opgeslagen artikelen, niet redactioneel gecontroleerd.
          {rij.samengevat_at && <> Laatst samengevat: <LokaleTijd iso={new Date(rij.samengevat_at).toISOString()} fallback={new Date(rij.samengevat_at).toISOString().slice(0, 16).replace('T', ' ')}/>.</>}
          Geen bewijs dat de berichten koersbewegingen veroorzaken.</p>
      </> : artikelen.length > 0 ? <p className="zacht">
        {artikelen.length} relevante bronartikelen gevonden met logica. Nog geen gezamenlijke inhoudelijke AI-samenvatting.
        {status === 'wachtend' || status === 'bezig' ? ' AI-verwerking loopt op de achtergrond.' : ''}
      </p> : <p className="zacht">Nog geen passende artikelen in de gecontroleerde bronnen. Vernieuw om opnieuw te controleren.</p>}
      <div className="snel-links">
        <form action={financeNieuwsVernieuwen}>
          <input type="hidden" name="soort" value={scope.soort} />
          <input type="hidden" name="id" value={scope.id} />
          <input type="hidden" name="naam" value={scope.naam} />
          <input type="hidden" name="ticker" value={scope.ticker ?? ''} />
          <input type="hidden" name="terug" value={terug} />
          <button className="chip">Nu analyseren</button>
        </form>
        {scope.soort !== 'algemeen' && <form action={financeInteresseAanpassen}>
          <input type="hidden" name="soort" value={scope.soort} />
          <input type="hidden" name="id" value={scope.id} />
          <input type="hidden" name="naam" value={scope.naam} />
          <input type="hidden" name="ticker" value={scope.ticker ?? ''} />
          <input type="hidden" name="terug" value={terug} />
          <button className="chip" name="wat" value={gevolgd ? 'verwijder' : 'bewaar'}>
            {gevolgd ? '★ Interesse bewaren uitzetten' : '☆ Bewaar als interesse'}
          </button>
        </form>}
      </div>
      {artikelen.length > 0 && <>
        <h3>Nieuwsgebeurtenissen ({bundels.length}) · bronnen ({artikelen.length})</h3>
        <ul className="tijdlijn">
          {bundels.map((groep) => <li key={groep.hoofd.id}>
            <Link href={groep.hoofd.gebeurtenis ? `/gebeurtenis/${groep.hoofd.gebeurtenis}` : `/bericht/feed-${groep.hoofd.id}`}>{groep.hoofd.titel}</Link>
            <div className="zacht">{scope.soort !== 'algemeen' && <>{({direct:'Direct',sector:'Sector',economisch:'Economisch',geopolitiek:'Geopolitiek'} as Record<string,string>)[relatieFinance(groep.hoofd,scope) ?? ''] ?? 'Mogelijk relevant'} · </>}{[groep.hoofd, ...groep.ook].map((a) => a.uitgever).join(' · ')} · <LokaleTijd iso={groep.hoofd.gepubliceerd} fallback={groep.hoofd.gepubliceerd.slice(0, 16).replace('T', ' ')}/></div>
            {groep.ook.length > 0 && <details><summary>Alle {groep.ook.length + 1} bronartikelen</summary><ul>
              {[groep.hoofd, ...groep.ook].map((a) => <li key={a.id}><Link href={`/bericht/feed-${a.id}`}>{a.uitgever}: {a.titel}</Link></li>)}
            </ul></details>}
          </li>)}
        </ul>
      </>}
      <p className="zacht">Bronnen en selectieregels werken zonder AI. Een inhoudelijke vergelijking wordt alleen gemaakt als AI beschikbaar is en het budget dit toestaat.</p>
    </section>
  );
}
