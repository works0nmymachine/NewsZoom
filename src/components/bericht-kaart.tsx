import Link from 'next/link';
import { samenvattingAanvragen, verhaalVolgen } from '@/app/acties-lezer';
import type { Bevestiging } from '@/lib/bevestiging';
import { beoordeel, type Beoordeling, type Regel } from '@/lib/filters';
import type { Persoonlijk } from '@/lib/persoonlijk';
import { SNELACTIES } from '@/lib/snelkoppelingen';
import type { Herkomst } from '@/lib/herkenning';
import type { Item, Samengevoegd } from '@/lib/inhoud';
import { metPad, type Kruimel } from '@/lib/kruimels';
import { beschrijfRegel, wanneer, wanneerKort } from '@/lib/weergave';
import { Icoon } from './iconen';
import { KaartMenu, RegelKnoppen, type Doel } from './kaart-menu';
import { GebruikLink, NietDeelKnop, SignaalKnop } from './signaal-knoppen';

type Props = {
  item: Item; inhoud: Samengevoegd; regels: Regel[];
  ook?: Item[]; b?: Beoordeling; reden?: string | null; nieuwSinds?: Date | null;
  toonVerhaal?: boolean; compact?: boolean; tochGetoond?: boolean; toonCategorie?: boolean;
  p?: Persoonlijk; bevestiging?: Bevestiging; snel?: string[]; scherm?: string; afbeeldingen?: boolean;
  gelezen?: boolean;
  lijnen?: { id: string; titel: string }[]; // gevolgde verhaallijnen waar dit bericht aan gekoppeld is
  pad?: Kruimel[]; // kruimelpad voor de berichtpagina (waar je vandaan kwam)
};

const effect = (e: number, soort: string) => (soort === 'niet_interessant' ? `×${e.toFixed(2)}` : `${e >= 0 ? '+' : ''}${e.toFixed(2)}`);

const redactie = (i: Item) => i.uitgever ?? i.bron;

function waaromOnderwerp(h: Herkomst, inhoud: Samengevoegd, item: Item): string {
  const naam = inhoud.onderwerpen.get(h.id)?.naam ?? h.id;
  if (h.via === 'bron') return `${naam}: elk bericht van ${inhoud.bronnen.get(item.bron)?.naam ?? item.bron} valt hieronder.`;
  if (h.via === 'categorie') return `${naam}: de bron zelf rekent dit tot “${h.term}”.`;
  if (h.via === 'verhaal') return `${naam}: hoort bij het gekoppelde verhaal.`;
  return `${naam}: herkend aan “${h.term}”.`;
}

