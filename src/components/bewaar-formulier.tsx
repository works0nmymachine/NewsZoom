'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Formulier met expliciet Opslaan. Na een wijziging verschijnt "Niet opgeslagen"; wie dan de pagina verlaat
 * (link, terug, sluiten) krijgt een waarschuwing. Niets wordt automatisch opgeslagen.
 */
export function BewaarFormulier({ action, children, className = 'formulier', opslaanTekst = 'Opslaan', extraKnoppen }: {
  action: (f: FormData) => void | Promise<void>; children: React.ReactNode; className?: string; opslaanTekst?: string; extraKnoppen?: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [gewijzigd, zetGewijzigd] = useState(false);
  const [bezig, zetBezig] = useState(false);
  useEffect(() => {
    if (!gewijzigd) return;
    const verlaten = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    // Links binnen de app: navigatie van Next gaat niet via beforeunload, dus klikken onderscheppen.
    const klik = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest('a');
      if (!a || !a.href || a.target === '_blank' || ref.current?.contains(a)) return;
      if (!window.confirm('Je wijzigingen zijn nog niet opgeslagen. Toch weggaan?')) { e.preventDefault(); e.stopPropagation(); }
    };
    const terug = () => {
      if (!window.confirm('Je wijzigingen zijn nog niet opgeslagen. Toch weggaan?')) history.pushState(null, '', location.href);
    };
    history.pushState(null, '', location.href);
    window.addEventListener('beforeunload', verlaten);
    window.addEventListener('popstate', terug);
    document.addEventListener('click', klik, true);
    return () => {
      window.removeEventListener('beforeunload', verlaten);
      window.removeEventListener('popstate', terug);
      document.removeEventListener('click', klik, true);
    };
  }, [gewijzigd]);
  return (
    <form ref={ref} action={action} className={className} data-gewijzigd={gewijzigd ? 'ja' : undefined}
      onInput={() => zetGewijzigd(true)} onChange={() => zetGewijzigd(true)}
      onReset={() => setTimeout(() => zetGewijzigd(false))}
      onSubmit={() => { zetGewijzigd(false); zetBezig(true); }}>
      {children}
      <div className="bewaar-balk">
        <button className="knop knop-hoofd knop-klein" disabled={bezig}>{bezig ? 'Bezig…' : opslaanTekst}</button>
        {gewijzigd && <button type="reset" className="knop knop-klein knop-zacht">Wijzigingen weggooien</button>}
        {extraKnoppen}
        {gewijzigd && <span className="niet-opgeslagen" role="status">Niet opgeslagen</span>}
      </div>
    </form>
  );
}
