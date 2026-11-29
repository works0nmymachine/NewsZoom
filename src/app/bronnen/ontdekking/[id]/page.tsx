import { notFound } from 'next/navigation';
import { bronOntdekken, bronOntdekkenMetAi, ontdekkingOpslaan } from '@/app/acties-bronnen';
import { aiBeschikbaar } from '@/lib/achtergrond';
import { BewaarFormulier } from '@/components/bewaar-formulier';
import { Kop } from '@/components/kop';
import { BESTEMMINGEN, bestaandeFeeds, INHOUDTYPE_NAAM, ontdekkingVan, PASSEND, type Inhoudtype, type Kandidaat } from '@/lib/bronbeheer';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';
import { EVENEMENT_CATEGORIEEN } from '../../../../../scripts/connectors/categorie.mjs';
import { CONNECTOR_NAMEN } from '../../../../../scripts/connectors/index.mjs';

export const metadata = { title: 'Bron onderzocht · NewsZoom' };

const WAT: Record<string, string> = { verkeer: 'Verkeersinformatie', evenementen: 'Evenementen', films: 'Films', nieuws: 'Nieuwsberichten' };
const PLEK: Record<string, string> = {
  'agenda-verkeer': 'Agenda → Bereikbaarheid', 'agenda-evenementen': 'Agenda → Uitgaan', 'agenda-films': 'Agenda → Films',
  'vandaag-lokaal': 'Vandaag → Lokaal (alleen belangrijke meldingen)', 'vandaag-nederland': 'Vandaag → Nederland (alleen grote verstoringen)',
  'vandaag-wereld': 'Vandaag → Wereld', 'vandaag-eigen': 'Vandaag → je eigen secties', volgen: 'Gevolgde verhalen',
};
const STAND = { werkt: 'Werkt', leeg: 'Werkt, maar nu leeg', fout: 'Werkt niet', 'key-nodig': 'Sleutel nodig op de server' } as const;

/** Eén zin over de versheid, in gewone taal. Alleen een waarschuwing als er iets mis is. */
function versheid(k: Kandidaat): string {
  const laatst = k.versheid?.nieuwste ? `laatste update ${wanneer(k.versheid.nieuwste)}` : '';
  if (k.oordeel === 'verouderd') return `Let op: verouderd${laatst ? `, ${laatst}` : ''}`;
  if (k.oordeel === 'onvolledig') return `Let op: gegevens zijn onvolledig${laatst ? ` · ${laatst}` : ''}`;
  return laatst ? `Actueel · ${laatst}` : '';
}

const minuten = (n: number) => (n >= 1440 ? (n === 1440 ? 'elke dag' : `elke ${Math.round(n / 1440)} dagen`) : n >= 60 ? (n === 60 ? 'elk uur' : `elke ${Math.round(n / 60)} uur`) : `elke ${n} minuten`);

