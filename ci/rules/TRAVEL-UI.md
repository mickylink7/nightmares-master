# Viaggi e percorsi · M009.2

La voce **Viaggi e percorsi** nella navigazione Master apre il pannello nel normale flusso della plancia. Usa l’autorizzazione Master esistente. La simulazione resta in memoria durante l’apertura del pannello, anche quando la plancia riceve aggiornamenti di sessione. Uscire dal pannello o usare **Azzera simulazione** ripristina le condizioni iniziali.

`travel-panel.mjs` gestisce controlli, messaggi e rappresentazione italiana dei risultati. Le località e le velocità provengono da `travel-data.mjs`. Vincoli e risultati provengono da `calculateRoute`, secondo il [contratto M009.1](TRAVEL.md). Le tappe inserite a mano sono indicate nel dettaglio.

Il service worker Master precachea il pannello, il dataset e il motore con la sua lista di asset esplicita. Il pannello viene caricato al primo accesso e funziona anche quando una plancia già aperta perde la connessione. Per avviare una nuova sessione Master restano validi i normali requisiti di accesso.

## Qualificazione

Dal checkout di sviluppo, con il laboratorio Playwright già predisposto:

```sh
python -B ci/rules/test_travel_ui.py --chrome <chromium-exe> --screens <directory-qa>
```

Il runner esercita la plancia Master tramite fixture sintetiche, una viewport desktop, una viewport mobile touch e un contesto con service worker reale su loopback. Produce il riepilogo FAC e otto screenshot del pannello.
