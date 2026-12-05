# MISSION-011.1-R1 · Remediation delle dipendenze

## Baseline e perimetro

Il 5 dicembre 2026 il PO ha autorizzato la remediation locale di CVE-2026-144303 e CVE-2026-144302 sul ramo `codex/mission-011.1`. Prima dell'intervento, il worktree era pulito, il processo Windows operava come `link_desktop\vex-dev` e Git ha confermato il commit `5793e9ef6d90e252de9267b7d08f1935c9cee7d8` con tree `49ecfe914c6a727703344085151d0e0cadcf53c1`. La baseline aveva 517/517 verifiche funzionali superate e il Quality Gate complessivo falliva per l'audit.

Il collaudo usa il Runbook 0.7.0 autorizzato per M011.1 e i runner locali esistenti. Le prove Firebase usano identità sintetiche e l'emulatore su loopback. La persistenza Player e le scritture delle ricevute restano sospese. M011.1-R2 e M011.2 richiedono autorizzazioni distinte.

## Catena e modifica

Catena principale verificata con `npm explain websocket-driver` dopo installazioni pulite.

| Passaggio | Prima | Dopo |
|---|---:|---:|
| `@firebase/rules-unit-testing` · dipendenza di sviluppo | 6.0.0 | 6.0.0 |
| `firebase` · peer della suite di test | 13.4.0 | 13.4.0 |
| `@firebase/database` · diretto e tramite `@firebase/database-compat` 2.1.8 | 1.1.6 | 1.1.6 |
| `faye-websocket` | 0.11.4 | 0.11.4 |
| `websocket-driver` | 0.8.2 | **0.8.3** |

`faye-websocket@0.11.4` ammette `websocket-driver >=0.5.1`. In una copia temporanea dei manifest, `npm update websocket-driver --package-lock-only --ignore-scripts --no-audit --no-fund` ha selezionato esattamente 0.8.3. La sola voce modificata nel lockfile è `node_modules/websocket-driver`, nei campi `version`, `resolved` e `integrity`. Dipendenze ed engine dichiarati dal pacchetto coincidono fra le due versioni. Il confronto strutturale copre tutte le 708 voci di pacchetto e i campi del lockfile esterni a `packages`. `package.json` è byte per byte identico.

| Lockfile | SHA-256 |
|---|---|
| Baseline | `df617b765276c4ad1c3e9b6ad1af7b41e9b79007fce305c75d24f21135b5b804` |
| Candidate R1 | `bb25c49345407d2afb840de8328eef869fbd92d7d7a88d61d2a34198e5933295` |

Il delta Git comprende il lockfile, questo rapporto e il controllo del perimetro in `ci/integrity.py`. Il controllo d'integrità verifica il perimetro M011.1 tra la 0.7.0 e la baseline approvata. Per R1 applica un elenco esplicito dei tre file ammessi e include l'intero delta nella scansione d'integrità. Le suite obbligatorie e i criteri di audit restano quelli della baseline.

## Audit e qualificazione

| Esito | Baseline | Con 0.8.3 |
|---|---:|---:|
| npm · pacchetti HIGH | 1 | 0 |
| npm · pacchetti MODERATE | 14 | 14 |
| npm · pacchetti CRITICAL | 0 | 0 |
| Python · advisory attivi | 0 | 0 |

La voce HIGH della baseline comprendeva entrambi gli advisory autorizzati. La versione 0.8.3 è quella corretta indicata per entrambi. Il confronto fra gli audit considera le singole vulnerabilità e i relativi advisory, oltre ai conteggi. [CVE-2026-144303](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c) · [CVE-2026-144302](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv)

`npm ci --ignore-scripts --no-audit --no-fund` viene eseguito in directory nuove con Node 24.22.3 e npm 11.19.1. Il runner Firebase ripete l'installazione dal lockfile e verifica che i suoi byte siano preservati. L'audit completo, eseguito a parte dal runner, mantiene il blocco per qualsiasi voce npm alta o critica e per advisory Python attivi.

La qualifica candidate usa `ci/run.py` per integrità, JavaScript, Python, Firebase, Playwright, audit e aggregazione del Gate. La matrice contiene 272 verifiche JavaScript, 12 Python, 127 Firebase e 106 Playwright. Gli esiti osservati, gli eventuali retry, gli SHA della candidate e lo stato finale del worktree sono registrati in `MISSION-011.1-R1-EVIDENCE.json`. Il dossier include `quality-gate.json`, gli audit prima e dopo, le prove di installazione, il diff del lockfile e `SHA256SUMS.txt`.
