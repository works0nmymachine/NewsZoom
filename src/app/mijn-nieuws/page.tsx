import Link from 'next/link';
import { interesseOpslaan, interesseWijzig } from '@/app/acties';
import { interesseVoorstel } from '@/app/acties-lezer';
import { verhaallijnenVan } from '@/lib/profiel';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Kop } from '@/components/kop';
import { VerhaalKaart } from '@/components/verhaal-kaart';
import { VerhaalVolgChip } from '@/components/verhaal-volg-chip';
import { pool } from '@/lib/db';
import { beoordeel, gevolgd } from '@/lib/filters';
import type { Item } from '@/lib/inhoud';
import { past, termen, type Interesse } from '@/lib/interesses';
import { interessesVan } from '@/lib/interesses-db';
import { paginaContext } from '@/lib/pagina';
import { kaarten, reden } from '@/lib/selectie';

type Zoek = Promise<{ naam?: string; zoektermen?: string; uitsluitingen?: string; interesse?: string }>;

// De bron telt mee: een bericht van de Databricks-blog hoort bij de interesse Databricks, ook als de kop het niet noemt.
const tekst = (i: Item) => `${i.titel} ${i.samenvatting} ${i.nieuw ?? ''} ${i.uitgever ?? ''} ${i.bron.replace(/-/g, ' ')}`;
const nieuwsteEerst = (a: Item, b: Item) => b.gepubliceerd.localeCompare(a.gepubliceerd);

