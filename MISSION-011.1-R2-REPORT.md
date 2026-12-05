# MISSION-011.1-R2 · Fattibilità della persistenza Player

## Esito proposto

**CONDITIONAL GO per progettare l'integrazione successiva.** Il laboratorio dimostra un commit atomico IndexedDB e una prenotazione RTDB vincolata a una copia autorizzata. La migrazione definitiva richiede di qualificare la convivenza con i vecchi client, l'abbinamento dell'identità tecnica, il recupero dei dati e il rollback. La perdita della copia con una quota indeterminata ferma il trasferimento e richiede una decisione del PO.

Il mandato del 5 dicembre 2026 accetta R1 e autorizza R2 nel solo laboratorio locale. Prima dell'intervento Git ha verificato il ramo `codex/mission-011.1`, il commit `99e55208eece164412c23b5d1823254713e88e51`, il tree `6fd5ea1ced35703f430d3fc1769832fa707112f7` e un worktree pulito. Identità Windows `link_desktop\vex-dev`. Rimangono vincolanti AGENTS.md e il Release Runbook autorizzato per M011.1. La persistenza delle plance e le ricevute applicative restano sospese. La M011.2 richiede l'accettazione formale e un mandato distinto.

[Inventario della persistenza](docs/MISSION-011.1-R2-PERSISTENCE-INVENTORY.md) · [ADR, schemi, Failure & Recovery Matrix e Migration & Rollback Plan](docs/MISSION-011.1-R2-ADR.md)

## Tracciabilità

| ID | Evidenza | Limiti e decisioni |
|---|---|---|
| R2-001 | Inventario degli scrittori ordinari e diretti, auth, PWA, progressione, undo e formati dati. | La migrazione deve coprire tutte le scritture, compresi i percorsi che aggirano `commit()`. |
| R2-002 | Transazione nativa per scheda, Carico, ledger, esito di sovraccarico e outbox. Errore reale di unicità con rollback di tutti i record. | I dati e la UI sono sintetici. Nessun test di guasto fisico o saturazione reale dello storage. |
| R2-003 | Due finestre, concorrenza personale e rituale, retry e duplicati, tab chiusa prima/dopo commit, riapertura, disconnessione e conferma persa. | La perdita della risposta è modellata nel browser. La persistenza locale e le transizioni RTDB sono collaudate in suite separate. |
| R2-004 | Lo stesso UID Player da solo non autorizza due copie. Le Rules richiedono un principal tecnico esplicitamente abbinato e un'epoca. | Abbinamento reale e durata del principal da qualificare. La perdita della copia con prenotazione aperta richiede riconciliazione. |
| R2-005 | Test di backup anteriore e successivo, reimport, undo, perdita storage e restore con ricevuta pendente. | La compatibilità 0.7.0 ha un piano di migrazione. Il prototipo rifiuta import legacy in una copia già attiva. |
| R2-006 | RTDB loopback con policy additiva, prenotazione atomica, accessi ostili respinti, revoca, trasferimento vincolato e recupero dopo la sessione. | Il server verifica il protocollo e il principal. Il commit locale è attestato dal client. |
| R2-007 | Piano di migrazione, conservazione del JSON, confine fra vecchi client e IDB, rollback coordinato, piattaforme e impatto su M012.4. | La Physical Device Acceptance su Android e iOS resta da eseguire. Il rollback di soli asset non qualifica i dati. |
| R2-008 | Riutilizzo del dominio rituale M011.1, due quote differite, rifiuto con incantesimo ordinario o contraccolpo pendente. | Tradizione, focus, priorità temporali e gestione dei tiri pendenti richiedono decisione canonica. |

## Riproduzione e Gate

- Eseguire i sei job originali con `ci/run.py` e aggregarli mediante `ci/run.py gate`. La matrice funzionale della R1 contiene 517 verifiche, incluse le riproduzioni storiche di perdita di dati in Web Storage. Il criterio di audit è quello della R1.
- Riprodurre il laboratorio nel worktree con i binari della toolchain qualificata. Usare una directory di evidenze esterna al checkout e un eseguibile Chromium sandboxabile.

```powershell
python -B ci/ritual-persistence/run_lab.py browser --out <evidenze-browser> --chrome <chromium>
python -B ci/ritual-persistence/run_lab.py firebase --out <evidenze-firebase>
```

Il runner R2 registra i casi effettivamente eseguiti. La prova browser usa IndexedDB nativo su un sito servito su loopback. La prova RTDB usa il progetto demo `demo-nightmares-ritual-r2`, le identità sintetiche e una proiezione che conserva strutturalmente le Rules precedenti. Il caso legacy nella suite browser riproduce un limite del cutover. Gli altri casi browser e RTDB dimostrano il comportamento atteso del prototipo. I conteggi, gli esiti e gli eventuali retry figurano in `MISSION-011.1-R2-EVIDENCE.json`. Il dossier include Gate R1 ripetuto, esiti R2 separati, delta Rules, confronto Git e checksum.

## Delta e decisioni residue

Il commit aggiunge prototipo, runner e test in `ci/ritual-persistence`, questo rapporto, inventario e ADR. `ci/integrity.py` fissa il checkpoint R1 e controlla i soli percorsi R2 autorizzati senza cambiare conteggi, workflow o audit. Le plance, i service worker, le formule e le dipendenze restano nello stato R1. Commit, tree, perimetro dei nuovi oggetti Git e stato del worktree sono attestati nel dossier della candidate.

Prima di qualunque migrazione, il PO deve scegliere la procedura di abbinamento e revoca della copia, il confine per i client legacy e il trattamento dei casi indeterminati. Deve anche approvare le decisioni canoniche ancora aperte. Se queste condizioni non si possono qualificare con il costo e l'impegno operativo previsti, l'alternativa raccomandata è rinviare l'automazione del Carico. Il prototipo non modifica la sequenza di autorizzazione delle milestone residue.
