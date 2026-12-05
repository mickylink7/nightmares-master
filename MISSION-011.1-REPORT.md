# MISSION-011.1 · Rapporto di consegna

## Esito e perimetro

Candidate locale di qualificazione per la 0.8.0 RC. Il dominio dei rituali e la proiezione additiva delle Security Rules operano nel laboratorio. L'applicazione persistente del Carico e le scritture delle ricevute sono sospese per decisione architetturale del PO. La M011.2 resta subordinata all'accettazione formale della missione.

| Voce | Evidenza |
|---|---|
| Baseline 0.7.0 | Commit `cf3aa3a7508d288e007f4fca4852b70bb6310ab6` e tree `10689408026e5ed77a04efea964b13a7c8ae1027`. Entrambi verificati prima dell'analisi. |
| Stato iniziale | Il checkout ordinario era su un tree diverso e conteneva modifiche preesistenti. Il worktree M011.1 è partito pulito dall'esatta baseline. |
| Ramo e identità | `codex/mission-011.1`, worktree isolato nella destinazione approvata dal PO il 5 dicembre 2026. Identità Windows verificata `link_desktop\vex-dev` e commit locale con autore `nightmares-vex`. |
| Runbook | Versione 0.7.0 RC allegata e autorizzata dal PO per M011.1. La CI storica registrata è 7/7 job e 493/493 verifiche nella run 47345877323. Per lo stato finale della 0.7.0 vale il mandato M011.1, con EXC-010-01 risolta, SEC-001 chiusa e integrità produttiva 16/16 attestate dal PO. |
| Segregazione | Qualifica locale con identità e fixture sintetiche sul progetto demo e RTDB loopback. Push, operazioni cloud, promozione, deploy e accesso agli archivi privati sono fuori dal perimetro eseguito. |
| Candidate | L'identità completa del commit e del tree è riportata nell'evidenza locale di consegna. Per verificare il checkout usare `git rev-parse HEAD 'HEAD^{tree}'` e `git status --short --branch`. |

La [specifica di architettura e fattibilità](docs/MISSION-011.1-ARCHITECTURE.md) include macchina a stati, schema, contratti Master–Player, esiti della valutazione della persistenza e alternative per il PO.

## Tracciabilità funzionale

| ID | Qualificato | Limite residuo |
|---|---|---|
| RIT-001 | Dominio e Rules per configurazione solitaria o cooperativa, con Master esplicito, incantesimo, slot e massimo tre partecipanti. | Disponibilità del singolo incantesimo attestata dal Master. |
| RIT-002 | Invito come posto assegnato, accesso mirato e adesione vincolata a UID, PG, sessione e revisione. | Scoperta e notifica tramite canale personale da integrare. |
| RIT-003 | Quote intere positive, totale conservato, quota derivata del celebrante e riconferma a ogni revisione sostanziale. | UI della ripartizione riservata alla M011.2. |
| RIT-004 | Annullamento terminale senza quota applicabile e risoluzione immutabile con adesioni e attestazione della preparazione. | Qualificato su record del laboratorio. |
| RIT-005 | La scheda è l'autorità locale. Riprodotti aggiornamento perso e sostituzione del Carico e del marcatore da backup. | Applicazione persistente sospesa. |
| RIT-006 | Calcolo puro su Carico, limite e Concentrazione forniti dalla scheda. CD individuale basata sul livello effettivo dell'incantesimo e +2 al celebrante nelle condizioni previste. | Aggancio alla tradizione e ai lanci pendenti da qualificare con la persistenza. Tiro fisico del Player. |
| RIT-007 | Rilettura di una quota risolta da una nuova connessione, rifiuto di conferme obsolete e seconda risoluzione, ricevute in sola negazione. | Deduplica del commit locale, ricevute e recupero dopo arresto o restore sospesi. |
| RIT-008 | Transizioni vincolate alla sessione attiva corretta. Recupero della quota risolta dopo la chiusura con l'associazione originaria ancora valida. | Il client futuro deve conservare e ritrovare il riferimento al posto. |

La vecchia formula di sovraccarico del celebrante e dell'assistenza usa il livello dello slot. Il nuovo dominio usa il livello effettivo dell'incantesimo e riceve i valori personali calcolati dalla scheda. Le formule della 0.7.0 restano nei file originari.

## Verifiche automatiche e Quality Gate

| Job | Verifiche 0.7.0 | Nuove verifiche | Esito locale |
|---|---:|---:|---|
| Integrità | Controllo strutturale | Perimetro M011.1 | PASS |
| JavaScript | 260 | 12 | PASS |
| Python | 12 | 0 | PASS |
| Firebase | 115 | 12 | PASS |
| Playwright | 106 | 0 | PASS |
| Audit dipendenze | Controllo obbligatorio | 0 | FAIL |
| Quality Gate | 493/493 | 24/24 | FAIL · audit |

