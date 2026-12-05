# M011.1-R2 · ADR sulla persistenza Player

## Raccomandazione

**CONDITIONAL GO** per progettare un'integrazione successiva. IndexedDB rende fattibile la transazione locale che unisce scheda, Carico, sovraccarico e coda di ricevuta. Le Rules di laboratorio riservano la quota a una copia autorizzata senza sincronizzare la scheda. Prima di un GO operativo occorrono una barriera verificabile per i client legacy e una procedura proporzionata per backup e perdita della copia con un'operazione aperta. Migrazione definitiva, apertura delle ricevute e M011.2 richiedono ulteriori decisioni del PO.

## Schema locale

Il database isola origine, ambiente sintetico, UID Player, PG e ID casuale di installazione. L'ID locale individua uno storage. Un principal tecnico autenticato e un'epoca identificano la copia autorizzata. L'identificazione non usa un fingerprint.

| Store IndexedDB | Chiave | Contenuto |
|---|---|---|
| `sheet` | `current` | Scheda sintetica v2, identità della copia, revisione monotona, checkpoint rituale e ultimo undo personale. |
| `operations` | ID del rituale per PG | Posto, epoca, principal, checkpoint, Carico prima/dopo, limite, eccesso, CD e bonus effettivi. Il tiro rituale pendente è separato dal lancio ordinario. |
| `outbox` | Stesso ID | Attestazione minima di commit locale. Contiene ID, posto, epoca e principal. |

