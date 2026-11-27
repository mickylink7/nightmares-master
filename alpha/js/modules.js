// Registro dei moduli: le release indicano disponibilità futura, non funzionalità attive.
export const modules = [
 {id:'home',name:'Home',icon:'home',version:'0.1.0',description:'Dashboard operativa della campagna.'},
 {id:'session',name:'Sessione',icon:'users',version:'0.2.0',description:'Lobby, presenze, timer, esperienza e gestione della sessione.'},
 {id:'players',name:'Personaggi',icon:'users',version:'0.2.0',description:'Presenze e informazioni condivise dei personaggi. Le schede cartacee restano il riferimento.'},
 {id:'messages',name:'Messaggi',icon:'message',version:'0.2.0',description:'Comunicazioni riservate ai destinatari e conferma di presa visione.'},
 {id:'calendar',name:'Calendario',icon:'calendar',version:'0.3.0',description:'Calendario della Ferita, data corrente e ricorrenze.'},
 {id:'places',name:'Luoghi',icon:'pin',version:'0.3.0',description:'Posizione della campagna e cronologia delle sessioni.'},
 {id:'combat',name:'Combattimento',icon:'sword',version:'0.4.0',description:'Iniziativa, ordine dei turni e supporto al combattimento.'},
 {id:'bestiary',name:'Bestiario',icon:'book',version:'0.4.0',description:'Consultazione delle creature e collegamento all’iniziativa.'},
 {id:'dm',name:'DM Screen',icon:'panel',version:'0.5.0',description:'Riferimenti rapidi e regole di consultazione.'},
 {id:'spells',name:'Incantesimi',icon:'spark',version:'0.5.0',description:'Consultazione degli incantesimi.'},
 {id:'travel',name:'Viaggi',icon:'route',version:'0.6.0',description:'Percorsi, distanze e tempi di viaggio.'},
 {id:'prices',name:'Prezzi',icon:'coin',version:'0.6.0',description:'Economia, prezzi e disponibilità regionali.'},
 {id:'names',name:'Nomi',icon:'pen',version:'0.7.0',description:'Generazione di nomi e cognomi coerenti con il mondo.'},
 {id:'dragons',name:'Draghi',icon:'spark',version:'0.7.0',description:'Strumenti per la creazione di draghi.'},
 {id:'npc',name:'PNG',icon:'user',version:'0.7.0',description:'Registro dei personaggi non giocanti.'},
 {id:'treasure',name:'Tesori',icon:'chest',version:'0.7.0',description:'Generazione dei tesori e gestione delle ricompense.'},
 {id:'rituals',name:'Rituali',icon:'spark',version:'0.8.0',description:'Preparazione e risoluzione dei rituali.'},
 {id:'pressure',name:'Pressione',icon:'gauge',version:'0.8.0',description:'Pressione locale e storico delle variazioni.'},
 {id:'circles',name:'Cerchi',icon:'circle',version:'0.8.0',description:'Cerchi abiurativi, capacità e stabilità.'}
];
const paths={home:'<path d="M3 11 12 3l9 8v10h-6v-7H9v7H3z"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',message:'<path d="M3 4h18v13H9l-6 4z"/><path d="M7 9h10M7 12h7"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>',pin:'<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',sword:'<path d="m4 20 5-5m-4-4 8 8M9 15l9-10 4-2-2 4-10 9M3 21l2-2"/>',book:'<path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-2-1-6-2-10 1zm0 0v15"/>',panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',spark:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',route:'<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9"/>',coin:'<circle cx="12" cy="12" r="9"/><path d="M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v12"/>',pen:'<path d="m3 21 5-1L21 7l-4-4L4 16zM14 6l4 4"/>',chest:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 11h18m-11 0v4h4v-4"/>',gauge:'<path d="M3 19a9 9 0 1 1 18 0zM12 15l4-5"/>',circle:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>'};
export function icon(name){const el=document.createElement('span');el.className='ico';el.setAttribute('aria-hidden','true');el.innerHTML=`<svg viewBox="0 0 24 24">${paths[name]||paths.circle}</svg>`;return el;}
