# Travel & Routes · M009.1

`alpha-050-rules-rc/js/travel-data.mjs` esporta `travelDataset` v1.0. Ogni località ha un ID tecnico e un nome canonico. Ogni collegamento contiene i due ID, la distanza in km e il tipo `land`, `restricted-land` o `monorail`. Un solo record rappresenta entrambe le direzioni. I record monorotaia includono la durata di movimento. Il dataset contiene anche le velocità terrestri predefinite e la sosta alla Stazione Centrale.

## Interfaccia del motore

```js
import { calculateRoute } from './travel-domain.mjs';

const result = calculateRoute({
    origin: 'crestwood',
    destination: 'alabastra',
    waypoints: ['stazione-centrale'],
    mode: 'walking',
});
```

- `origin`, `destination` e i valori di `waypoints` usano gli ID del dataset. Le tappe si rispettano in ordine e quelle consecutive identiche valgono una sola sosta.
- `mode` accetta `walking` (predefinito), `horse`, `cart`, `caravan` o `custom`. Con `custom`, `customKmPerDay` è un numero finito maggiore di zero.
- Con `ok: true`, `itinerary` contiene gli ID visitati e `segments` descrive i collegamenti effettivamente percorsi. Ogni segmento espone il tipo, la distanza, `landTravelDays`, `monorailMovementMinutes`, `technicalStopMinutes` e `monorailMinutes`. Il totale espone `totalDistanceKm`, `landDistanceKm`, `monorailDistanceKm`, `landTravelDays` e `monorailMinutes`.
- Il totale terrestre si calcola dividendo la distanza terrestre per la velocità. I minuti della monorotaia rimangono separati dalle giornate di viaggio. Il segmento in partenza dalla Stazione Centrale riporta la sosta di 60 minuti se prosegue l'attraversamento verso l'altra estremità.
- La ricerca minimizza la distanza tra le tappe, nel rispetto dei vincoli. A parità di distanza provvisoria, visita prima l'ID lessicograficamente minore e conserva il primo percorso trovato per lo stesso nodo alla stessa distanza. Crestwood → Meridien passa quindi per la Sacra delle Origini. Una tappa alla Torre della Veglia seleziona l'altro accesso.
- Meridien è raggiungibile come destinazione. Se è una tappa intermedia esplicita, la tappa successiva deve essere l'accesso di ritorno. Per una partenza da Meridien, `previousMeridienAccess` indica l'uscita consentita. Se manca e il percorso richiede una partenza, il motore restituisce `MERIDIEN_ACCESS_REQUIRED` con due `alternatives`, ognuna nel formato `{ previousMeridienAccess, result }`. Una simulazione con partenza e arrivo coincidenti e senza spostamenti restituisce distanza e durate zero.
- Gli altri esiti con `ok: false` espongono un `code`: `INVALID_REQUEST`, `UNKNOWN_LOCATION`, `INVALID_TRAVEL_RATE`, `INVALID_MERIDIEN_ACCESS`, `MERIDIEN_RETURN_REQUIRED`, `NO_ROUTE` o `DURATION_OUT_OF_RANGE`. Quest'ultimo segnala un risultato che supera il massimo numero finito rappresentabile.
- Il chiamante può ripetere una simulazione con gli stessi argomenti e usare il risultato direttamente. Il calcolo è sincrono e opera interamente in memoria.

## Collaudo

Dalla radice del worktree, con Node 24.22.3:

```sh
node --import ./ci/loopback-only.mjs --test ci/rules/test-travel.mjs
```

La suite M009.1 usa le distanze e i casi di riferimento approvati nel mandato. Il Quality Gate 0.5.0 si esegue a parte con la configurazione e i conteggi esistenti.
