/** Lokale laadstatus: andere secties blijven leesbaar terwijl deze sectie laadt. */
export function SectieLaden({tekst}:{tekst:string}) {
  return <p className="zacht" role="status" aria-busy="true">{tekst}</p>;
}