/** Resultaat van een bronontdekking: per gegevensstroom wat erin zit, of het werkt en waar het komt. Expliciet opslaan. */
export default async function Ontdekking({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fout?: string }> }) {
  const [{ id }, z] = await Promise.all([params, searchParams]);
  const g = await vereisGebruiker();
  const o = await ontdekkingVan(Number(id));
  if (!o || (o.gebruiker && o.gebruiker !== g.id && g.rol !== 'beheerder')) notFound();
  const al = await bestaandeFeeds();
  const bezig = o.status === 'bezig' || o.ai_status === 'wachtend' || o.ai_status === 'bezig';
  const werkend = o.kandidaten.filter((k) => k.status !== 'fout');
  const kapot = o.kandidaten.filter((k) => k.status === 'fout');
  const naam = o.organisatie.naam || o.invoer.naam || o.invoer.url || 'Bron';
  const via = o.organisatie.aanbieders?.filter((a) => a && a !== naam) ?? [];
  return (
    <main className="pagina">
      {bezig && <meta httpEquiv="refresh" content="8" />}
      <Kop titel={naam} sub={o.organisatie.domein ?? undefined} pad={[{ naam: 'Bronnen', href: '/bronnen' }, { naam: 'Bron toevoegen', href: '/bronnen/nieuw' }]} />
      <p>
        {werkend.length ? `${werkend.length} ${werkend.length === 1 ? 'gegevensstroom' : 'gegevensstromen'} gevonden. Vink aan wat je wilt gebruiken, kies waar het in de app komt en sla op.` : 'Nog geen bruikbare gegevensstroom gevonden.'}
        {via.length > 0 && <span className="zacht"> De gegevens komen van {via.join(', ')}.</span>}
      </p>
      {o.meldingen.length > 0 && (werkend.length
        ? <details className="geavanceerd"><summary>Meer uitleg</summary>{o.meldingen.map((m, n) => <p key={n} className="zacht">{m}</p>)}</details>
        : <div className="blok">{o.meldingen.map((m, n) => <p key={n} className="zacht">{m}</p>)}</div>)}
      {o.fout && <p className="fout">{o.fout}</p>}
      {bezig && <p className="melding" aria-live="polite">AI zoekt naar officiële bronnen. Wat gevonden wordt, wordt eerst getest. Deze pagina ververst vanzelf.</p>}
      {o.ai_fout && <p className="fout">Zoeken met AI mislukt: {o.ai_fout}</p>}
      {z.fout === 'niets' && <p className="fout">Vink minstens één werkende gegevensstroom aan.</p>}
      {!bezig && !werkend.length && (
        <section className="sectie blok">
          <h2>Wat kun je nu doen?</h2>
          <p>NewsZoom heeft een vaste koppeling nodig die de site zelf aanbiedt, zoals een RSS-feed, een agenda-bestand (.ics) of een agendapagina met evenementgegevens erin. Gewone webpagina&apos;s leest NewsZoom niet over.</p>
          <ol className="stappen">
            <li><strong>Ken je zo&apos;n adres?</strong> Zoek op de site naar een RSS-icoon, &lsquo;Abonneren&rsquo;, &lsquo;Toevoegen aan agenda&rsquo; of &lsquo;iCal&rsquo;, kopieer dat adres en plak het hieronder. Ook de agendapagina zelf mag (bijvoorbeeld <span className="breekbaar">https://www.voorbeeld.nl/agenda</span>), niet de homepage.</li>
            <li><strong>Geen idee?</strong> {aiBeschikbaar() ? 'Laat AI zoeken naar officiële bronnen (kost een klein beetje budget).' : 'AI-zoeken kan pas als er een taalmodel is ingesteld.'}</li>
            <li><strong>Vindt dat ook niets?</strong> Dan biedt deze organisatie geen gegevens aan die NewsZoom mag ophalen. Je hoeft niets te doen; er wordt niets opgeslagen.</li>
          </ol>
          <form action={bronOntdekken} className="formulier">
            <input type="hidden" name="naam" value={o.invoer.naam ?? ''} />
            <label>Adres van de feed of agendapagina<input name="url" type="url" required maxLength={500} placeholder="https://" inputMode="url" defaultValue={o.invoer.url ?? ''} /></label>
            <button className="knop knop-hoofd knop-klein">Opnieuw onderzoeken</button>
          </form>
          {!o.ai_taak && aiBeschikbaar() && (
            <form action={bronOntdekkenMetAi}><input type="hidden" name="id" value={o.id} /><button className="knop knop-klein">Laat AI zoeken naar officiële bronnen</button></form>
          )}
        </section>
      )}
      {!bezig && werkend.length > 0 && !o.ai_taak && aiBeschikbaar() && !o.kandidaten.some((k) => k.status === 'werkt') && (
        <form action={bronOntdekkenMetAi}><input type="hidden" name="id" value={o.id} /><button className="knop knop-klein">Laat AI zoeken naar officiële bronnen</button></form>
      )}
      {o.kandidaten.length > 0 && (
        <BewaarFormulier action={ontdekkingOpslaan} className="formulier" opslaanTekst="Opslaan">
          <input type="hidden" name="id" value={o.id} />
          {werkend.map((k) => <KandidaatBlok key={k.id} k={k} bestaat={al.has(String(k.config.url))} />)}
          {kapot.length > 0 && (
            <details className="geavanceerd"><summary>Werkt niet ({kapot.length})</summary>
              <ul className="compact-lijst">{kapot.map((k) => <li key={k.id}>{k.naam}<div className="zacht">{k.fout}</div></li>)}</ul>
            </details>
          )}
          {g.rol === 'beheerder' && werkend.length > 0 && <label className="vink"><input type="checkbox" name="goedkeuren" defaultChecked /><span>{naam} meteen goedkeuren, zodat de gegevens direct zichtbaar zijn</span></label>}
          {g.rol !== 'beheerder' && <p className="zacht">Een beheerder keurt deze bron eerst goed; tot dan zie je de gegevens nog niet.</p>}
        </BewaarFormulier>
      )}
    </main>
  );
}

function KandidaatBlok({ k, bestaat }: { k: Kandidaat; bestaat: boolean }) {
  const werkt = k.status === 'werkt' || k.status === 'leeg' || k.status === 'key-nodig';
  const type = (k.inhoudtype ?? 'nieuws') as Inhoudtype;
  const interval = k.interval ?? ({ nieuws: 20, evenementen: 1440, films: 1440, verkeer: 5 } as Record<string, number>)[type];
  const regel = [WAT[type] ?? INHOUDTYPE_NAAM[type], `bijgewerkt ${minuten(interval)}`].join(' · ');
  const vers = versheid(k);
  return (
    <section className="kandidaat">
      <label className="vink kandidaat-kop">
        <input type="checkbox" name={`kies_${k.id}`} defaultChecked={k.status === 'werkt' && k.oordeel !== 'verouderd' && !bestaat} disabled={!werkt} />
        <span><strong>{k.naam}</strong><span className="zacht kandidaat-regel">{regel}</span></span>
      </label>
      <p className="kandidaat-stand">
        <span className={`status${k.status === 'werkt' ? '' : ' status-geen'}`}>{STAND[k.status]}</span>
        {vers && <span className={k.oordeel === 'verouderd' || k.oordeel === 'onvolledig' ? 'fout' : 'zacht'}>{vers}</span>}
        {bestaat && <span className="label label-zacht">Al toegevoegd</span>}
      </p>
      {k.status === 'key-nodig' && <p className="zacht">{k.fout}</p>}
      {werkt && (
        <fieldset className="bestemmingen">
          <legend>Waar tonen?</legend>
          {PASSEND[type].map((b) => {
            const a = k.aanbevelingen?.find((x) => x.bestemming === b);
            return (
              <label key={b} className="vink">
                <input type="checkbox" name={`best_${k.id}_${b}`} defaultChecked={!!a?.aanbevolen} />
                <span>{PLEK[b] ?? BESTEMMINGEN[b]}{a?.aanbevolen && <span className="label label-zacht">Aanbevolen</span>}
                  {a?.voorbeelden?.length ? <span className="zacht kandidaat-regel">Bijvoorbeeld: {a.voorbeelden.slice(0, 2).join(' · ')}</span> : null}</span>
              </label>
            );
          })}
        </fieldset>
      )}
      {k.voorbeelden && k.voorbeelden.length > 0 && (
        <details className="geavanceerd"><summary>Bekijk voorbeelden</summary>
          <ul className="compact-lijst">{k.voorbeelden.map((v, n) => (
            <li key={n}>{v.url ? <a href={v.url} target="_blank" rel="noopener noreferrer nofollow">{v.titel}</a> : v.titel}
              <span className="zacht">{v.datum ? ` · ${wanneer(v.datum)}` : ''}{v.plaats ? ` · ${v.plaats}` : ''}</span></li>
          ))}</ul>
        </details>
      )}
      {werkt && (
        <details className="geavanceerd"><summary>Geavanceerd</summary>
          <p className="zacht breekbaar">Techniek: {CONNECTOR_NAMEN[k.connector] ?? k.connector}{k.aanbieder ? ` van ${k.aanbieder}` : ''} · {k.aantal ?? 0} items opgehaald{k.kwaliteit != null ? ` · ${k.kwaliteit}% met titel, datum en link` : ''}{k.toelichting ? ` · ${k.toelichting}` : ''}</p>
          <div className="velden-rij">
            {type === 'evenementen' && (
              <label>Categorie
                <select name={`cat_${k.id}`} defaultValue=""><option value="">Automatisch per item</option>{EVENEMENT_CATEGORIEEN.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              </label>
            )}
            <label>Bijwerken elke (minuten)<input type="number" name={`interval_${k.id}`} min={1} max={10080} defaultValue={interval} /></label>
          </div>
        </details>
      )}
    </section>
  );
}
