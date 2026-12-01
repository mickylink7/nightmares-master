# World & Calendar · candidate 0.3.0

- Master `alpha-030-calendar-rc/`
- Player `player-030-calendar-rc/`
- Anteprima locale, dalla radice del repository con `?preview=1` per entrambe le plance. Il Master può caricare sette PG fittizi e associarli a identità `local-test-…`.
- Staging isolato preesistente `nightmares-06d3-m0051-stage`. Il cloud delle due candidate riconosce solo il suo origin e i percorsi esatti. Il Player mantiene lo schema e lo spazio dei dati personali 06D3 sullo stesso origin, con app Firebase, cache e scope PWA separati.

## Dati e autorizzazioni

- `calendar/v1/revision` è il contatore di concorrenza. La prima scrittura parte da 1 e ogni transazione lo incrementa di una unità.
- `calendar/v1/clock/date` è il numero intero di giorni dall’inizio dell’Anno Zero, a partire da zero. `clock/from` è incluso dopo un avanzamento e permette di individuare i compleanni attraversati. La correzione e il ripristino lo azzerano.
- `calendar/v1/births/{pg}` è il giorno di nascita del personaggio. Il Master legge il nodo completo e lo aggiorna in transazione. Il Player legato a un PG attivo legge la data e la propria nascita. La relazione è verificata dalle tabelle reciproche `bindings` e `owners` preesistenti.
- Il calendario è assente negli archivi precedenti. L’assenza equivale a data da impostare e nessuna nascita. Le regole candidate aggiungono un solo ramo radice, senza cambiare lo schema dell’archivio 06D2.
- Istantanee e revisioni sono confrontate prima di modificare i dati. Una scrittura concorrente rende obsoleta la vista di partenza. In anteprima il calendario usa una chiave locale dedicata, Web Locks e aggiornamenti via BroadcastChannel.
- La sezione Archivio del Master esporta separatamente il registro e il calendario. Conservare entrambi i file in luogo privato e ripristinare per primo il registro. Il backup calendario contiene data e nascite e viene validato mediante SHA-256 e origine. Un ripristino legacy lascia la data e le nascite del calendario invariate. I dati dei PG assenti rimangono nel backup calendario, e il ripristino del file richiede che gli ID esistano nel registro.
- Il calendario è disponibile al Player durante una connessione associata. Gli avvisi mostrano il compleanno del giorno e, per la sessione connessa, un compleanno attraversato dall’ultimo avanzamento ricevuto. Le regole personali e il ciclo offline della scheda conservano il comportamento 06D3.

## Canone

Il mandato definisce periodi, durata, giorni della settimana, riferimento cronologico e data minima della campagna. I cinque Giorni Fuori dal Tempo sono numerati senza giorno settimanale. L’interfaccia usa `d.C.` e gestisce gli anni da 0 a 9999 come limite tecnico. Il materiale consultato non documenta nomi dei cinque giorni, festività, intercalazioni, dettagli liturgici o data esatta di apertura. Il Master sceglie l’impostazione iniziale nell’anno 400 d.C., dal giorno 94 della Veglia alla fine dell’anno.

## Collaudo

Nightmares CI mantiene 309 verifiche precedenti e aggiunge 19 verifiche su motore e backup, autorizzazioni RTDB e browser. Il generatore `rules.py` proietta il ramo calendario sul regolamento esistente. CI usa un’identità Master sintetica e un progetto demo. Il deploy delle regole in produzione richiede un mandato separato.
