# REG-001 · Contratto del Registro PNG

## Documento privato

Il Master legge e scrive `/masterContent/v1/npcs` attraverso la sessione operativa P0. La policy richiede l’UID Master configurato e il flag amministrativo attivo. Gli antenati conservano la propria policy. Il Player non dispone di una proiezione del registro.

| Campo nel documento | Contratto |
| --- | --- |
| `revision` | Intero positivo sicuro. Prima scrittura a 1, poi incremento esattamente di 1. |
| `mutation.id` | Identificatore di ricevuta in 32 cifre esadecimali minuscole. Varia a ogni scrittura. |
| `mutation.kind` | `save`, `delete` o `restore`. |
| `data.entries` | Mappa di posizioni `n000`–`n399`. `data` è omesso quando l’ultima voce è stata rimossa o quando il backup applicato è vuoto. |
| `data.entries.<posizione>.id` | Posizione seguita da un trattino e 32 cifre esadecimali minuscole. L’ID è stabile alla modifica. La nuova creazione nella stessa posizione genera un ID diverso. Un ripristino conserva gli ID del file. |

L’assenza del ramo viene letta come revisione 0 e zero record. Apertura, ricerca, preview del backup e trasferimento dal generatore sono operazioni in sola lettura. Una prima creazione confermata inizializza il documento. Un ripristino confermato può inizializzare il registro con il contenuto del file, anche vuoto. L’involucro della revisione non è eliminabile dai client, anche quando il contenuto diventa vuoto.

| Campo del PNG | Limite | Forma |
| --- | ---: | --- |
| `name` | 120 | Nome obbligatorio. Cognome nello stesso campo. |
| `race` | 80 | Una delle sette proposte o testo personalizzato. |
| `sex` | 9 | `Maschile` o `Femminile`. |
| `age` | 64 | Testo libero, anche narrativo. |
| `location` | 120 | Testo libero. |
| `occupation` | 120 | Testo libero. |
| `notes` | 700 | Testo multilinea. |

Il client pota gli spazi esterni, converte le nuove righe delle note in LF e omette i facoltativi vuoti. Il modello ufficiale ammette omonimie. Le 400 posizioni delimitano la cardinalità anche nelle Rules. Il limite di 3 MiB vale per documento e backup serializzati. I limiti dei campi e delle posizioni mantengono il payload sotto questa soglia anche considerando gli escape JSON. Le dimensioni ridotte contengono traffico e latenza per letture e scritture atomiche con Firebase Spark.

## Concorrenza, accesso e ciclo di vita

L’editor cattura la revisione all’apertura. L’adattatore legge di nuovo il documento autorizzato prima della scrittura. L’aggiornamento atomico invia soltanto il ramo PNG con revisione incrementata e ricevuta nuova. Le Rules rifiutano un’altra scrittura sulla stessa revisione e le mutazioni parziali che non rispettano lo stato risultante, compresi salti di revisione, cancellazione del documento, campi estranei e ID incompatibili. Le Rules applicano le validazioni al risultato dell’aggiornamento atomico. [Firebase Realtime Database Security Rules](https://firebase.google.com/docs/rules/rules-behavior)

La UI presenta i conflitti e chiede di rileggere il registro. Nelle modifiche mostra la versione corrente insieme alla bozza prima di una nuova conferma. Un ripristino in conflitto richiede una nuova selezione e conferma del file. Una risposta interrotta è considerata riuscita soltanto se una lettura autorizzata ritrova la ricevuta e la revisione attese. Negli altri casi si verifica il registro prima di ripetere l’azione. Gli aggiornamenti non vengono ritentati automaticamente.

La sessione privata controlla il flag prima delle letture. La UI rimuove record, query, bozze, riepiloghi e conferme a logout, revoca o disconnessione. Le richieste appartengono alla sessione e le risposte tardive non aggiornano la vista dopo la perdita di accesso. Il service worker conserva i moduli statici e la plancia continua a eseguire il Generatore di nomi e il Calcolatore Trauma dalla cache.

## Backup JSON dedicato

L’esportazione include esattamente `kind: "nightmares-master-npcs"`, `version: 1`, `realm` pari all’origine della plancia, `exportedAt` ISO 8601 UTC, `entries` e `sha256`. L’origine separa gli ambienti. La funzione `canonical` già usata dal Companion ordina le chiavi ricorsivamente. L’impronta è SHA-256 esadecimale dei byte UTF-8 del JSON canonico senza il campo `sha256`. L’impronta verifica l’integrità. Il file è in chiaro e la UI ne segnala la natura riservata.

Il ripristino verifica dimensione, formato, versione, origine, data, impronta, campi, posizioni e ID. Dopo la validazione la UI mostra data, conteggio e un estratto delle voci. Il Master conferma la sostituzione. L’adattatore ricontrolla accesso e revisione, poi salva l’intero documento PNG in una mutazione atomica. Il file conserva i record e i loro ID. La revisione e la ricevuta attive ripartono dallo stato corrente del backend.

## Proiezione e compatibilità

`ci/rules/p0_rules.py --npc-register` usa il compositore P0 della suite e aggiunge esattamente il ramo `rules/masterContent/v1/npcs`. I test separano il confronto strutturale, le negazioni dirette e il controllo dei percorsi già in uso dalla 0.6.0. Gli output di CI usano le identità sintetiche del laboratorio.

In caso di rollback applicativo si può ripristinare l’artefatto Master 0.6.0 con la policy incrementale in sede di approvazione: quel client usa i rami P0 già presenti e non accede al nuovo registro. I PNG già scritti restano nel ramo privato per la successiva riapertura. Ogni eventuale modifica ai dati o alla policy operativa resta un’operazione distinta nel Runbook.