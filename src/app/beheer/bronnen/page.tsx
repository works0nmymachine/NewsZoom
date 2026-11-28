import Link from 'next/link';
import { uitgeversBesluit, vertrouwenZetten } from '@/app/acties-beheer';
import { Kop } from '@/components/kop';
import { uitgevers } from '@/lib/beheer';
import { vereisteBronnen } from '@/lib/bevestiging';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Bronnen beoordelen · NewsZoom' };

const STATUSSEN = { wachtend: 'Wachtend', migratie: 'Bij migratie goedgekeurd', goedgekeurd: 'Goedgekeurd', uitgesteld: 'Uitgesteld', afgewezen: 'Afgewezen' } as const;
const VIA: Record<string, string> = { gdelt: 'GDELT', configuratie: 'feeds.json', 'bron-toevoegen': 'Bron toevoegen', scan: 'Scan met AI', onderzoek: 'AI-onderzoek', verfijnen: 'Verfijnen' };
const VERTROUWEN = { '-2': 'Veel lager', '-1': 'Lager', '0': 'Standaard', '1': 'Hoger', '2': 'Veel hoger' } as const;

/**
 * Bronnen beoordelen: nieuwe uitgevers staan in quarantaine tot een beheerder beslist. Niets wordt automatisch
 * goedgekeurd. Vertrouwen verandert alleen de bevestigingseis voor belangrijke beweringen.
 */
export default async function BronnenBeoordelen({ searchParams }: { searchParams: Promise<{ status?: string; besluit?: string; n?: string }> }) {
  const z = await searchParams;
  const g = await vereisGebruiker();
  if (g.rol !== 'beheerder') return <main className="pagina"><Kop titel="Bronnen beoordelen" terug="/" /><p className="leeg">Alleen voor beheerders.</p></main>;
  const status = (z.status && z.status in STATUSSEN ? z.status : 'wachtend') as keyof typeof STATUSSEN;
  const lijst = await uitgevers(status);
  return (
    <main className="pagina">
      <Kop titel="Bronnen beoordelen" sub="Quarantaine, goedkeuring en vertrouwen" terug="/beheer" />
      <nav className="segmenten segmenten-klein" aria-label="Status">
        {Object.entries(STATUSSEN).map(([k, naam]) => <Link key={k} href={`/beheer/bronnen?status=${k}`} aria-current={k === status ? 'page' : undefined}>{naam}</Link>)}
      </nav>
      {z.besluit && <p className="gelukt" role="status">{z.n} {z.n === '1' ? 'uitgever' : 'uitgevers'} {z.besluit === 'goedkeuren' ? 'goedgekeurd' : z.besluit === 'afwijzen' ? 'afgewezen' : 'een week uitgesteld'}.</p>}
      {status === 'migratie' && <p className="zacht">Deze uitgevers stonden al in de configuratie en zijn bij de migratie goedgekeurd zonder beoordeling. Controleer ze en wijs af wat niet past.</p>}
      {status === 'wachtend' && <p className="zacht">Berichten van deze uitgevers verschijnen nergens in de app (ook niet in zoeken, dossiers of Scan met AI) tot je ze goedkeurt. De voorbeelden hieronder zijn alleen voor de beoordeling.</p>}
      {lijst.length === 0 ? <p className="leeg">Geen uitgevers met deze status.</p> : (
        <form action={uitgeversBesluit}>
          <input type="hidden" name="terug" value={status} />
          <ul className="beoordeel-lijst">
            {lijst.map((u) => (
              <li key={u.id} id={`u${u.id}`} className="beoordeel-rij">
                <label className="beoordeel-kop">
                  <input type="checkbox" name="id" value={u.id} />
                  <span><strong>{u.naam}</strong> <span className="zacht">{u.domein}</span></span>
                </label>
                <p className="zacht beoordeel-bewijs">
                  {[u.land, u.taal?.toUpperCase(), `via ${VIA[u.ontdekt_via] ?? u.ontdekt_via}`, `${u.aantal_artikelen} artikelen gezien`,
                    `sinds ${wanneer(new Date(u.eerst_gezien_at).toISOString())}`, (u.beoordeling as { https?: boolean }).https === false ? 'geen https' : 'https']
                    .filter(Boolean).join(' · ')}
                  {u.status === 'goedgekeurd' && ` · bevestiging: ${vereisteBronnen(u.vertrouwen)} ${vereisteBronnen(u.vertrouwen) === 1 ? 'uitgever' : 'uitgevers'}`}
                </p>
                {u.voorbeelden.length > 0 && (
                  <details className="beoordeel-voorbeelden">
                    <summary>Voorbeelden ({u.voorbeelden.length})</summary>
                    <ul>{u.voorbeelden.map((v) => <li key={v.url}><a href={v.url} rel="noopener noreferrer nofollow" target="_blank">{v.titel}</a></li>)}</ul>
                  </details>
                )}
                {u.status === 'goedgekeurd' && (
                  <span className="vertrouwen">
                    <select name="vertrouwen" form={`v${u.id}`} defaultValue={String(u.vertrouwen)} aria-label={`Vertrouwen ${u.naam}`}>
                      {Object.entries(VERTROUWEN).map(([k, n]) => <option key={k} value={k}>Vertrouwen: {n}</option>)}
                    </select>
                    <button className="chip" form={`v${u.id}`}>Opslaan</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <div className="bewaar-balk vast-onder">
            <span className="zacht">Aangevinkt:</span>
            {status !== 'goedgekeurd' && <button className="knop knop-klein knop-hoofd" name="wat" value="goedkeuren">Goedkeuren</button>}
            {status !== 'afgewezen' && <button className="knop knop-klein" name="wat" value="afwijzen">Afwijzen</button>}
            {status === 'wachtend' && <button className="knop knop-klein knop-zacht" name="wat" value="uitstellen">Week uitstellen</button>}
          </div>
        </form>
      )}
      {lijst.filter((u) => u.status === 'goedgekeurd').map((u) => (
        <form key={u.id} id={`v${u.id}`} action={vertrouwenZetten} hidden>
          <input type="hidden" name="id" value={u.id} />
          <input type="hidden" name="terug" value={status} />
        </form>
      ))}
      <p className="zacht">Vertrouwen is geen waarheid. Hoger vertrouwen betekent dat één bevestiging volstaat voor een belangrijke bewering; lager dat er drie onafhankelijke uitgevers nodig zijn. Overgenomen persbureauberichten tellen niet als onafhankelijk.</p>
    </main>
  );
}
