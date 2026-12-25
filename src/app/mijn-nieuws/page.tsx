import Link from 'next/link';
import { interesseOpslaan } from '@/app/acties';
import { interesseVoorstel } from '@/app/acties-lezer';
import { verhaallijnenVan } from '@/lib/profiel';
import { BerichtKaart } from '@/components/bericht-kaart';
import { Kop } from '@/components/kop';
import { VerhaalVolgChip } from '@/components/verhaal-volg-chip';
import { metPad } from '@/lib/kruimels';
import { pool } from '@/lib/db';
import { beoordeel, gevolgd } from '@/lib/filters';
import type { Item } from '@/lib/inhoud';
import { delenTekst, delenUit, eigenTermen, interesseTekst as tekst, past, termen, zoektermenMetDelen, type Deel } from '@/lib/interesses';
import { interessesVan } from '@/lib/interesses-db';
import { vereisGebruiker } from '@/lib/sessie';
import { paginaContext } from '@/lib/pagina';
import { kaarten, reden } from '@/lib/selectie';

type Zoek = Promise<{ naam?: string; zoektermen?: string; uitsluitingen?: string; interesse?: string; delen?: string; in_finance?: string }>;

const PAD = [{ naam: 'Mijn Nieuws', href: '/mijn-nieuws' }];
const nieuwsteEerst = (a: Item, b: Item) => b.gepubliceerd.localeCompare(a.gepubliceerd);

