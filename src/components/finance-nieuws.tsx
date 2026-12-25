import Link from 'next/link';
import { financeInteresseAanpassen, financeNieuwsVernieuwen } from '@/app/acties-finance';
import { LokaleTijd } from '@/components/lokale-tijd';
import { wanneer } from '@/lib/weergave';
import { pool } from '@/lib/db';
import { scopeSleutel, relatieFinance } from '@/lib/finance-nieuws.mjs';
import { financeArtikelen } from '../../scripts/ai/finance-nieuws.mjs';
import { metPad, type Kruimel } from '@/lib/kruimels';
import { bundel } from '@/lib/rangorde';

type Scope = { soort: 'algemeen' | 'index' | 'instrument' | 'fonds'; id: string; naam: string; ticker?: string };
type Rij = { inhoud_hash: string | null; samenvatting: string | null; bijgewerkt_at: Date; samengevat_at: Date | null; artikelen: string[]; model: string | null };
type Artikel = { id: string; gebeurtenis?: string; titel: string; gepubliceerd: Date; uitgever: string; uitgever_id: number; url: string; samenvatting: string };

/**
 * Nieuws bij een finance-scope. Bij een bedrijf of index staat eerst wat er echt over gaat; nieuws over de sector,
 * de economie of geopolitiek staat ingeklapt daaronder, zodat het niet als nieuws over het bedrijf leest.
 */
export async function FinanceNieuws({ scope, gebruiker, terug, pad }: { scope: Scope; gebruiker: string; terug: string; pad?: Kruimel[] }) {
  const sleutel = scopeSleutel(scope.soort, scope.id);
  const [rij, gevolgd] = await Promise.all([
    pool().query('SELECT inhoud_hash, samenvatting, bijgewerkt_at, samengevat_at, artikelen, model FROM nz_finance_nieuws WHERE sleutel = $1', [sleutel])
      .then((r) => r.rows[0] as Rij | undefined).catch(() => undefined),
    scope.soort === 'algemeen' ? Promise.resolve(true) :
      pool().query('SELECT 1 FROM nz_finance_interesses WHERE gebruiker = $1 AND sleutel = $2', [gebruiker, sleutel])
        .then((r) => !!r.rowCount).catch(() => false),
  ]);
  const ids = (rij?.artikelen ?? []).map(Number).filter(Number.isInteger).slice(0, 12);
  // De lijst is altijd van nu; de opgeslagen ronde levert alleen de AI-samenvatting en de controletijd.
  const artikelen = (await financeArtikelen(pool(), scope).catch(() => [])) as Artikel[];
  // Eén nieuwsfeit met bronvermeldingen, niet dezelfde gebeurtenis als losse kaarten.
  const bundels = bundel(artikelen.map((a) => ({
    ...a, gebeurtenis: a.gebeurtenis ?? undefined, id: String(a.id), bron: String(a.uitgever_id), uitgever: a.uitgever,
    gepubliceerd: new Date(a.gepubliceerd).toISOString(), belang: 1,
  })));
  const algemeen = scope.soort === 'algemeen';
  const over = bundels.filter((g) => algemeen || [g.hoofd, ...g.ook].some((a) => relatieFinance(a, scope) === 'direct'));
  const rond = bundels.filter((g) => !over.includes(g));
  const naar = (id: string | number, gebeurtenis?: string) => { const h = gebeurtenis ? `/gebeurtenis/${gebeurtenis}` : `/bericht/feed-${id}`; return pad ? metPad(h, pad) : h; };
  const taakSleutel = `finance:${sleutel}:${rij?.inhoud_hash ?? ids.join(',')}`;
  const status = ids.length ? (await pool().query(`SELECT status FROM nz_ai_taken WHERE taak = 'samenvatting'
    AND sleutel = $1 ORDER BY aangemaakt_at DESC LIMIT 1`, [taakSleutel]).catch(() => ({ rows: [] }))).rows[0]?.status : null;
  return (
    <section className="sectie" id="finance-nieuws">
      <h2>{algemeen ? 'Financieel nieuws' : `Laatste nieuws over ${scope.naam}`}</h2>
      {rij?.samenvatting ? <>
        <p>{rij.samenvatting}</p>
        <p className="zacht">AI-samenvatting uit opgeslagen artikelen, niet redactioneel gecontroleerd.
          {rij.samengevat_at && <> Laatst samengevat: <LokaleTijd iso={new Date(rij.samengevat_at).toISOString()} fallback={wanneer(new Date(rij.samengevat_at).toISOString())}/>.</>}
          Geen bewijs dat de berichten koersbewegingen veroorzaken.</p>
      </> : (status === 'wachtend' || status === 'bezig') ? <p className="zacht">Samenvatting wordt gemaakt…</p> : null}
      {over.length === 0 && <p className="leeg">{algemeen ? 'Nog geen financieel nieuws in je bronnen.' : `De afgelopen twee weken geen nieuws over ${scope.naam} in je bronnen.`}</p>}
      {over.length > 0 && <Bundels groepen={over} scope={scope} naar={naar} />}
      {rond.length > 0 && (
        <details className="geavanceerd"><summary>Sector, economie en geopolitiek ({rond.length})</summary>
          <Bundels groepen={rond} scope={scope} naar={naar} relatie />
        </details>
      )}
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
      {(rij || gevolgd) && <p className="zacht">{rij && <>Gecontroleerd <LokaleTijd iso={new Date(rij.bijgewerkt_at).toISOString()} fallback={wanneer(new Date(rij.bijgewerkt_at).toISOString())} /></>}{rij && gevolgd ? ' · ' : ''}{gevolgd ? 'automatisch om 06:00, 12:00 en 18:00' : ''}</p>}
    </section>
  );
}

type Kop = { id: string; titel: string; samenvatting: string; gepubliceerd: string; uitgever: string; gebeurtenis?: string };
type Groep = { hoofd: Kop; ook: Kop[] };
const RELATIE: Record<string, string> = { sector: 'Sector', economisch: 'Economie', geopolitiek: 'Geopolitiek' };

function Bundels({ groepen, scope, naar, relatie = false }: { groepen: Groep[]; scope: Scope; naar: (id: string | number, gebeurtenis?: string) => string; relatie?: boolean }) {
  return (
    <ul className="tijdlijn beurs-nieuws">
      {groepen.map((g) => (
        <li key={g.hoofd.id}>
          <Link href={naar(g.hoofd.id, g.hoofd.gebeurtenis)}>{g.hoofd.titel}</Link>
          <div className="zacht">{relatie && `${RELATIE[relatieFinance(g.hoofd, scope) ?? ''] ?? 'Mogelijk relevant'} · `}{[...new Set([g.hoofd, ...g.ook].map((a) => a.uitgever))].join(', ')} · {wanneer(g.hoofd.gepubliceerd)}</div>
        </li>
      ))}
    </ul>
  );
}

