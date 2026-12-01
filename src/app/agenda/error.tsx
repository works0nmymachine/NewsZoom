'use client';
export default function AgendaError({reset}:{reset:()=>void}){
 return <main className="pagina"><h1>Bereikbaarheid</h1><p role="alert">De gegevens konden niet op tijd worden geladen. Probeer opnieuw.</p><button className="knop" onClick={reset}>Opnieuw laden</button></main>;
}
