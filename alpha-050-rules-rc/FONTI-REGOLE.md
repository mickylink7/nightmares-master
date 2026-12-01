# Fonti del DM Screen e di Prezzi e Servizi

Le schede 3.5 e i prezzi base derivano dall’Open Game Content del *System Reference
Document 3.5* a cura di Wizards of the Coast. La licenza e l’attribuzione completa
sono in [OPEN-GAME-LICENSE.md](OPEN-GAME-LICENSE.md). Le schede DM riportano il
collegamento alla sezione pertinente, mentre il catalogo riporta la fonte per
ciascuna riga e conserva la quotazione originale con unità e periodicità.

Per rigenerare il catalogo, usare una copia locale di
[olimot/srd-v3.5-md](https://github.com/olimot/srd-v3.5-md) alla revisione
`c7f30a0ce11a579f75456746f278a4c75f67b4c1` ed eseguire dalla radice:

```text
python -B ci/rules/import_prices.py percorso/srd-v3.5-md alpha-050-rules-rc/js/prices-data.mjs
```

Le regole di campagna sono estratti regolamentari autorizzati del
*Manuale di ambientazione definitivo*. I riferimenti nella plancia usano la
numerazione stampata. Il DM Screen fisico è stato consultato come supporto.
Quanto approvato nella M008 prevale sulle precedenti sintesi operative.
Questi estratti e i dati privati della campagna restano distinti dall’Open
Game Content SRD 3.5. Il manuale integrale e i riferimenti narrativi riservati
restano nel dossier privato del Product Owner.

Il seed del registro di Pressione è un file privato, selezionato dal Master
dalla plancia. Un import è disponibile una sola volta su un registro vuoto.
Il backup separato contiene i dati del registro, è legato all’ambiente ed è
verificato con SHA-256 prima del ripristino. Esportarlo prima di intervenire.
