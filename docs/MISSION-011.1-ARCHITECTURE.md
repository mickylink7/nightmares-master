# M011.1 · Architettura e fattibilità dei rituali cooperativi

## Valutazione della persistenza Player

La scheda in `player-050-rules-rc/index.html` è la fonte del Carico individuale. Lo stato `S` contiene il Carico condiviso fra le tradizioni del PG, il profilo e i modificatori da cui derivano limite e Concentrazione. In campagna la chiave della scheda isola ambiente, UID e PG nello storage dell'origine del browser. Firebase gestisce associazione, messaggi, sessione e progressione. Il valore della scheda dipende dal dispositivo e dal profilo browser che l'hanno scritta.

| Verifica | Comportamento della 0.7.0 e conseguenza |
|---|---|
| Fonte autorevole | `S.load` locale. Il profilo di campagna non contiene il Carico, il limite effettivo o il valore di Concentrazione. |
| Persistenza | `save()` serializza l'intera scheda in un'unica chiave `localStorage`. `restoreLocal()` rilegge quella chiave. |
| Concorrenza | Il confronto fra `lastStored` e `getItem()` è separato da `setItem()`. L'evento `storage` avvisa un'altra finestra a posteriori. Due scrittori possono accettare lo stesso valore iniziale e l'ultimo può perdere una modifica personale. |
| Atomicità Carico e ID | Una singola scrittura può contenere Carico e ID, ma il ciclo di lettura, modifica e scrittura non è transazionale fra finestre. `commit()` muta lo stato in memoria e renderizza anche se il salvataggio fallisce. |
| Disconnessione | Prima del salvataggio si può trattenere una quota già risolta. Durante il salvataggio serve distinguere errore, mutazione in memoria e commit durevole. Dopo il commit la conferma remota può restare pendente. La connettività della UI è un segnale, mentre il commit del trasporto va confermato dal server. |
| Arresto fra commit e ricevuta | Un registro durevole potrebbe alimentare una coda di ricevute dopo il riavvio. La 0.7.0 non ha un registro applicativo né una coda transazionale. Per il Master, assenza di ricevuta e mancato commit locale sono osservazioni diverse. |
| Riapertura | La scheda non conserva un identificativo stabile per operazione rituale. Lo storico locale è limitato e l'undo ripristina intere copie di `S`. |
| Più dispositivi | Lo stesso UID/PG può avere due copie valide e isolate. Un'autorizzazione per UID/PG da sola non identifica una copia autorevole. |
| Backup precedente | `confirmImport()` sovrascrive lo snapshot dopo controlli su identità, nome e livello. Un backup anteriore può cancellare Carico aggiunto e marcatore nello stesso passaggio. Una ricevuta remota già inviata non rende attuale lo snapshot ripristinato. |
| Operazioni personali | Lancio, riposo e contraccolpo aggiornano `S.load`. Il riposo può ridurlo o azzerarlo. Il valore numerico presente non prova quali quote siano state applicate. Una scrittura concorrente può perdere anche Stress o altre modifiche della scheda. |

Il test `ci/rules/test-rituals.mjs` esegue le funzioni `save()` e `confirmImport()` estratte dalla baseline, con storage e dati sintetici. Nel primo scenario, il secondo contesto scrive tra la lettura e la scrittura del primo. Entrambi riportano successo e lo Stress torna al valore precedente. Nel secondo, l'import sostituisce il Carico e cancella un marcatore aggiunto alla scheda. Il terzo scenario usa due storage isolati e mostra che ciascuno può salvare autonomamente per lo stesso PG. Le prove sono eseguibili con `node --test ci/rules/test-rituals.mjs`.

### Regole canoniche e riuso

- Il lancio personale già usa `Math.max(1, slot)`, `limit(k)`, `bonuses().conc` e `focusValue(k)`. Il dominio rituale applica il medesimo minimo e riceve limite e bonus effettivi dalla scheda attraverso un contratto puro. La futura integrazione deve usare le funzioni della scheda per la tradizione pertinente e rispettare i modificatori applicabili.
- `castData()`, `livePending()` e la modalità assistenza in `specialForm` usano il livello dello slot per la CD del sovraccarico. Le altre operazioni della schermata Magia speciale accettano una CD del Master. Il riferimento M011.1 richiede il livello dell'incantesimo del celebrante per ogni partecipante. Nel dominio rituale i due livelli sono distinti e la CD individuale usa quello dell'incantesimo.
- La UI personale separa il tiro ordinario dal sovraccarico e gestisce anche la Comunione. Qui il dominio restituisce soltanto i dati del sovraccarico rituale. Il bonus di circostanza vale +2 per il celebrante quando la preparazione è adeguata e senza interruzioni. Il tiro fisico e l'eventuale contraccolpo individuale restano del Player. Un contraccolpo individuale lascia risolto il rituale.
- La scheda memorizza classi, tradizioni, livello d'incantatore e slot. La disponibilità del singolo incantesimo, i dieci minuti effettivi e la presenza qualificata durante la preparazione sono attestazioni del Master. L'attendibilità dell'attestazione resta distinta dalla sua validazione strutturale.

