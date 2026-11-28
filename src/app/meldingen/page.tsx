import { meldingenGelezen } from '@/app/acties-beheer';
import { Kop } from '@/components/kop';
import { meldingenVan } from '@/lib/beheer';
import { vereisGebruiker } from '@/lib/sessie';
import { wanneer } from '@/lib/weergave';

export const metadata = { title: 'Meldingen · NewsZoom' };

/** Meldingen in de app: geen pushberichten. Gebundeld waar dat kan (bijvoorbeeld wachtende bronnen). */
export default async function Meldingen() {
  const g = await vereisGebruiker();
  const lijst = await meldingenVan(g.id);
  const open = lijst.filter((m) => !m.gelezen_at);
  return (
    <main className="pagina">
      <Kop titel="Meldingen" terug="/" />
      {open.length > 0 && (
        <form action={meldingenGelezen}><button className="knop knop-klein knop-zacht">Alles gelezen</button></form>
      )}
      {lijst.length === 0 ? <p className="leeg">Geen meldingen.</p> : (
        <ul className="melding-lijst">
          {lijst.map((m) => (
            <li key={m.id} className={m.gelezen_at ? 'gelezen' : 'ongelezen'}>
              <form action={meldingenGelezen}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="naar" value={m.link ?? '/meldingen'} />
                <button className="melding-knop">
                  <strong>{m.titel}</strong>
                  {m.tekst && <span className="zacht">{m.tekst}</span>}
                  <span className="zacht">{wanneer(new Date(m.bijgewerkt_at).toISOString())}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
