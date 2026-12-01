import Link from 'next/link';
import { wanneer } from '@/lib/weergave';
import { waaromLeeg } from '@/lib/agenda-db';

type B = { id: string; naam: string; laatste_succes: Date | null; gz: { status: string; tekst: string } };

/** Lege lijst met de echte reden: geen bronnen, storing, quarantaine, filters, of gewoon niets gepland. */
const TYPE: Record<string, string> = { evenementen: 'evenementen', films: 'films', verkeer: 'verkeer' };

export function LeegAgenda({ bronnen, totaal, wat, wisFilters }: { bronnen: B[]; totaal: number; wat: string; wisFilters: string }) {
  const reden = waaromLeeg(bronnen, totaal);
  if (reden === 'geen-bronnen') return <p className="leeg">Nog geen bronnen voor {wat}. <Link href={`/bronnen/voorstellen?type=${TYPE[wat] ?? 'evenementen'}`}>Bronnen zoeken</Link> of <Link href="/bronnen/nieuw">zelf toevoegen</Link>.</p>;
  if (reden === 'quarantaine') return <p className="leeg">De bronnen voor {wat} wachten op goedkeuring door een beheerder.</p>;
  if (reden === 'storing') return <p className="leeg">De bronnen voor {wat} synchroniseren nu niet (storing, gepauzeerd of nog niet opgehaald). Zie de bronstatus hieronder.</p>;
  if (reden === 'filters') return <p className="leeg">Je filters sluiten alle {totaal} items uit. <Link href={wisFilters}>Filters wissen</Link></p>;
  if (bronnen.some((b) => b.gz.status !== 'ok')) return <p className="leeg">Geen meldingen uit de beschikbare bronnen in deze periode. Niet alle bronnen zijn beschikbaar; het overzicht kan onvolledig zijn.</p>;
  return <p className="leeg">Niets gevonden in deze periode.</p>;
}

/** Status van de bronnen onder een agenda-onderdeel: laatste synchronisatie, storingen, verouderde data. */
export function AgendaBronStatus({ bronnen, type }: { bronnen: B[]; type?: 'evenementen' | 'films' | 'verkeer' }) {
  const storing = bronnen.filter((b) => b.gz.status !== 'ok').length;
  return (
    <details className="blok sectie bronstatus">
      <summary><strong>Bronnen</strong> <span className="zacht">{bronnen.length} · {storing ? `${storing} niet beschikbaar` : 'alles werkt'}</span></summary>
      <ul className="bron-rijen">
        {bronnen.map((b) => (
          <li key={b.id} className="bron-rij">
            <Link className="bron-naam" href={`/bronnen/${encodeURIComponent(b.id)}`}>{b.naam}</Link>
            <span className={`status${b.gz.status === 'ok' ? '' : b.gz.status === 'storing' ? ' status-mislukt' : ' status-geen'}`}>{b.gz.status === 'ok' && b.laatste_succes ? wanneer(new Date(b.laatste_succes).toISOString()) : b.gz.tekst}</span>
          </li>
        ))}
      </ul>
      <p className="zacht snel-links">{type && <Link href={`/bronnen/voorstellen?type=${type}`}>Bronnen zoeken</Link>}<Link href="/bronnen/nieuw">Zelf toevoegen</Link></p>
    </details>
  );
}