## Macchina a stati

La versione `revision` identifica un insieme di condizioni accettabili. L'invito è il posto assegnato al PG. Il PG aderisce una volta per quella revisione. Il celebrante può essere l'unico partecipante e conferma alle stesse condizioni di associazione e presenza degli assistenti.

| Da | Operazione e attore | Condizioni | A |
|---|---|---|---|
| Assente | Configura · Master esplicitamente autorizzato | Sessione attiva, PG presenti in sessione, associazione UID/PG bidirezionale, quote positive, massimo tre | `open`, revisione 1 |
| `open` | Conferma · Player assegnato al posto | Stessa sessione attiva, PG presente, UID associato, revisione corrente, prima conferma | `open`, conferma della revisione |
| `open` | Modifica · Master | Stessa sessione attiva e quote valide. Cambiare le condizioni crea una revisione e azzera tutte le adesioni | `open`, revisione successiva |
| `open` | Annulla · Master | Stessa sessione attiva. Le condizioni concordate restano consultabili durante la sessione | `cancelled`, terminale |
| `open` | Risolvi · Master | Stessa sessione attiva, adesioni correnti per tutti, associazioni e presenza valide, attestazione della preparazione | `resolved`, terminale e immutabile |
| `resolved` | Recupera quota · Player assegnato | Stessa associazione UID/PG ancora attiva, anche a sessione chiusa | `resolved`, sola lettura |

Le condizioni della sessione si riferiscono a `campaign/v1/master/current`, con `state === 'active'` e stesso ID, sia prima sia dopo la scrittura Master. La chiusura rende inerte un rituale aperto rimasto nella vecchia sessione. L'annullamento non crea una quota applicabile. La risoluzione cristallizza i termini e rende disponibile la quota. Il Master riconosce le quote risolte come in attesa di applicazione nella candidate di laboratorio. Un nuovo collegamento Player può rileggere il proprio posto risolto. La revoca dell'associazione blocca l'accesso e una nuova associazione del PG non eredita quote risolte per l'UID precedente.

## Schema e contratti Master–Player

`rituals/v1/{ritualId}` usa un ID opaco casuale a 128 bit in esadecimale minuscolo. Il chiamante futuro lo genera con un CSPRNG. Il record non è riscrivibile dopo una transizione terminale. Lo stesso ID vale per i retry, che rileggono lo stato persistito.

| Campo | Contenuto e scrittura | Lettura |
|---|---|---|
| `sessionId`, `phase`, `revision` | Sessione immutabile, fase, intero positivo. Master | Master e partecipanti autorizzati |
| `spell`, `level`, `slot`, `total` | Nome dell'incantesimo, livello effettivo 0–9, livello dello slot 0–9, totale `max(1, slot)`. Master | Master. Ai partecipanti nome e livelli |
| `participants/{seat}` | `celebrant`, `assistant1`, `assistant2`. Ogni posto ha `pg`, `uid`, `share` intera positiva e `acceptedRevision` facoltativa. Master configura il posto e la revisione. Il Player scrive esclusivamente la propria conferma | Master e titolare del posto |
| `preparation` | `preparedMinutes ≥ 10`, `allPresentAndQualified=true`, `spellAccessible=true`, `conditionsAdequate` e `uninterrupted` booleani. Master al momento della risoluzione | Master. Al celebrante i due flag che determinano il bonus |

Il dominio JavaScript riceve lo snapshot corrente di sessione e associazioni. `configureRitual` calcola la quota del celebrante sottraendo dal totale le quote degli assistenti. `acceptRitual` usa il posto e la revisione visualizzata. `resolveRitual` e `cancelRitual` ricevono la revisione attesa. Il trasporto futuro deve confermare la scrittura sul server o rileggere la transizione già confermata quando la risposta si perde.

Il contratto di laboratorio individua una quota mediante `{ritualId, seat, revision}`. I campi leggibili separatamente possono arrivare in tempi diversi. Prima di mostrare una proposta da confermare, il client verifica la stessa revisione prima e dopo la lettura dei termini e del posto. Il server accetta una conferma solo per la revisione scritta dal Player. La scoperta degli inviti nella UI è da integrare con il canale personale esistente. Una notifica nominativa può trasportare il riferimento opaco al posto senza includere quote, dati di scheda o dettagli di altri PG. Il permesso deriva dalle Rules applicate al riferimento e dall'associazione corrente. L'integrazione dovrà conservare il riferimento alle quote risolte attraverso la chiusura della sessione e il riavvio, anche se la UI delle sessioni non li mostra più.

