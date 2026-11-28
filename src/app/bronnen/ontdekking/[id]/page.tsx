import { notFound } from 'next/navigation';
import { bronOntdekkenMetAi, ontdekkingOpslaan } from '@/app/acties-bronnen';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { BESTEMMINGEN, bestaandeFeeds, INHOUDTYPE_NAAM, ontdekkingVan, PASSEND, type Inhoudtype, type Kandidaat } from '@/lib/bronbeheer';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { EVENEMENT_CATEGORIEEN } from '../../../../../scripts/connectors/categorie.mjs';
import { CONNECTOR_NAMEN } from '../../../../../scripts/connectors/index.mjs';

export const metadata = { title: 'Bron onderzocht · NewsZoom' };

const STATUS = { werkt: 'Werkt', leeg: 'Werkt, maar leeg', fout: 'Werkt niet', 'key-nodig': 'API-key nodig' } as const;
const OORDEEL: Record<string, string> = { goed: 'goede kwaliteit', onvolledig: 'onvolledige gegevens', verouderd: 'verouderd', leeg: 'leeg' };

/** Resultaat van een bronontdekking: geteste koppelingen, echte voorbeelden, aanbevolen bestemmingen. Expliciet opslaan. */
export default async function Ontdekking({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fout?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const g = await vereisGebruiker();
  const o = await ontdekkingVan(Number(id));
  if (!o || (o.gebruiker && o.gebruiker !== g.id && g.rol !== 'beheerder')) notFound();
  const al = await bestaandeFeeds();
  const bezig = o.status === 'bezig' || o.ai_status === 'wachtend' || o.ai_status === 'bezig';
  const bruikbaar = o.kandidaten.filter((k) => k.status !== 'fout');
  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="8" />}
      <Kop titel={o.organisatie.naam || o.invoer.naam || o.invoer.url || 'Bron'} sub={[o.organisatie.domein, o.organisatie.land, o.organisatie.taal?.toUpperCase()].filter(Boolean).join(' · ')} terug="/bronnen/nieuw" />
      {o.organisatie.aanbieders && o.organisatie.aanbieders.length > 0 && <p className="zacht">Data via: {o.organisatie.aanbieders.join(', ')}</p>}
      {o.meldingen.map((m, n) => <p key={n} className="melding">{m}</p>)}
      {o.fout && <p className="fout">{o.fout}</p>}
      {bezig && <p className="melding" aria-live="polite">AI zoekt naar officiële databronnen; gevonden adressen worden daarna getest. Deze pagina ververst vanzelf.</p>}
      {o.ai_fout && <p className="fout">AI-zoektocht mislukt: {o.ai_fout}</p>}
      {z.fout === 'niets' && <p className="fout">Kies minstens één werkende koppeling.</p>}
      {!bezig && !o.ai_taak && !o.kandidaten.some((k) => k.status === 'werkt') && (
        <form action={bronOntdekkenMetAi}><input type="hidden" name="id" value={o.id} /><button className="knop knop-klein">Laat AI zoeken naar officiële bronnen</button></form>
      )}
      {o.kandidaten.length > 0 && (
        <BewaarFormulier action={ontdekkingOpslaan} className="formulier" opslaanTekst="Gekozen bronnen opslaan">
          <input type="hidden" name="id" value={o.id} />
          {o.kandidaten.map((k) => <KandidaatBlok key={k.id} k={k} bestaat={al.has(String(k.config.url))} />)}
          {g.rol === 'beheerder' && bruikbaar.length > 0 && <label className="keuze"><input type="checkbox" name="goedkeuren" defaultChecked /><span>Uitgever direct goedkeuren</span></label>}
          {g.rol !== 'beheerder' && <p className="zacht">De uitgever komt in quarantaine tot een beheerder hem goedkeurt; tot dan zie je de inhoud niet.</p>}
        </BewaarFormulier>
      )}
    </main>
  );
}

function KandidaatBlok({ k, bestaat }: { k: Kandidaat; bestaat: boolean }) {
  const werkt = k.status === 'werkt' || k.status === 'leeg' || k.status === 'key-nodig';
  const type = (k.inhoudtype ?? 'nieuws') as Inhoudtype;
  return (
    <fieldset className="kandidaat">
      <legend>
        <label className="keuze"><input type="checkbox" name={`kies_${k.id}`} defaultChecked={k.status === 'werkt' && k.oordeel !== 'verouderd' && !bestaat} disabled={!werkt} /><span>{k.naam}</span></label>
      </legend>
      <p className="zacht kandidaat-kop">
        <span className={`status${k.status === 'werkt' ? '' : k.status === 'fout' ? ' status-mislukt' : ' status-geen'}`}>{STATUS[k.status]}</span>
        {' '}{CONNECTOR_NAMEN[k.connector] ?? k.connector}{k.aanbieder ? ` · ${k.aanbieder}` : ''} · {INHOUDTYPE_NAAM[type]}
        {k.aantal != null && ` · ${k.aantal} items`}{k.kwaliteit != null && ` · ${k.kwaliteit}% compleet`}{k.oordeel && ` · ${OORDEEL[k.oordeel] ?? k.oordeel}`}
        {k.versheid?.nieuwste && ` · nieuwste ${wanneer(k.versheid.nieuwste)}`}{bestaat && ' · al gekoppeld'}
      </p>
      {k.fout && <p className="fout">{k.fout}</p>}
      {k.toelichting && <p className="zacht">{k.toelichting}</p>}
      {k.voorbeelden && k.voorbeelden.length > 0 && (
        <details className="geavanceerd"><summary>Voorbeelden ({k.voorbeelden.length})</summary>
          <ul className="compact-lijst">{k.voorbeelden.map((v, n) => (
            <li key={n}>{v.url ? <a href={v.url} target="_blank" rel="noopener noreferrer nofollow">{v.titel}</a> : v.titel}
              <span className="zacht">{v.datum ? ` · ${wanneer(v.datum)}` : ''}{v.plaats ? ` · ${v.plaats}` : ''}{v.categorie ? ` · ${v.categorie}` : ''}</span></li>
          ))}</ul>
        </details>
      )}
      {werkt && (
        <div className="bestemmingen">
          <p className="zacht" style={{ margin: '0.3rem 0' }}>Bestemmingen (aanbevolen staan aan; per item bepaalt de inhoud waar het echt verschijnt):</p>
          {PASSEND[type].map((b) => {
            const a = k.aanbevelingen?.find((x) => x.bestemming === b);
            return (
              <div key={b} className="bestemming-rij">
                <label className="keuze"><input type="checkbox" name={`best_${k.id}_${b}`} defaultChecked={!!a?.aanbevolen} /><span>{BESTEMMINGEN[b]}</span></label>
                <span className="zacht">{a?.reden}{a?.voorbeelden?.length ? `: ${a.voorbeelden.slice(0, 2).join(' · ')}` : ''}</span>
              </div>
            );
          })}
          <div className="velden-rij">
            {type === 'evenementen' && (
              <label>Categorie (override)
                <select name={`cat_${k.id}`} defaultValue=""><option value="">Automatisch per item</option>{EVENEMENT_CATEGORIEEN.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              </label>
            )}
            <label>Elke (minuten)<input type="number" name={`interval_${k.id}`} min={1} max={10080} defaultValue={k.interval ?? ({ nieuws: 20, evenementen: 1440, films: 1440, verkeer: 5 } as Record<string, number>)[type]} /></label>
          </div>
        </div>
      )}
    </fieldset>
  );
}
