import Link from 'next/link';
import { categorieenStandaard } from '@/app/acties';

type Cat = { id: string; naam: string; icoon?: string };

/** Zoekparameters met cat vervangen (leeg = standaard, '-' = niets gekozen). */
function href(pad: string, z: Record<string, string | undefined>, cat: string | undefined) {
  const p = new URLSearchParams(Object.entries({ ...z, cat }).filter(([, v]) => v) as [string, string][]);
  return `${pad}${p.size ? `?${p}` : ''}`;
}

/**
 * Categorieën los aan en uit tikken (meerdere tegelijk) voor deze lijst; Alles en Niets; en optioneel de huidige
 * keuze als standaard bewaren (expliciet). Zonder keuze in de adresregel geldt de standaard.
 */
export function CategorieKeuze({ pad, z, categorieen, gekozen, standaard, aantallen, bewaren = false }: {
  pad: string; z: Record<string, string | undefined>; categorieen: Cat[]; gekozen: string[]; standaard: string[];
  aantallen?: Map<string, number>; bewaren?: boolean;
}) {
  const alle = categorieen.map((c) => c.id);
  const zelfde = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const naar = (lijst: string[]) => href(pad, z, zelfde(lijst, standaard) ? undefined : lijst.length ? lijst.join(',') : '-');
  return (
    <div className="categorie-keuze">
      <div className="filters-rij">
        <Link className="chip" href={naar(alle)} aria-current={zelfde(gekozen, alle) ? 'true' : undefined}>Alles</Link>
        <Link className="chip" href={naar([])} aria-current={gekozen.length === 0 ? 'true' : undefined}>Niets</Link>
      </div>
      <div className="cat-rij">
        {categorieen.map((c) => {
          const aan = gekozen.includes(c.id);
          return (
            <Link key={c.id} className="cat-chip" data-cat={c.id} aria-pressed={aan} scroll={false} replace
              href={naar(aan ? gekozen.filter((x) => x !== c.id) : [...gekozen, c.id])} title={aan ? `${c.naam} uitzetten` : `${c.naam} aanzetten`}>
              {c.icoon && <span className="cat-icoon" aria-hidden="true">{c.icoon}</span>}
              <span className="cat-tekst">{c.naam}</span>
              {aantallen && <span className="cat-aantal">{aantallen.get(c.id) ?? 0}</span>}
            </Link>
          );
        })}
      </div>
      {bewaren && !zelfde(gekozen, standaard) && (
        <form action={categorieenStandaard} className="knoppenrij">
          <input type="hidden" name="pad" value={pad} />
          {gekozen.map((c) => <input key={c} type="hidden" name="aan" value={c} />)}
          {alle.map((c) => <input key={c} type="hidden" name="alle" value={c} />)}
          <button className="knop knop-klein knop-hoofd">Als standaard bewaren</button>
          <span className="zacht">Nu alleen voor deze lijst.</span>
        </form>
      )}
    </div>
  );
}
