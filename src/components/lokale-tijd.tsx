'use client';

import { useEffect, useState } from 'react';

/** Absolute tijd volgens de taalinstelling en tijdzone van het apparaat.
 * SSR toont een veilige placeholder; hydratatie vervangt deze door de lokale weergave.
 */
export function LokaleTijd({ iso, fallback }: { iso: string; fallback: string }) {
  const [tekst, zetTekst] = useState(fallback);
  useEffect(() => {
    const datum = new Date(iso);
    if (!Number.isFinite(datum.getTime())) return;
    zetTekst(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(datum));
  }, [iso]);
  return <time dateTime={iso}>{tekst}</time>;
}
