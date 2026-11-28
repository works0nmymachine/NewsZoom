import { impactAanvragen } from '@/app/acties-lezer';
import type { Impact } from '@/lib/verhaallijnen';
import { alineas, wanneer } from '@/lib/weergave';

const ERNST = { klein: 'Kleine verandering', middel: 'Merkbare verandering', groot: 'Grote verandering' } as const;

/** Wat verandert dit artikel ten opzichte van het dossier? Uit de cache; anders op verzoek (één keer). */
export function ImpactBlok({ impact, taak, artikel, dossier, terug, beschikbaar }: {
  impact: Impact | null; taak: { status: string; fout: string | null } | null; artikel: string; dossier: string; terug: string; beschikbaar: boolean;
}) {
  const aanvraag = (tekst: string, opnieuw = false) => (
    <form action={impactAanvragen}>
      <input type="hidden" name="artikel" value={artikel} />
      <input type="hidden" name="dossier" value={dossier} />
      <input type="hidden" name="terug" value={terug} />
      {opnieuw && <input type="hidden" name="opnieuw" value="1" />}
      <button className={opnieuw ? 'chip chip-zacht' : 'knop knop-klein knop-hoofd'}>{tekst}</button>
    </form>
  );
  if (impact) {
    return (
      <div className="impact">
        <p className="impact-kop">
          <span className={`label${impact.nieuw ? '' : ' label-zacht'}`}>{impact.nieuw ? 'Nieuwe ontwikkeling' : 'Herhaling van bekend nieuws'}</span>
          <span className={`label label-ernst-${impact.ernst}`}>{ERNST[impact.ernst]}</span>
        </p>
        {impact.wat_nieuw && <p><strong>Wat is nieuw:</strong> {impact.wat_nieuw}</p>}
        {impact.wat_nieuw ? <p><strong>Wat is veranderd:</strong> {impact.wat_verandert}</p> : alineas(impact.wat_verandert).map((a, n) => <p key={n}>{a}</p>)}
        {impact.wat_gelijk && <p><strong>Wat blijft gelijk:</strong> {impact.wat_gelijk}</p>}
        {impact.waarom && <p><strong>Waarom het ertoe doet:</strong> {impact.waarom}</p>}
        {impact.verandert_beeld != null && <p><strong>Verandert het beeld van het verhaal?</strong> {impact.verandert_beeld ? 'Ja' : 'Nee'}</p>}
        {impact.voor_wie && <p><strong>Voor wie:</strong> {impact.voor_wie}</p>}
        {impact.onzeker && <p><strong>Nog onzeker:</strong> {impact.onzeker}</p>}
        {impact.vergeleken_met.length > 0 && (
          <details><summary className="zacht">Vergeleken met ({impact.vergeleken_met.length})</summary>
            <ul className="zacht">{impact.vergeleken_met.map((v, n) => <li key={n}>{v.datum} · {v.titel}</li>)}</ul>
          </details>
        )}
        <p className="zacht">Automatisch geanalyseerd tegen het dossier{impact.model ? ` (${impact.model})` : ''}, {wanneer(new Date(impact.at).toISOString())}. Niet gecontroleerd door een redactie.</p>
        {beschikbaar && aanvraag('Opnieuw analyseren', true)}
      </div>
    );
  }
  if (taak && (taak.status === 'wachtend' || taak.status === 'bezig')) {
    return <div className="impact" aria-live="polite"><meta httpEquiv="refresh" content="10" /><p><strong>Bezig met vergelijken…</strong> <span className="zacht">Deze pagina ververst elke 10 seconden.</span></p></div>;
  }
  if (!beschikbaar) return <p className="zacht">Impactanalyse kan nog niet: er is geen taalmodel ingesteld of de functie Tijdlijn en dossier staat uit.</p>;
  return (
    <div className="impact">
      {taak?.status === 'mislukt' && <p className="fout">Analyse mislukt: {taak.fout}</p>}
      {taak?.status === 'klaar' && <p className="zacht">Geen analyse mogelijk (bijvoorbeeld: nog geen dossier, of de bron is niet goedgekeurd).</p>}
      <p className="zacht">Vergelijk dit bericht met de geschiedenis van het dossier: is het echt nieuw, en wat verandert er voor wie?</p>
      {aanvraag(taak ? 'Opnieuw proberen' : 'Analyseer tegen het dossier', !!taak)}
    </div>
  );
}