/** Eén bericht. De titel opent het verhaal (of het artikel); de bronnaam opent altijd het artikel; de rest zit achter ⋯. */
export function BerichtKaart({ item, inhoud, regels, ook = [], b, reden, nieuwSinds, toonVerhaal = true, compact = false, tochGetoond = false, toonCategorie = false,
  p, bevestiging, snel = [], scherm = 'lijst', afbeeldingen = false, gelezen, lijnen, pad }: Props) {
  const bron = inhoud.bronnen.get(item.bron);
  const bronNaam = item.uitgever ?? bron?.naam ?? item.bron;
  const verhaal = item.verhaal ? inhoud.verhalen.get(item.verhaal) : undefined;
  const beoordeling = b ?? beoordeel(item, regels);
  const huidig = (soort: Doel['soort'], id: string) => regels.find((r) => r.doelSoort === soort && r.doelId === id)?.actie ?? null;
  const doelen: Doel[] = [
    ...(verhaal ? [{ soort: 'verhaal' as const, id: verhaal.id, naam: verhaal.titel, huidig: huidig('verhaal', verhaal.id) }] : []),
    ...item.onderwerpen.map((o) => ({ soort: 'onderwerp' as const, id: o, naam: inhoud.onderwerpen.get(o)?.naam ?? o, huidig: huidig('onderwerp', o) })),
    { soort: 'bron' as const, id: item.bron, naam: bronNaam, huidig: huidig('bron', item.bron) },
  ];
  const berichtUrl = item.gebeurtenis ? `/gebeurtenis/${encodeURIComponent(item.gebeurtenis)}` : `/bericht/${encodeURIComponent(item.id)}`;
  const verhaalUrl = verhaal ? `/verhaal/${verhaal.id}?bericht=${encodeURIComponent(item.id)}` : null;
  // Origineel via /a/: legt een zwak leessignaal vast en opent de uitgever.
  const origineel = item.herkomst === 'feed' ? `/a/${encodeURIComponent(item.id)}` : item.url;
  const feedNr = item.herkomst === 'feed' ? Number(item.id.slice(5)) : null;
  const scope = verhaal ? { scope: 'verhaal' as const, doel: verhaal.id, naam: `“${verhaal.titel}”` }
    : item.onderwerpen[0] ? { scope: 'onderwerp' as const, doel: item.onderwerpen[0], naam: inhoud.onderwerpen.get(item.onderwerpen[0])?.naam ?? item.onderwerpen[0] }
    : { scope: 'uitgever' as const, doel: item.bron, naam: bronNaam };
  const lijnenHier = lijnen ?? [];
  const isNieuw = !!nieuwSinds && new Date(item.gepubliceerd) > nieuwSinds;
  const andere = ook.filter((o) => redactie(o) !== redactie(item));
  const ookNamen = [...new Set(andere.map((o) => o.uitgever ?? inhoud.bronnen.get(o.bron)?.naam ?? o.bron))];
  const verborgen = !beoordeling.zichtbaar;
  const voettekst = ookNamen.length > 0
    ? <>Ook bij {ookNamen.slice(0, 3).join(', ')}{ookNamen.length > 3 ? ` en ${ookNamen.length - 3} meer` : ''}</>
    : reden;
  const metVoet = !!voettekst || !!verhaal || snel.length > 0;

  // Adaptieve snelkoppelingen: alleen acties die de lezer zelf vaak gebruikt, op vaste posities.
  const Snel = ({ actie }: { actie: string }) => {
    if (actie === 'leuk') return <SignaalKnop klein soort="leuk" scope={scope.scope} doel={scope.doel} naam={scope.naam} label="Interessant" scherm={scherm} actie="leuk" />;
    // Snelknop: alleen dit bericht. Een heel onderwerp, verhaal of bron afwijzen kies je bewust via ⋯.
    if (actie === 'niet_interessant') return <SignaalKnop klein soort="niet_interessant" scope="artikel" doel={item.id} naam="dit bericht" label="Niet interessant" scherm={scherm} actie="niet_interessant" />;
    if (actie === 'achtergrond' && !verhaal) return <GebruikLink className="snelknop" scherm={scherm} actie="achtergrond" href={`/achtergrond/${encodeURIComponent(item.id)}`}>Achtergrond</GebruikLink>;
    if (actie === 'samenvatten' && feedNr && !item.aiSamenvatting) return (
      <form action={samenvattingAanvragen}><input type="hidden" name="artikel" value={item.id} /><input type="hidden" name="terug" value="/" /><input type="hidden" name="scherm" value={scherm} /><button className="snelknop">Samenvatten</button></form>
    );
    if (actie === 'volgen' && verhaal) return (
      <form action={verhaalVolgen}><input type="hidden" name="verhaal_ref" value={verhaal.id} /><input type="hidden" name="terug" value="/" /><input type="hidden" name="scherm" value={scherm} /><button className="snelknop">Volg</button></form>
    );
    return null;
  };

  const menu = (
    <KaartMenu titel={item.titel}>
      <section className="paneel-sectie">
        <h4>Waarom zie ik dit?</h4>
        {beoordeling.doorslaggevend
          ? <p>{beschrijfRegel(beoordeling.doorslaggevend, inhoud)}</p>
          : <p>Geen persoonlijke regel. De volgorde komt van belang, actualiteit{ook.length ? ' en het aantal bronnen' : ''}.</p>}
        {beoordeling.toegepast.length > 1 && (
          <ul>{beoordeling.toegepast.filter((r) => r !== beoordeling.doorslaggevend).map((r) => <li key={r.id}>Ook: {beschrijfRegel(r, inhoud)}</li>)}</ul>
        )}
        {item.gekoppeld && verhaal && <p className="zacht">Automatisch gekoppeld aan “{verhaal.titel}” op trefwoorden.</p>}
        {item.waaromOnderwerp && item.waaromOnderwerp.length > 0 && (
          <ul className="zacht">{item.waaromOnderwerp.map((h) => <li key={h.id}>{waaromOnderwerp(h, inhoud, item)}</li>)}</ul>
        )}
        {item.herkomst === 'feed' && item.onderwerpen.length === 0 && <p className="zacht">Geen onderwerp herkend; filters op onderwerp gelden hier niet.</p>}
        {p && p.factoren.length > 0 && (
          <ul className="factoren">{p.factoren.map((f, n) => <li key={n}><span>{f.label}</span> <span className="zacht">{effect(f.effect, f.soort)}</span></li>)}</ul>
        )}
        {bevestiging?.belangrijk && (
          <p className="zacht">Bevestiging: {bevestiging.onafhankelijk} onafhankelijke {bevestiging.onafhankelijk === 1 ? 'uitgever' : 'uitgevers'}; nodig {bevestiging.vereist}.{item.syndicatie ? ' Dit is een overgenomen bericht.' : ''}</p>
        )}
        <p className="zacht">Gepubliceerd {wanneer(item.gepubliceerd)}{item.opgehaald ? ` · opgehaald ${wanneer(item.opgehaald)}` : ''}.</p>
      </section>
      <section className="paneel-sectie">
        <h4>Niet interessant</h4>
        <p className="zacht">Alleen dit bericht, of bewust een heel verhaal, onderwerp of bron.</p>
        <div className="knoppenrij">
          <SignaalKnop soort="niet_interessant" scope="artikel" doel={item.id} naam="dit bericht" label="Dit bericht" scherm={scherm} actie="niet_interessant" />
          {verhaal && <SignaalKnop soort="niet_interessant" scope="verhaal" doel={verhaal.id} naam="dit verhaal" label="Dit verhaal" scherm={scherm} actie="niet_interessant" />}
          {item.onderwerpen.slice(0, 2).map((o) => <SignaalKnop key={o} soort="niet_interessant" scope="onderwerp" doel={o} naam={inhoud.onderwerpen.get(o)?.naam ?? o} label={inhoud.onderwerpen.get(o)?.naam ?? o} scherm={scherm} actie="niet_interessant" />)}
          <SignaalKnop soort="niet_interessant" scope="uitgever" doel={item.bron} naam={bronNaam} label={bronNaam} scherm={scherm} actie="niet_interessant" />
        </div>
        <div className="knoppenrij">
          <SignaalKnop soort="leuk" scope={scope.scope} doel={scope.doel} naam={scope.naam} label={`Interessant: ${scope.naam}`} scherm={scherm} actie="leuk" />
        </div>
        {lijnenHier.length > 0 && feedNr && (
          <div className="knoppenrij">{lijnenHier.map((l) => <NietDeelKnop key={l.id} lijn={Number(l.id)} artikel={feedNr} titel={l.titel} />)}</div>
        )}
      </section>
      {andere.length > 0 && (
        <section className="paneel-sectie">
          <h4>Ook bij</h4>
          <ul className="ook-lijst">
            {andere.map((o) => (
              <li key={o.id}><a href={o.url} rel="noopener noreferrer" target="_blank">{inhoud.bronnen.get(o.bron)?.naam ?? o.bron}: {o.titel}</a> <span className="zacht">{wanneerKort(o.gepubliceerd)}</span></li>
            ))}
          </ul>
        </section>
      )}
      <section className="paneel-sectie">
        <h4>Aanpassen</h4>
        <RegelKnoppen doelen={doelen} />
      </section>
      {feedNr && !item.aiSamenvatting && (
        <form action={samenvattingAanvragen} className="paneel-sectie">
          <input type="hidden" name="artikel" value={item.id} />
          <input type="hidden" name="terug" value={verhaalUrl ?? '/'} />
          <input type="hidden" name="scherm" value={scherm} />
          <button className="chip"><Icoon naam="ai" grootte={14} />Samenvatten met AI</button>
        </form>
      )}
      <p className="paneel-links">
        <a href={origineel} rel="noopener noreferrer" target="_blank">Lees bij {bronNaam} <Icoon naam="extern" grootte={14} /></a>
        {!verhaal && <GebruikLink scherm={scherm} actie="achtergrond" href={`/achtergrond/${encodeURIComponent(item.id)}`}>Achtergrond</GebruikLink>}
        <Link prefetch={false} href="/filters">Mijn filters</Link>
      </p>
    </KaartMenu>
  );

  return (
    <article className={`kaart${verborgen && !tochGetoond ? ' kaart-verborgen' : ''}${isNieuw ? ' kaart-nieuw' : ''}`}>
      {verborgen && beoordeling.doorslaggevend && (
        <p className="verborgen-melding">{tochGetoond ? 'Toch getoond bij zoeken. ' : 'Verborgen in je gefilterde weergave. '}{beschrijfRegel(beoordeling.doorslaggevend, inhoud)}</p>
      )}
      <div className="kaart-rij">
        <div className="kaart-hoofd">
          {toonCategorie ? (
            // Categorie (onderwerp, anders Nederland/Wereld/Lokaal), met het verhaal erachter als dat er is.
            <p className="kaart-verhaal kaart-categorie">
              <span>{(item.onderwerpen[0] && inhoud.onderwerpen.get(item.onderwerpen[0])?.naam) || ({ nederland: 'Nederland', wereld: 'Wereld', lokaal: 'Lokaal' } as Record<string, string>)[item.reikwijdte] || 'Nieuws'}</span>
              {toonVerhaal && verhaal && <> · <Link prefetch={false} href={`/verhaal/${verhaal.id}`}>{verhaal.titel}</Link></>}
            </p>
          ) : toonVerhaal && verhaal && <p className="kaart-verhaal"><Link prefetch={false} href={`/verhaal/${verhaal.id}`}>{verhaal.titel}</Link></p>}
          <h3 className="kaart-titel">
            {/* Titel opent het bericht in de app (samenvatting en link); de bronnaam hieronder gaat direct naar de site. */}
            <Link prefetch={false} href={pad ? metPad(berichtUrl, pad) : berichtUrl}>{item.titel}</Link>
          </h3>
          <div className="kaart-meta">
            <a className="bronlink" href={origineel} rel="noopener noreferrer" target="_blank" aria-label={`Lees bij ${bronNaam} (opent nieuw venster)`}>
              {bronNaam}<Icoon naam="extern" grootte={13} />
            </a>
            <time dateTime={item.gepubliceerd} title={wanneer(item.gepubliceerd)}>{wanneerKort(item.gepubliceerd)}</time>
            {isNieuw && gelezen !== true && <span className="label label-nieuw">Nieuw</span>}
            {gelezen === true && <span className="label label-zacht">Gelezen</span>}
            {item.taal === 'en' && <span className="label label-zacht" title="Engelstalig">EN</span>}
            {item.soort === 'mededeling' && <span className="label label-zacht">Mededeling</span>}
            {item.breaking && <span className="label label-breaking" title={item.breaking}>Breaking</span>}
            {bevestiging && !bevestiging.bevestigd && <span className="label label-zacht" title={`Nog maar ${bevestiging.onafhankelijk} onafhankelijke uitgever(s); ${bevestiging.vereist} nodig`}>Nog niet bevestigd</span>}
            {!metVoet && <div className="kaart-meta-menu">{menu}</div>}
          </div>
        </div>
        {afbeeldingen && item.afbeelding && (
          // eslint-disable-next-line @next/next/no-img-element -- afbeelding van de uitgever, bewust zonder optimalisatieserver
          <img className="kaart-beeld" src={item.afbeelding} alt="" width={84} height={84} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        )}
      </div>
      {!compact && (item.aiSamenvatting || item.samenvatting) && <p className="kaart-samenvatting">{item.aiSamenvatting ?? item.samenvatting}</p>}
      {item.nieuw && <p className="nieuw"><strong>Nieuw:</strong> {item.nieuw}</p>}
      {metVoet && <div className="kaart-voet">
        <span className="kaart-reden">{voettekst}</span>
        <div className="kaart-knoppen">
          {verhaal && (
            <Link prefetch={false} className="knop-tekst" href={`${verhaalUrl}#achtergrond`}><Icoon naam="laag" grootte={16} />Achtergrond</Link>
          )}
          {snel.filter((a) => a in SNELACTIES).map((a) => <Snel key={a} actie={a} />)}
          {menu}
        </div>
      </div>}
    </article>
  );
}

