# MISSION-011.2 · Integrazione assistita dei rituali cooperativi

## Mandato e baseline

Il PO ha accettato M011.1-R2, autorizzato la chiusura M011.1 e scelto lo Scenario B per il perimetro Stable. La baseline locale verificata è `ec6e1881904d0554315e9595aa491517a39f6227`, tree `eef188971baf462b4c8f6992e406525568220aa6`, sul ramo `codex/mission-011.1` con worktree pulito e identità Windows `link_desktop\vex-dev`. Tutto il collaudo usa il Runbook autorizzato, fixture sintetiche e ambienti locali. La Physical Device Acceptance e M011.3 richiedono l'accettazione formale della missione.

Il PO ha autorizzato il percorso manuale «Registra quota rituale» con calcolo assistito per un'unica tradizione. Più tradizioni, focus dell'assistente, lanci o contraccolpi pendenti e applicazione differita oltre un riposo sono casi da concordare al tavolo. La dichiarazione resta disponibile come attestazione esplicita dopo l'applicazione manuale concordata.

## Tracciabilità funzionale

| ID | Integrazione | Evidenza |
|---|---|---|
| RIT-001 | Strumento Rituali nella navigazione operativa Master. Selezione tra PG associati e presenti nella sessione attiva. Incantesimo, livello effettivo, slot, rito solitario o fino a due assistenti. | Browser desktop con configurazione cooperativa e solitaria, costituzione della quota e attestazioni di preparazione. |
| RIT-002 | Ogni Player riceve una comunicazione individuale nella sezione Campagna. Il Master vede le adesioni. | Browser con PG invitati e PG estraneo. Rules con letture limitate a UID e PG assegnati. |
| RIT-003 | Calcolo `max(1, slot)` e quota positiva derivata per il celebrante. Una revisione sostanziale sostituisce le proposte e richiede nuove adesioni. | Modifica di quota con riconferma in UI, ritiro del recapito del PG rimosso e rifiuto della revisione obsoleta nelle Rules. |
| RIT-004 | Risoluzione dopo adesioni e attestazione di durata, presenza qualificata e disponibilità. Annullamento terminale. | Browser e RTDB con revoca del recapito annullato e immutabilità delle condizioni risolte. |
| RIT-005 | La comunicazione presenta ruolo, incantesimo, livelli, quota e bonus. Il Player conferma la registrazione nel modulo manuale della scheda e immette l'esito del d20 fisico quando richiesto. | Browser con controllo dello stato in memoria, dei byte persistiti e delle chiamate a Web Storage. Ricezione, apertura, calcolo, riapertura e dichiarazione non scrivono la scheda. |
| RIT-006 | Calcolo in lettura su Carico e limite effettivi. CD rituale con livello dell'incantesimo e +2 al celebrante nelle condizioni attestate. Livello dello slot conservato separatamente nel modulo manuale. | Scenario di livello effettivo 2 e slot 6. Carico da 3 a 6, limite 3, eccesso 3 e CD 20. Il tiro e il contraccolpo usano il percorso personale esistente. |
| RIT-007 | «In attesa di applicazione» e «Applicazione dichiarata» sono distinti. La dichiarazione è unica per quota e revisione. | Conferma intenzionale deduplicata e recupero dopo riapertura. Le quote già dichiarate non riappaiono tra quelle da gestire. |
| RIT-008 | Proposte, modifiche, adesioni, risoluzioni e annullamenti sono vincolati alla sessione attiva. | Browser e RTDB con recupero e dichiarazione di una quota risolta a sessione chiusa, senza ammissione di nuove operazioni. |

Il livello effettivo e lo slot sono entrambi validati come interi tra 0 e 9. Il Master verifica la coppia e la disponibilità dell'incantesimo. Lo slot determina il Carico e il livello effettivo determina la CD, così una variazione dello slot dovuta alla metamagia non altera implicitamente la CD. [SRD 3.5, talenti di metamagia](https://www.d20srd.org/srd/feats.htm#metamagicFeats)

## Security Rules e trasporto

La proiezione assistita estende il ramo canonico `rituals/v1/{id}` e aggiunge `rituals/inboxV1/{pg}/{uid}/{id}`. Il Master pubblica stato e recapiti insieme. Il recapito contiene solo condizioni comuni, posto, quota e stato del destinatario. Le Rules validano il recapito contro il record canonico e tutte le autorizzazioni contro associazione UID/PG e P0. Adesioni e dichiarazioni scrivono due campi nello stesso aggiornamento, vincolati a revisione e fase. L'atto `declaredRevision` attesta una dichiarazione del Player e non certifica un commit di scheda.

La Player UI riusa l'identità di campagna, il modello di comunicazione individuale e il trasporto Firebase esistente. Le scritture passano per una richiesta dell'account corrente e vengono verificate lato server. La riconnessione rilegge i recapiti. Una proposta aperta di una vecchia sessione è esclusa dalla lista operativa. Una quota risolta resta disponibile al proprio destinatario anche dopo la sessione. Le dichiarazioni concluse non costituiscono un registro storico nell'interfaccia. Le verifiche confrontano strutturalmente tutti i rami esterni a `rituals`. La proiezione R2 e le scritture tecniche di ricevuta restano fuori dall'applicazione.

## Golden Rule e qualifica

Il Master configura e risolve una sola volta per rituale. Il sistema ripartisce e consegna le quote e aggrega le adesioni e le dichiarazioni. Il Player aderisce, applica intenzionalmente la quota e dichiara l'applicazione. Il Master interviene sui casi rinviati al tavolo e sulle eventuali incongruenze. Le attestazioni di preparazione non impongono timer o attività di manutenzione.

Il Gate aggiunge le suite Firebase e browser M011.2 alla matrice di 517 verifiche della baseline. Le 17 prove R2 si eseguono separatamente con il runner di laboratorio. Il criterio di audit è invariato. Dopo l'interruzione, il modulo Rituali Master viene caricato quando si apre lo strumento. La cache Master resta confinata agli asset della propria plancia. La prova NPC di upgrade riconosce il nuovo identificativo di cache e mantiene le sue verifiche. La suite Utility PWA conserva i criteri storici. Il dossier registra tentativi, timeout, provenienza delle evidenze riutilizzate e differenze fra la candidate iniziale e quella definitiva.

Il dossier include immagini desktop, mobile e tablet, log della sequenza completa, delta Rules e Git, commit, tree e checksum. La qualifica browser usa viewport emulati. La qualifica Firebase usa RTDB e identità sintetiche su loopback. La comparazione fra i casi normali e quelli rinviati al tavolo mantiene Scenario B come unico flusso implementato.