`evaluateRitualShare` riceve `{load, personalLimit, concentrationBonus}` calcolati sulla scheda al momento dell'applicazione futura. Restituisce Carico precedente e successivo, limite, eccesso personale, CD in caso di eccesso e bonus rituale. La CD è `15 + livello effettivo dell'incantesimo + eccesso personale`. Il bonus di circostanza non modifica il limite.

### Contratto applicativo proposto, sospeso

L'identificativo stabile di applicazione è derivato dalla coppia `{ritualId, pg}`. Una futura scrittura deve collegarlo a UID, PG, revisione e copia di scheda autorizzata. La ricevuta remota proposta porta identificativo e conferma di commit locale. Il Master non ha bisogno di Carico precedente e successivo, limite, CD, bonus o risultato del tiro. La scheda conserva i dettagli locali necessari per completare il tiro fisico.

| Stato osservabile proposto | Evidenza necessaria |
|---|---|
| Quota in attesa | Rituale risolto e ricevuta valida ancora assente. |
| Applicazione locale con ricevuta pendente | Commit atomico di Carico, esito di sovraccarico, ID e voce in coda di invio. La scheda rilegge la coda dopo arresto o disconnessione. |
| Ricevuta confermata | Scrittura monotona per operazione, da identità, PG e copia autorizzati. Un retry dell'invio rilegge la ricevuta esistente. Le Rules possono verificare il contratto di scrittura. Il successo locale è attestato dal client. |
| Recupero indeterminato | Backup, sostituzione del dispositivo o mancanza di checkpoint che impedisca di riconoscere una copia autorevole. L'applicazione automatica rimane sospesa per la quota coinvolta. |

### Alternative e raccomandazione

| Alternativa | Costo e impatto sulla scheda | Garanzie, limiti ed esperienza |
|---|---|---|
| Serializzare gli scrittori correnti con Web Locks e mantenere il documento unico | Costo medio-alto. Cambiano tutti gli ingressi di scrittura, incluse importazione, reset e undo. Occorre isolare vecchi client e verificare la disponibilità del lock sui browser supportati. | Lock esclusivo per origine e salvataggio unico possono proteggere scheda e marcatore nella stessa copia. Per altri dispositivi e backup serve comunque una copia autorizzata e un checkpoint remoto. |
| Rendere transazionale la persistenza locale e qualificare una copia autorevole per PG | Costo alto. Migrazione verso transazioni locali, ad esempio in IndexedDB, prove della migrazione e aggiornamento di tutti gli scrittori della scheda. | Scheda, registro e coda nello stesso commit. Una prenotazione remota idempotente lega ogni quota a una copia autorizzata. Il registro remoto minimo conserva lo stato di riconciliazione. L'accesso a una nuova copia richiede un passaggio verificato quando l'esito precedente è indeterminato. |
| Applicazione manuale approvata dal PO | Costo contenuto sul codice e ricorrente nella conduzione. La persistenza personale rimane quella corrente. | Conferma esplicita e gestione manuale dei casi dubbi. Aggiunge passaggi al Player e al Master. L'applicazione esattamente una volta resta indimostrabile. |

Aggiungere un ID al JSON senza serializzare tutti gli scrittori ha costo basso ma lascia riproducibili perdita di modifiche concorrenti, rollback da backup o undo e applicazione su copie indipendenti.

La raccomandazione è qualificare la seconda opzione con una migrazione separata. Il prototipo successivo deve testare tutti gli scrittori personali e il comportamento di import, reset e undo. Deve dimostrare il recupero dopo il commit con ricevuta assente, assenza di nuova applicazione dopo restore e comportamento fail-closed in caso di copia perduta. La regola di presa in carico deve evitare il trasferimento automatico durante uno stato indeterminato. Resta da approvare il trattamento dei casi irrecuperabili e la durata dei record tecnici di ripresa. Per le schede con più tradizioni e con lanci o contraccolpi personali in sospeso, va approvato il punto d'integrazione che riutilizza le selezioni esistenti senza sovrascrivere le operazioni personali.

## Delta delle Security Rules

`ci/rules/ritual_rules.py` compone la policy di qualifica sopra la proiezione 0.7.0 già estesa con Registro PNG. Il delta strutturale aggiunge il solo ramo `rules.rituals.v1`. Il test di parità rimuove quel ramo e confronta l'intera struttura con la 0.7.0, inclusi i rami storici e privati. Il ruolo Master riusa l'identità esplicita di campagna e il flag `masterAccess/v1`. Le convalide impediscono campi estranei e le autorizzazioni Player sono ristrette a singoli figli. Le ricevute restano in deny-by-default per ogni ruolo.

La proiezione è generata dal runner dopo quella PNG e provata esclusivamente su RTDB loopback nel progetto demo. Il dominio non è caricato dalle plance. L'identificazione del posto, la conservazione del riferimento di recapito, la migrazione della scheda e la pubblicazione della policy richiedono le rispettive qualificazioni.
