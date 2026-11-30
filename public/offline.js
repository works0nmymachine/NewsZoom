const status=document.getElementById('status'), inhoud=document.getElementById('inhoud');
function element(tag,tekst,ouder){const e=document.createElement(tag);e.textContent=String(tekst??'');ouder.appendChild(e);return e;}
function render(){
 inhoud.replaceChildren();
 try{
 const d=JSON.parse(localStorage.getItem('nz-offline-digest')||'null');
 if(!d||d.gebruiker!==localStorage.getItem('nz-offline-optin')){status.textContent='Geen offline kopie beschikbaar. Zet offline lezen online aan.';return;}
 status.textContent='Opgeslagen op '+new Date(d.bijgewerkt).toLocaleString('nl-NL')+'. Mogelijk verouderd; geen nieuwe berichten.';
 for(const s of d.secties){element('h2',s.naam,inhoud);for(const i of s.items){const a=element('article','',inhoud);element('h3',i.titel,a);element('small',i.bron,a);element('p',i.tekst,a);}}
 }catch{status.textContent='Geen leesbare offline kopie.';}
}
document.getElementById('wis').addEventListener('click',()=>{localStorage.removeItem('nz-offline-optin');localStorage.removeItem('nz-offline-digest');render();});render();