export default async function MijnNieuws({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const { gebruiker, regels, inhoud, opties } = await paginaContext();
  const [interesses, lijnen, voorstellen] = await Promise.all([
    interessesVan(gebruiker.id), verhaallijnenVan(gebruiker.id),
    pool().query(`SELECT id, titel, uitleg FROM nz_interessevoorstellen WHERE gebruiker = $1 AND status = 'open' ORDER BY aangemaakt_at DESC LIMIT 3`, [gebruiker.id]).then((r) => r.rows).catch(() => []),
  ]);
  const lees = await pool().query(`SELECT verhaal, gelezen_at FROM nz_leesmomenten WHERE gebruiker = $1`, [gebruiker.id]);
  const gelezen = new Map<string, Date>(lees.rows.map((r) => [r.verhaal, r.gelezen_at]));

  const verhalen = [...inhoud.verhalen.values()].filter((v) => gevolgd({ verhaal: v.id, onderwerpen: v.onderwerpen, bron: '' }, regels));
  const volgOnderwerpen = regels.filter((r) => r.doelSoort === 'onderwerp' && r.actie === 'meer');
  const volgVerhaalIds = new Set(verhalen.map((v) => v.id));
  // Alle verhalen om uit te kiezen: de drukste (meeste berichten deze week) eerst.
  const perVerhaal = new Map<string, number>();
  for (const i of inhoud.items) if (i.verhaal && i.herkomst === 'feed') perVerhaal.set(i.verhaal, (perVerhaal.get(i.verhaal) ?? 0) + 1);
  const verborgenVerhalen = new Set(regels.filter((r) => r.doelSoort === 'verhaal' && r.actie === 'verbergen').map((r) => r.doelId));
  const kiesbaar = [...inhoud.verhalen.values()].filter((v) => !volgVerhaalIds.has(v.id))
    .sort((a, b) => (perVerhaal.get(b.id) ?? 0) - (perVerhaal.get(a.id) ?? 0) || a.titel.localeCompare(b.titel));
  // Wat je filters wegdrukken (laatste twee dagen): hier zichtbaar, zodat niets ongemerkt verdwijnt.
  const grens = new Date(new Date().getTime() - 2 * 86_400_000).toISOString();
  const verborgen = inhoud.items.filter((i) => i.herkomst === 'feed' && i.gepubliceerd >= grens && !beoordeel(i, regels).zichtbaar)
    .sort(nieuwsteEerst);
  const losseBerichten = kaarten(inhoud.items.filter((i) => (!i.verhaal || !volgVerhaalIds.has(i.verhaal)) && gevolgd(i, regels)), regels, new Date(), opties).slice(0, 15);

  const bewerk = z.interesse ? interesses.find((i) => i.id === Number(z.interesse)) : undefined;
  const concept = z.naam ? {
    naam: z.naam.trim().slice(0, 100), zoektermen: termen(z.zoektermen ?? ''), uitsluitingen: termen(z.uitsluitingen ?? ''),
  } : null;

  return (
    <main className="pagina">
      <Kop titel="Mijn Nieuws" sub="Verhalen, onderwerpen en interesses die je volgt" />

      {voorstellen.length > 0 && (
        <section className="sectie">
          <h2>Misschien ook interessant</h2>
          <ul className="compact-lijst">
            {voorstellen.map((v: { id: number; titel: string; uitleg: string }) => (
              <li key={v.id}>
                <form action={interesseVoorstel} className="regelrij">
                  <input type="hidden" name="id" value={v.id} />
                  <span className="regelrij-doel"><strong>{v.titel}</strong> <span className="zacht">{v.uitleg}</span></span>
                  <span className="regelrij-knoppen">
                    <button className="chip" name="wat" value="volgen">Volgen</button>
                    <button className="chip chip-zacht" name="wat" value="afwijzen">Nee</button>
                  </span>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lijnen.length > 0 && (
        <section className="sectie">
          <div className="sectie-kop"><h2>Volgen</h2><Link href="/volgen">Alles</Link></div>
          <p className="snel-links">{lijnen.slice(0, 8).map((l) => <Link key={l.id} className="chip" href={`/dossier/${encodeURIComponent(`verhaallijn:${l.id}`)}`}>{l.titel}{l.status === 'concept' ? ' · concept' : ''}</Link>)}</p>
        </section>
      )}

      <section className="sectie" id="verhalen">
        <div className="sectie-kop"><h2>Gevolgde verhalen</h2><Link href="/verhalen">Beheren</Link></div>
        {verhalen.length === 0 && <p className="leeg">Je volgt nog geen verhaal. Kies er hieronder een.</p>}
        {verhalen.map((v) => {
          const vorig = gelezen.get(v.id);
          const sinds = vorig ? inhoud.items.filter((i) => i.verhaal === v.id && new Date(i.gepubliceerd) > vorig).length : 0;
          return (
            <div key={v.id}>
              <VerhaalKaart verhaal={v} inhoud={inhoud} sinds={sinds} />
              <p className="snel-links"><VerhaalVolgChip id={v.id} naam={v.titel} volgt /></p>
            </div>
          );
        })}
        {kiesbaar.length > 0 && (
          <details className="blok" open={verhalen.length === 0}>
            <summary><strong>Verhalen kiezen</strong> <span className="zacht">({kiesbaar.length})</span></summary>
            <p className="zacht">Een verhaal is een lopend onderwerp; het gele label boven een bericht. Volg je het, dan staat het hier met wat er nieuw is.</p>
            <ul className="bron-rijen">
              {kiesbaar.map((v) => (
                <li key={v.id} className="bron-rij verhaal-keuze">
                  <span className="verhaal-keuze-tekst">
                    <Link href={`/verhaal/${encodeURIComponent(v.id)}`}>{v.titel}</Link>
                    <span className="bron-aantal">{perVerhaal.get(v.id) ?? 0} berichten deze week{verborgenVerhalen.has(v.id) ? ' · verborgen' : ''}</span>
                  </span>
                  <VerhaalVolgChip id={v.id} naam={v.titel} volgt={false} />
                </li>
              ))}
            </ul>
            <p className="zacht"><Link href="/verhalen">Verhalen beheren</Link>: titel, trefwoorden en gebied aanpassen, of een verhaal verwijderen.</p>
          </details>
        )}
      </section>

      {(volgOnderwerpen.length > 0 || losseBerichten.length > 0) && (
        <section className="sectie">
          <h2>Uit gevolgde onderwerpen en bronnen</h2>
          {volgOnderwerpen.length > 0 && <p className="zacht">Je volgt: {volgOnderwerpen.map((r) => inhoud.onderwerpen.get(r.doelId)?.naam ?? r.doelId).join(', ')}.</p>}
          {losseBerichten.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} reden={reden(k, inhoud)} inhoud={inhoud} regels={regels} />)}
        </section>
      )}

      <section className="sectie">
        <h2>Eigen interesses</h2>
        {interesses.length === 0 && <p className="leeg">Nog geen eigen interesses. Voeg hieronder bijvoorbeeld een bedrijf, organisatie of onderwerp toe.</p>}
        {interesses.map((it) => <InteresseBlok key={it.id} it={it} items={inhoud.items} inhoud={inhoud} regels={regels} />)}
      </section>

      <section className="sectie blok" id="interesse">
        <h2>{bewerk ? `Interesse aanpassen: ${bewerk.naam}` : 'Interesse toevoegen of Ik mis iets'}</h2>
        <p className="zacht">Eerst een voorproef; pas bij Opslaan verandert er iets.</p>
        <form action="/mijn-nieuws#interesse" className="formulier">
          {bewerk && <input type="hidden" name="interesse" value={bewerk.id} />}
          <label>Naam<input name="naam" required maxLength={100} defaultValue={concept?.naam ?? bewerk?.naam ?? ''} placeholder="Bijvoorbeeld Databricks of AI-modellen" /></label>
          <label>Zoektermen (met komma&apos;s)<input name="zoektermen" defaultValue={concept ? concept.zoektermen.join(', ') : bewerk?.zoektermen.join(', ') ?? ''} placeholder="Leeg = de naam" /></label>
          <label>Uitsluitingen (met komma&apos;s)<input name="uitsluitingen" defaultValue={concept ? concept.uitsluitingen.join(', ') : bewerk?.uitsluitingen.join(', ') ?? ''} placeholder="Bijvoorbeeld beurskoers" /></label>
          <button className="knop">Voorproef bekijken</button>
        </form>
        {concept && <Voorproef concept={concept} items={inhoud.items} interesseId={z.interesse} />}
      </section>

      <details className="blok sectie" id="verborgen">
        <summary><strong>Verborgen door je filters</strong> <span className="zacht">({verborgen.length} in twee dagen)</span></summary>
        {verborgen.length === 0 ? <p className="zacht">Je filters verbergen nu niets.</p> : <>
          <ul className="compact-lijst">{verborgen.slice(0, 8).map((i) => (
            <li key={i.id}><Link href={`/bericht/${i.id}`}>{i.titel}</Link> <span className="zacht">· {inhoud.bronnen.get(i.bron)?.naam ?? i.bron}</span></li>
          ))}</ul>
          <p className="snel-links"><Link className="chip" href="/zoeken?weergave=breed">Alles met verborgen berichten</Link><Link className="chip chip-zacht" href="/filters">Filters aanpassen</Link></p>
        </>}
      </details>
    </main>
  );
}

function InteresseBlok({ it, items, inhoud, regels }: { it: Interesse; items: Item[]; inhoud: Awaited<ReturnType<typeof paginaContext>>['inhoud']; regels: Awaited<ReturnType<typeof paginaContext>>['regels'] }) {
  const treffers = it.gedempt ? [] : items.filter((i) => past(tekst(i), it) && beoordeel(i, regels).zichtbaar).sort(nieuwsteEerst).slice(0, 5);
  return (
    <div className="interesse">
      <div className="sectie-kop">
        <h3>{it.naam}{it.gedempt && <span className="label label-zacht">Gedempt</span>}</h3>
        <form action={interesseWijzig} className="knoppenrij">
          <input type="hidden" name="interesse" value={it.id} />
          <input type="hidden" name="terug" value="/mijn-nieuws" />
          <Link className="chip" href={`/mijn-nieuws?interesse=${it.id}#interesse`}>Te breed / aanpassen</Link>
          <button className="chip" name="wat" value={it.gedempt ? 'activeer' : 'demp'}>{it.gedempt ? 'Activeren' : 'Dempen'}</button>
          <button className="chip chip-zacht" name="wat" value="verwijder">Verwijderen</button>
        </form>
      </div>
      <p className="zacht">Zoekt op: {(it.zoektermen.length ? it.zoektermen : [it.naam]).join(', ')}{it.uitsluitingen.length ? `; niet: ${it.uitsluitingen.join(', ')}` : ''}</p>
      {!it.gedempt && treffers.length === 0 && <p className="leeg">Nog geen nieuws gevonden. De interesse blijft bewaard; nieuwe berichten uit de gevolgde bronnen verschijnen hier vanzelf.</p>}
      {treffers.map((i) => <BerichtKaart key={i.id} item={i} inhoud={inhoud} regels={regels} />)}
    </div>
  );
}

function Voorproef({ concept, items, interesseId }: { concept: { naam: string; zoektermen: string[]; uitsluitingen: string[] }; items: Item[]; interesseId?: string }) {
  const binnen = items.filter((i) => past(tekst(i), concept)).sort(nieuwsteEerst);
  const buiten = concept.uitsluitingen.length
    ? items.filter((i) => past(tekst(i), { ...concept, uitsluitingen: [] }) && !past(tekst(i), concept))
    : [];
  return (
    <div className="voorproef">
      <h3>Voorproef</h3>
      <p>{binnen.length} {binnen.length === 1 ? 'bericht valt' : 'berichten vallen'} binnen deze afbakening{buiten.length ? `, ${buiten.length} vallen erbuiten door je uitsluitingen` : ''}.</p>
      <ul className="tijdlijn">
        {binnen.slice(0, 5).map((i) => <li key={i.id}>✓ {i.titel}</li>)}
        {buiten.slice(0, 3).map((i) => <li key={i.id} className="zacht">✗ {i.titel}</li>)}
      </ul>
      {binnen.length === 0 && <p className="zacht">Nu nog niets gevonden. Je kunt de interesse toch opslaan; NewsZoom toont nieuwe berichten zodra ze binnenkomen.</p>}
      <form action={interesseOpslaan}>
        {interesseId && <input type="hidden" name="interesse" value={interesseId} />}
        <input type="hidden" name="naam" value={concept.naam} />
        <input type="hidden" name="zoektermen" value={concept.zoektermen.join(', ')} />
        <input type="hidden" name="uitsluitingen" value={concept.uitsluitingen.join(', ')} />
        <button className="knop knop-hoofd">Opslaan</button>
      </form>
    </div>
  );
}