export default async function MijnNieuws({ searchParams }: { searchParams: Zoek }) {
  const z = await searchParams;
  const gebruiker=await vereisGebruiker();
  const [context,interesses, lijnen, voorstellen,lees] = await Promise.all([
    paginaContext(),
    interessesVan(gebruiker.id), verhaallijnenVan(gebruiker.id),
    pool().query(`SELECT id, titel, uitleg FROM nz_interessevoorstellen WHERE gebruiker = $1 AND status = 'open' ORDER BY aangemaakt_at DESC LIMIT 3`, [gebruiker.id]).then((r) => r.rows).catch(() => []),
    pool().query(`SELECT verhaal, gelezen_at FROM nz_leesmomenten WHERE gebruiker = $1`, [gebruiker.id]),
  ]);
  const {regels,inhoud,opties}=context;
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

  // Alles wat je volgt als tegel: gevolgde verhalen, eigen interesses, gevolgde onderwerpen en verhaallijnen
  // (zonder dubbel: een verhaallijn bij een gevolgd verhaal is hetzelfde verhaal).
  const weekGrens = new Date(new Date().getTime() - 7 * 86_400_000).toISOString();
  const dezeWeek = (f: (i: Item) => boolean) => inhoud.items.filter((i) => i.herkomst === 'feed' && i.gepubliceerd >= weekGrens && f(i)).length;
  const tegels: { sleutel: string; soort: string; naam: string; meta: string; href: string }[] = [
    ...verhalen.map((v) => {
      const vorig = gelezen.get(v.id);
      const sinds = vorig ? inhoud.items.filter((i) => i.verhaal === v.id && new Date(i.gepubliceerd) > vorig).length : 0;
      return { sleutel: `v-${v.id}`, soort: 'Verhaal', naam: v.titel, meta: sinds ? `${sinds} nieuw` : `${perVerhaal.get(v.id) ?? 0} deze week`, href: metPad(`/verhaal/${encodeURIComponent(v.id)}`, PAD) };
    }),
    ...interesses.map((it) => ({ sleutel: `i-${it.id}`, soort: 'Interesse', naam: it.naam, meta: it.gedempt ? 'gedempt' : `${dezeWeek((i) => past(tekst(i), it))} deze week`, href: `/mijn-nieuws/interesse/${it.id}` })),
    ...volgOnderwerpen.flatMap((r) => {
      const o = inhoud.onderwerpen.get(r.doelId);
      return o ? [{ sleutel: `o-${o.id}`, soort: 'Onderwerp', naam: o.naam, meta: `${dezeWeek((i) => i.onderwerpen.includes(o.id))} deze week`, href: `/mijn-nieuws/onderwerp/${encodeURIComponent(o.id)}` }] : [];
    }),
    ...lijnen.filter((l) => (!l.verhaal_ref || !volgVerhaalIds.has(l.verhaal_ref)) && !interesses.some((i) => i.verhaallijn === Number(l.id))).map((l) => ({
      sleutel: `l-${l.id}`, soort: l.soort === 'interesse' ? 'Brede interesse' : 'Volgen', naam: l.titel, meta: l.status === 'concept' ? 'concept' : 'dossier', href: `/dossier/${encodeURIComponent(`verhaallijn:${l.id}`)}`,
    })),
  ];

  const bewerk = z.interesse ? interesses.find((i) => i.id === Number(z.interesse)) : undefined;
  const concept = z.naam ? {
    naam: z.naam.trim().slice(0, 100), zoektermen: termen(z.zoektermen ?? ''), uitsluitingen: termen(z.uitsluitingen ?? ''),
    delen: delenUit(z.delen ?? ''), inFinance: z.in_finance === '1',
  } : null;

  return (
    <main className="pagina">
      <Kop titel="Mijn Nieuws" sub="Verhalen, onderwerpen en interesses die je volgt" />
      <p><Link className="chip" href="/mijn-nieuws/bewaard">Bewaarde gebeurtenissen</Link></p>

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

      <section className="sectie" id="verhalen">
        <div className="sectie-kop"><h2>Mijn interesses</h2><Link prefetch={false} href="/verhalen">Verhalen beheren</Link></div>
        {tegels.length === 0 && <p className="leeg">Je volgt nog niets. Kies hieronder een verhaal of voeg een eigen interesse toe.</p>}
        <div className="tegels interesse-tegels">
          {tegels.map((t) => (
            <Link prefetch={false} key={t.sleutel} className="tegel interesse-tegel" href={t.href}>
              <span className="interesse-naam">{t.naam}</span>
              <span className="interesse-meta">{t.meta}</span>
            </Link>
          ))}
          <Link className="tegel interesse-tegel interesse-nieuw" href="/mijn-nieuws#interesse"><span className="interesse-naam">+ Toevoegen</span><span className="interesse-meta">Eigen interesse</span></Link>
        </div>
        {kiesbaar.length > 0 && (
          <details className="blok" open={tegels.length === 0}>
            <summary><strong>Verhalen kiezen</strong> <span className="zacht">({kiesbaar.length})</span></summary>
            <p className="zacht">Een verhaal is een lopend onderwerp; het gele label boven een bericht. Volg je het, dan komt het hierboven als tegel.</p>
            <ul className="bron-rijen">
              {kiesbaar.map((v) => (
                <li key={v.id} className="bron-rij verhaal-keuze">
                  <span className="verhaal-keuze-tekst">
                    <Link prefetch={false} href={metPad(`/verhaal/${encodeURIComponent(v.id)}`, PAD)}>{v.titel}</Link>
                    <span className="bron-aantal">{perVerhaal.get(v.id) ?? 0} berichten deze week{verborgenVerhalen.has(v.id) ? ' · verborgen' : ''}</span>
                  </span>
                  <VerhaalVolgChip id={v.id} naam={v.titel} volgt={false} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {losseBerichten.length > 0 && (
        <section className="sectie">
          <h2>Laatste uit je onderwerpen en bronnen</h2>
          {losseBerichten.map((k) => <BerichtKaart key={k.item.id} item={k.item} ook={k.ook} b={k.b} reden={reden(k, inhoud)} inhoud={inhoud} regels={regels} pad={PAD} />)}
        </section>
      )}

      <section className="sectie blok" id="interesse">
        <h2>{bewerk ? `Interesse aanpassen: ${bewerk.naam}` : 'Interesse toevoegen of Ik mis iets'}</h2>
        <p className="zacht">Eerst een voorproef; pas bij Opslaan verandert er iets.</p>
        <form action="/mijn-nieuws#interesse" className="formulier">
          {bewerk && <input type="hidden" name="interesse" value={bewerk.id} />}
          <label>Naam<input name="naam" required maxLength={100} defaultValue={concept?.naam ?? bewerk?.naam ?? ''} placeholder="Bijvoorbeeld Databricks of AI-modellen" /></label>
          <label>Zoektermen (met komma&apos;s)<input name="zoektermen" defaultValue={concept ? concept.zoektermen.join(', ') : (bewerk ? eigenTermen(bewerk).join(', ') : '')} placeholder="Leeg = de naam" /></label>
          <label>Uitsluitingen (met komma&apos;s)<input name="uitsluitingen" defaultValue={concept ? concept.uitsluitingen.join(', ') : bewerk?.uitsluitingen.join(', ') ?? ''} placeholder="Bijvoorbeeld beurskoers" /></label>
          <details className="geavanceerd" open={!!(concept?.delen.length || bewerk?.delen?.length || z.in_finance)}>
            <summary>Een hele markt volgen</summary>
            <label>Deelmarkten en spelers (één per regel)<textarea name="delen" rows={4} maxLength={2000} defaultValue={concept ? delenTekst(concept.delen) : delenTekst(bewerk?.delen)} placeholder={'Datawarehouses: snowflake, bigquery\nDatabricks\nDatagovernance: collibra, data governance'} /></label>
            <p className="zacht">Per regel een naam, met eventueel zoektermen achter een dubbele punt. Je kunt straks per deel filteren.</p>
            <label className="keuze"><input type="checkbox" name="in_finance" value="1" defaultChecked={concept ? concept.inFinance : bewerk?.in_finance ?? z.in_finance === '1'} /><span>Ook in Finance tonen</span></label>
          </details>
          <button className="knop">Voorproef bekijken</button>
        </form>
        {concept && <Voorproef concept={concept} items={inhoud.items.filter((i) => i.herkomst === 'feed')} interesseId={z.interesse} />}
      </section>

      <details className="blok sectie" id="verborgen">
        <summary><strong>Verborgen door je filters</strong> <span className="zacht">({verborgen.length} in twee dagen)</span></summary>
        {verborgen.length === 0 ? <p className="zacht">Je filters verbergen nu niets.</p> : <>
          <ul className="compact-lijst">{verborgen.slice(0, 8).map((i) => (
            <li key={i.id}><Link prefetch={false} href={`/bericht/${i.id}`}>{i.titel}</Link> <span className="zacht">· {inhoud.bronnen.get(i.bron)?.naam ?? i.bron}</span></li>
          ))}</ul>
          <p className="snel-links"><Link className="chip" href="/zoeken?weergave=breed">Alles met verborgen berichten</Link><Link className="chip chip-zacht" href="/filters">Filters aanpassen</Link></p>
        </>}
      </details>
    </main>
  );
}

function Voorproef({ concept: invoer, items, interesseId }: { concept: { naam: string; zoektermen: string[]; uitsluitingen: string[]; delen: Deel[]; inFinance: boolean }; items: Item[]; interesseId?: string }) {
  const concept = { ...invoer, zoektermen: zoektermenMetDelen(invoer.naam, invoer.zoektermen, invoer.delen) };
  const binnen = items.filter((i) => past(tekst(i), concept)).sort(nieuwsteEerst);
  const buiten = concept.uitsluitingen.length
    ? items.filter((i) => past(tekst(i), { ...concept, uitsluitingen: [] }) && !past(tekst(i), concept))
    : [];
  return (
    <div className="voorproef">
      <h3>Voorproef</h3>
      <p>{binnen.length} {binnen.length === 1 ? 'bericht valt' : 'berichten vallen'} binnen deze afbakening{buiten.length ? `, ${buiten.length} vallen erbuiten door je uitsluitingen` : ''}.</p>
      {concept.delen.length > 0 && <p className="zacht">{concept.delen.map((d) => `${d.naam} ${binnen.filter((i) => past(tekst(i), { naam: d.naam, zoektermen: d.termen, uitsluitingen: [] })).length}`).join(' · ')}</p>}
      <ul className="tijdlijn">
        {binnen.slice(0, 5).map((i) => <li key={i.id}>✓ {i.titel}</li>)}
        {buiten.slice(0, 3).map((i) => <li key={i.id} className="zacht">✗ {i.titel}</li>)}
      </ul>
      {binnen.length === 0 && <p className="zacht">Nu nog niets gevonden. Je kunt de interesse toch opslaan; NewsZoom toont nieuwe berichten zodra ze binnenkomen.</p>}
      <form action={interesseOpslaan}>
        {interesseId && <input type="hidden" name="interesse" value={interesseId} />}
        <input type="hidden" name="naam" value={concept.naam} />
        <input type="hidden" name="zoektermen" value={invoer.zoektermen.join(', ')} />
        <input type="hidden" name="uitsluitingen" value={concept.uitsluitingen.join(', ')} />
        <input type="hidden" name="delen" value={delenTekst(invoer.delen)} />
        {invoer.inFinance && <input type="hidden" name="in_finance" value="1" />}
        <button className="knop knop-hoofd">Opslaan</button>
      </form>
    </div>
  );
}