Toolchain locale Windows x64 con Node 24.22.3, npm 11.19.1, Python 3.14.10, Java 21.0.13.1, Playwright 1.65.2, Chromium 159.0.8154.6 e RTDB Emulator 4.11.2 con digest verificato dal runner. I job sono stati eseguiti tramite `ci/run.py`. I conteggi nuovi sono in `javascript-rituals.tap` e `firebase-rituals.tap`. L'evidenza di consegna riporta conteggi e digest sanitizzati. Il Gate candidato è locale. Il dato della CI remota riguarda la 0.7.0.

### Advisory npm sulla baseline

L'audit del 5 dicembre 2026 conteggia un pacchetto di gravità alta, 14 voci moderate e zero critiche. Le due segnalazioni alte interessano lo stesso pacchetto transitivo `websocket-driver@0.8.2`, marcato `dev peer` nel lockfile. L'audit della 0.7.0 pulita e quello M011.1 hanno usato lo stesso digest SHA-256 del lockfile, `df617b765276c4ad1c3e9b6ad1af7b41e9b79007fce305c75d24f21135b5b804`.

| Vulnerabilità | Impatto descritto dal maintainer | CVSS | Intervallo interessato | Advisory |
|---|---|---:|---|---|
| CVE-2026-144303 | Arresto di un server Node che usa il driver WebSocket nel percorso server interessato. | 7,5 | < 0.8.3 | [GHSA-mxfr-rg9v-vp3c](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c) |
| CVE-2026-144302 | Esaurimento della memoria del server durante la chiusura della connessione WebSocket. | 7,5 | < 0.8.3 | [GHSA-pgmr-8h6h-x8vv](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv) |

La catena rilevata con `npm explain` parte da `@firebase/rules-unit-testing@6.0.0`, passa per `firebase@13.4.0`, `@firebase/database@1.1.6` e `faye-websocket@0.11.4`, e arriva al driver. Nel collaudo esaminato lo SDK Node lo usa come client verso l'emulatore RTDB Java, vincolato a loopback. I due advisory descrivono percorsi server Node. Negli asset web confezionati dalla 0.7.0 non figura questo pacchetto di laboratorio. L'esposizione accertata è la presenza della versione vulnerabile nella toolchain CI e locale. Il percorso server interessato non risulta attivo nel perimetro ispezionato. L'esame è statico e circoscritto al repository e alla toolchain autorizzata.

La correzione proposta per una modifica separata è portare la risoluzione transitiva del driver ad almeno `0.8.3`, se compatibile con la catena fissata, quindi rigenerare il lockfile e ripetere audit, emulatore e Gate sul nuovo tree. Una modifica del genere cambierebbe la baseline di qualificazione delle dipendenze. I manifest delle dipendenze, il lockfile e il criterio dell'audit restano quelli approvati.

## Delta rispetto alla baseline

| Categoria | Percorsi e modifica |
|---|---|
| Dominio | `alpha-050-rules-rc/js/ritual-domain.mjs`, modulo puro senza collegamento alle plance. |
| Security Rules | `ci/rules/ritual_rules.py`, proiezione aggiuntiva `rituals/v1`. Il confronto strutturale verifica tutti i rami storici e privati della 0.7.0. |
| Test | `ci/rules/ritual-fixtures.mjs`, `ci/rules/test-rituals.mjs` e `ci/rules/test-ritual-rules.mjs`, con soli PG e operazioni sintetici. |
| CI | `ci/run.py`, `ci/suites.json` e `ci/integrity.py`, estensione dei conteggi e controllo esplicito del perimetro M011.1. |
| Documentazione | Questo rapporto e `docs/MISSION-011.1-ARCHITECTURE.md`. |

La revisione locale del delta copre sorgenti, fixture, messaggio di commit, nuovi oggetti Git ed evidenze condivisibili. Gli asset 0.7.0, le policy storiche versionate e la configurazione di deploy non rientrano nel delta.

## Decisioni del PO

1. Approvare una strategia per la persistenza del Player, la copia autorevole per PG e la riconciliazione dopo backup o sostituzione del dispositivo. L'alternativa raccomandata è una migrazione transazionale locale con un checkpoint remoto minimo e sospensione delle quote dall'esito indeterminato.
2. Autorizzare separatamente la remediation di `websocket-driver` e la qualificazione del nuovo lockfile. L'audit obbligatorio blocca il Gate corrente.
3. Decidere l'accettazione della consegna M011.1 e le condizioni per la successiva integrazione delle interfacce.