La transazione `readwrite` sui tre store richiede durabilità `strict`, rilegge la scheda corrente, calcola l'effetto e scrive i record insieme. Il successo viene pubblicato su `oncomplete`. L'abort restituisce un errore e ripristina lo stato precedente. Una modifica personale compatibile opera sullo snapshot riletto. Una modifica basata su una revisione ormai superata viene respinta. Il ledger rende idempotente la riconsegna dello stesso ID nella copia conservata. La prova copre il browser nei casi testati. Perdita del profilo, evizione e guasto fisico richiedono procedure distinte. [IndexedDB e fallimenti transazionali](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction) · [Quote ed evizione dello storage](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

Le quote interrompono l'undo precedente. Un undo personale successivo conserva checkpoint, operazioni e outbox. Lo snapshot di prova ammette il ripristino esplicito dello stato personale al checkpoint corrente e a ricevute esaurite, previo controllo di identità e revisione. Reimportare lo stesso stato è idempotente. Il valore del Carico e i metadati in un file importato non autorizzano né attestano un'applicazione remota.

## Contratto remoto e sicurezza

La proiezione demo aggiunge `persistenceLab/v1/{pg}` alle Rules M011.1. La copia legge la quota con il login Player e coordina l'operazione attraverso un principal Firebase indipendente. Il laboratorio prova l'autorizzazione con identità sintetiche. In un prodotto futuro andrebbe qualificato l'abbinamento fra titolare del login, PG e controllo del principal della copia. Una seconda sessione Auth con UID opaco, per esempio un account anonimo distinto con grant del Master, è un'opzione da valutare. Restano da decidere abbinamento, persistenza delle credenziali tra riaperture, revoca e scadenza. Fornire al server il solo ID locale scelto dal client non distinguerebbe due installazioni sotto lo stesso login. [Firebase Auth anonima](https://firebase.google.com/docs/auth/web/anonymous-auth)

| Percorso relativo al PG | Valori e autorizzazione |
|---|---|
| `grant` | `{playerUid, copyUid, epoch, enabled}`. Master con ruolo esplicito e flag P0. UID/PG devono coincidere in entrambe le direzioni e il PG deve essere attivo. |
| `pending` | Assente o `none` se libero, altrimenti ID della sola prenotazione aperta. Aggiornamento accoppiato alla relativa transizione dell'operazione. |
| `operations/{ritualId}` | `{seat, copyUid, epoch, phase}`. Tentativo nuovo soltanto per un posto effettivamente assegnato al PG/Player in un rituale già risolto. |

L'operazione è la coppia `{pg, ritualId}`. Una scrittura multi-path imposta puntatore e fase `reserved` insieme. La conferma dopo il commit aggiorna a `confirmed` e libera il puntatore. Una risposta persa si risolve rileggendo lo stato. Una scrittura ripetuta viene respinta. Un record confermato è immutabile e il successore autorizzato può leggerne soltanto la fase per il PG assegnato.

La revoca blocca le nuove scritture e le nuove letture riservate. Trasferire il grant richiede revoca della copia precedente, incremento di epoca, associazione valida e puntatore libero. Una prenotazione indeterminata rimane vincolata alla copia iniziale. Il Master può riabilitare esplicitamente quella copia quando è controllabile e coerente. Se è perduta, la policy di laboratorio mantiene bloccato il trasferimento. La revoca non raggiunge retroattivamente un browser offline che possiede già la prenotazione. Il puntatore impedisce di assegnare la quota altrove durante l'incertezza.

Firebase prova l'esistenza della quota risolta, l'identità autorizzata, la continuità dell'epoca e l'ordine delle transizioni. La ricevuta attesta il commit dal lato client. Firebase non osserva la transazione IndexedDB. Il laboratorio dimostra l'idempotenza locale nella copia conservata e l'immutabilità della conferma remota. La perdita del database tra commit e conferma impedisce una garanzia exactly-once distribuita. Scheda, Carico, tiri, foto e cronologia non attraversano il contratto remoto.

Il contratto può usare RTDB e Auth esistenti senza broker, funzioni server o storage remoto nuovo. Una copia aggiunge una connessione tecnica solo quando scambia prenotazioni o ricevute. Su Spark il budget pubblicato per RTDB è 100 connessioni contemporanee, 1 GB memorizzato e 10 GB scaricati al mese. Sono quote condivise con il progetto. Prima dell'uso applicativo si devono stimare il traffico combinato e la conservazione dei record confermati, mantenendo la protezione dai replay. Il laboratorio ha costo infrastrutturale zero. [Quote e prezzi Firebase](https://firebase.google.com/pricing)

## Failure & Recovery Matrix

| Evento | Comportamento verificato o previsto | Confine di recupero |
|---|---|---|
| Due finestre e modifiche personali simultanee | IndexedDB serializza le richieste. Modifiche compatibili si sommano. Una revisione esplicitamente obsoleta fallisce. | Ricaricare la bozza conflittuale e ottenere una nuova conferma. |
| Modifica personale concorrente con un rituale | Il calcolo usa lo snapshot letto nella transazione e conserva la modifica personale. | Portare i comandi complessi allo stesso confine transazionale. |
| Quota duplicata o due richieste concorrenti | Una prenotazione remota per PG e un solo record locale per ID. | Dopo perdita dello storage, verificare l'epoca e fermarsi se lo stato è indeterminato. |
| Arresto del documento prima del commit | Tab chiusa con richieste IndexedDB reali ancora attive. Rimane lo stato precedente con ledger e outbox vuoti. | Riprendere la stessa prenotazione dalla stessa copia. L'arresto del sistema operativo resta fuori dalla prova. |
| Errore durante una transazione | Violazione di unicità reale nello store. La vista riceve un errore e nulla viene scritto. | Nessuna ricevuta. Quota e guasto I/O fisico richiedono collaudo distinto. |
| Commit locale seguito da arresto o risposta persa | La riapertura legge ledger e outbox. La conferma può essere riletta senza applicare di nuovo la quota. | Rimuovere l'outbox dopo conferma corrispondente. Il browser usa una risposta sintetica e le Rules passano una suite separata. |
| Offline e riconnessione | Le modifiche personali procedono offline. Una quota senza prenotazione ottenuta attende il coordinamento. | Rileggere lo stato remoto al ritorno della rete. Mai indovinare dal Carico. |
| Backup anteriore a una quota, o backup legacy su copia attiva | Ripristino automatico respinto per checkpoint o formato. | Tenere il backup separato e riconciliare il suo punto di partenza. |
| Backup successivo e reimport | Identità, revisione e checkpoint verificati, con ricevute esaurite. Un reimport identico è idempotente. | La scelta esplicita sostituisce le modifiche personali successive al backup. |
| Restore con ricevuta pendente, undo dopo rituale | Restore fermo finché manca la conferma remota. Undo rituale escluso dal percorso personale. | Se la copia ha ancora il ledger, riprendere la trasmissione. |
| Due dispositivi, revoca o cambio associazione | Il login Player comune non abilita la seconda copia. Revoca o cambio PG impediscono la conferma. | Riabilitare esplicitamente la sola copia precedente, quando verificabile. |
| Storage perso o copia da sostituire | Nessun nuovo commit dalla copia vuota. Nessun trasferimento con puntatore aperto. | In assenza della copia originale, il PO decide se e come riconciliare o rinviare la quota. Il laboratorio non implementa uno sblocco amministrativo. |

## Migration & Rollback Plan

1. Portare ogni scrittore dell'inventario sul confine transazionale, inclusi import, reset, undo e progressione. Simulare arresti, cambi d'identità, errori e aggiornamenti durante la scrittura. L'editing personale deve funzionare anche con Auth e RTDB irraggiungibili.
2. Prevedere un passaggio sorvegliato con un solo scrittore, documenti e worker aggiornati e nessuna finestra legacy autorizzata a proseguire. Il test mostra che un vecchio scrittore può ancora modificare il suo localStorage dopo l'inizializzazione IndexedDB. Prima del GO operativo serve una tecnica verificata o una procedura proporzionata che renda rilevabile e recuperabile questa divergenza.
3. Leggere il JSON legacy senza sovrascriverlo. Riutilizzare parser e normalizzazioni 0.7.0 per file grezzi, schema 1 e schema 2. Conservare il dato grezzo di recupero. Trasferire stato validato e provenienza in un'unica transazione e verificare round-trip, ambito e digest locale. Una transazione interrotta riparte dalla fonte verificata se ancora identica. Una fonte cambiata produce un conflitto da risolvere.
4. Usare il backup storico per bootstrap controllato di un PG privo di checkpoint o per recupero esplicito. Un backup anteriore può recuperare dati personali senza essere trattato come corrente per le quote rituali. Una scheda migrata usa uno snapshot con identità e checkpoint locale. Un nuovo dispositivo richiede provenienza verificata e riconciliazione dell'autorizzazione separata dal JSON. Il prototipo rifiuta import legacy nel database già attivo e non esegue il migratore della plancia.
5. Prima di un rollback, fermare nuove prenotazioni, verificare gli esiti in corso ed esportare esplicitamente uno snapshot compatibile con la 0.7.0. Conservare ledger e outbox nello storage IndexedDB. Un rollback di soli asset al vecchio scrittore renderebbe visibile una copia legacy obsoleta. Se una ricevuta è pendente o la fonte del backup non è verificabile, occorre un rollback coordinato o la sospensione dell'operazione. Alla successiva migrazione, verificare sia le modifiche del client vecchio sia la storia rituale rimasta in IndexedDB prima di riattivare la copia.

Il laboratorio prova Chromium desktop. Android deve verificare installazione PWA, due contesti, arresto, riapertura e pressione di storage. Su iOS occorre verificare Safari e PWA su schermata Home, interruzione in background, persistenza dopo riavvio, aggiornamento e comportamento sotto quota o evizione. Le prove emulatore e Chromium non sostituiscono la Physical Device Acceptance. Richiedere uno storage persistente può ridurre il rischio, con un percorso esplicito di backup se il browser lo rifiuta. [Storage e criteri di evizione](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

## Integrazione con Carico e decisioni canoniche

Il punto proposto è un comando della scheda in coda accanto a lanci, tempo e riposo. Usa la tradizione scelta e lo stato riletto nella transazione, con i calcoli `limit(k)`, `bonuses().conc` e, quando canonico, `focusValue(k)`. Il prototipo inietta valori sintetici nel contratto e usa `evaluateRitualShare` già introdotto in M011.1. Per un PG con più tradizioni, il Carico è condiviso e il limite cambia con la tradizione. Resta da decidere chi determina la tradizione per ogni quota e quando registrarla. Il bonus +2 riguarda il celebrante in condizioni adeguate e senza interruzione. Il calcolo rituale usa il livello dell'incantesimo del celebrante per la CD, distinto dal livello dello slot per il Carico totale. Le formule ordinarie rimangono quelle della baseline.

Il prototipo rifiuta la quota se esiste un lancio ordinario o un contraccolpo pendente. La futura policy deve chiarire priorità, recupero, effetti di focus accordato e ordinamento se più quote risolte arrivano dopo riposo, cambio di tradizione o modifiche di Stress. Due quote differite vengono applicate una alla volta nel test, con Carico ricalcolato al momento e due valutazioni locali distinte. Il test non sceglie la cronologia canonica dei tiri pendenti né applica contraccolpi. Il tiro fisico rimane del Player.

## Golden Rule e altre milestone

Nel flusso ordinario il protocollo richiede **zero interventi amministrativi** oltre alle interazioni funzionali approvate. Ogni partecipante invia due aggiornamenti atomici di coordinamento, quindi al massimo sei per un rituale di tre PG. Una risposta persa aggiunge una lettura mirata. L'abbinamento è una procedura per nuova copia con conferma del Master e verifica Player. La sostituzione con stato indeterminato richiede almeno identificare la copia precedente, verificare ledger o backup e concordare l'esito prima di riattivare. Nei casi nominali provati non si è resa necessaria riconciliazione. La frequenza sul campo non è misurata e va stimata osservando perdita storage, cambi dispositivo e uso sui dispositivi fisici.

M011.2 rimane sospesa. Il futuro design dovrebbe distinguere quota risolta, applicazione in attesa, conferma e stato indeterminato. M012.4 deve includere schema di export retrocompatibile, versioni del checkpoint, separazione fra dati locali ed evidenze condivisibili e una procedura unica di ripristino. Se la barriera contro i vecchi client, l'abbinamento senza costi o il recupero proporzionato non sono qualificabili, la scelta circoscritta è rinviare l'automazione del Carico. Un'applicazione manuale approvata è un'alternativa, con costo per ogni quota e senza le garanzie transazionali dimostrate dal laboratorio.
