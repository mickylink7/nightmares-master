# Continuous Integration di Nightmares Companion

Il workflow `Nightmares CI` esegue sei job indipendenti su runner GitHub-hosted standard `ubuntu-22.04`. Il job `Quality Gate` verifica le sei conclusioni e i conteggi prodotti dagli script. La matrice 0.6.0 RC richiede 414 verifiche superate.

| Job | Regressioni consolidate | Travel | Totale |
|---|---:|---:|---:|
| JavaScript | 199 | 11 test del motore | 210 |
| Python | 12 | | 12 |
| Firebase Emulator | 100 | | 100 |
| Playwright | 89 | 3 scenari UI | 92 |
| Totale | 400 | 14 | 414 |

Gli scenari desktop, mobile e offline coprono FAC-01–FAC-16. Il runner verifica tutti i criteri e conta le tre esecuzioni. Il Gate richiede conteggi e risultati validi da entrambe le suite Travel. I controlli di integrità e audit sono separati dal conteggio funzionale.

## Riproduzione locale

Installare Node 24.22.3, Python 3.14.10 e Java 21. Dalla radice del checkout, installare le dipendenze Python e un Chromium sandboxabile.

```sh
python -m pip install -r ci/requirements.txt
python -m playwright install --with-deps chromium
```

Su Windows la fase dei pacchetti di sistema si può omettere. Il runner accetta un binario Chromium locale verificato con `--chrome`; la sandbox rimane attiva.

```sh
python -B ci/run.py integrity --out ../ci-evidence/integrity
python -B ci/run.py javascript --out ../ci-evidence/javascript
python -B ci/run.py python --out ../ci-evidence/python
python -B ci/run.py firebase --out ../ci-evidence/firebase
python -B ci/run.py playwright --out ../ci-evidence/playwright
python -B ci/run.py audit --out ../ci-evidence/audit
```

Il collaudo RTDB prepara un'installazione temporanea con `npm ci --ignore-scripts --no-audit --no-fund` e verifica che il lockfile resti identico. Firebase CLI 15.37.0 e Rules Unit Testing 6.0.0 mantengono i pin diretti. Un override mirato di `@grpc/grpc-js` usa la patch già presente nel lockfile di riferimento. L'emulatore RTDB 4.11.2 è verificato mediante SHA-256 prima dell'avvio.

## Isolamento e criteri di accettazione

- Il laboratorio usa soltanto `demo-nightmares-b06d2` e Realtime Database su `127.0.0.1:9000`. Il processo Node di collaudo applica un controllo TCP loopback e usa una configurazione Firebase temporanea. La suite browser apre copie delle plance con configurazioni inerti, identità sintetiche e instradamento limitato al server di anteprima.
- Le fixture sostituiscono coerentemente i due identificativi operativi con alias sintetici distinti. La trasformazione è biunivoca su quei letterali, inclusi i controlli sull'account riservato. I digest della fixture e il digest atteso dal test sono aggiornati secondo i nuovi byte. Il ripristino inverso restituisce i due file di origine byte per byte. Il manifest di fixture registra le impronte dedicate.
- Il Quality Gate fallisce se un job richiesto termina con risultato diverso da `success` o non produce i conteggi attesi. L'audit blocca advisory npm con gravità alta o critica e advisory Python attivi. Il job archivia separatamente le segnalazioni moderate e i pacchetti deprecati.
- `ci/suites.json` registra i percorsi delle suite esistenti e le dipendenze di compatibilità 06B, 06C e 06D1. Le build successive possono aggiornare il manifest e aggiungere controlli al runner condiviso. Le verifiche di integrità proteggono i file già consolidati della baseline.

Il workflow parte su push verso i rami di sviluppo, release o qualificazione e su pull request verso i rami previsti. I report sono conservati per sette giorni. La pubblicazione in produzione segue una procedura distinta con approvazione esplicita del Product Owner.
