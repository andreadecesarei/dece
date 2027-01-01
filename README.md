# Origami Diagrammer

Editor per Windows per disegnare **diagrammi origami** ed esportarli in **SVG** (pagina singola o multipagina).
È un'applicazione desktop Electron: il disegno è SVG nativo, quindi ciò che vedi è esattamente ciò che viene esportato.

## Funzioni

- **Linee, archi e curve di Bézier**, rettangoli/quadrati (la carta), poligoni, testo, punti di riferimento.
- **Blocco angolo con Ctrl**: tenendo premuto Ctrl la direzione si blocca sui multipli del passo (predefinito 22,5°).
  Il passo si cambia dal pannello a sinistra (preset 11,25° · 15° · 22,5° · 30° · 45° · 90° o valore libero) e si possono
  aggiungere angoli extra (es. `30, 60, 26.565`), che vengono resi simmetrici automaticamente.
  - Linee e poligoni: blocca la direzione del segmento.
  - Archi: blocca la corda e poi la **tangente** iniziale.
  - Bézier: blocca l'angolo delle **maniglie di controllo** (tangenti).
  - Con Ctrl il punto si aggancia anche dove il raggio bloccato incontra linee esistenti (es. una piega a 22,5° fino al bordo).
- **Aggancio** a estremi, vertici, intersezioni, punti medi, punti sulla linea e griglia (Alt lo disattiva temporaneamente).
- **Strumento Dividi**: clic su una linea, arco, Bézier o lato di un poligono per dividerla in
  - N parti uguali,
  - un rapporto (anche espressioni: `1/3`, `sqrt(2)-1`, `1/phi`, `tan(22.5)`, più valori separati da `;`),
  - una distanza in mm dall'estremo più vicino al clic,

  aggiungendo **punti** agganciabili, **spezzando** la linea in segmenti oppure creando **segni** (pinch).
- **Nodi sulle linee** (strumento Nodo `N`, oppure doppio clic su una linea con Seleziona): il nodo si aggancia a
  intersezioni e punti e trasforma la linea in una spezzata che mantiene stile e frecce.
  - Trascina un nodo per **piegare** la linea (Ctrl = blocco angolo rispetto al nodo precedente).
  - Dal pannello: coordinate del nodo, **angolo esatto al nodo**, pulsanti "Piega ±passo" che ruotano il tratto successivo.
  - **Spezza qui** (al nodo selezionato), **Spezza a tutti i nodi**, **Elimina nodo** (Canc).
  - Sugli archi e sulle Bézier, il nodo divide la curva in due curve.
  - Lo strumento Dividi ha l'azione **Nodi**: inserisce nodi nei punti di divisione (parti uguali, rapporto, distanza).
- **Cerchio** (`E`): clic sul centro e poi sul raggio (si aggancia a punti e intersezioni); maniglie per centro e
  raggio, raggio/diametro e riempimento nelle proprietà. **Ritaglia dentro il cerchio**: taglia lungo il cerchio carta,
  pieghe, spezzate e altri cerchi e toglie ciò che sta fuori (con solo il cerchio selezionato agisce su tutto il riquadro
  del passo, altrimenti sugli oggetti selezionati).
- **Ridimensiona**: con più oggetti selezionati compaiono maniglie agli angoli del gruppo per ridimensionarlo in
  proporzione dall'angolo opposto (Alt = dal centro); nelle proprietà 50%, −10%, +10%, 200% o una percentuale a scelta.
- **Area ombreggiata** (`A`): riempimento a linee (angolo, passo, spessore, colore, incrociato), con o senza contorno
  e con fondo bianco opzionale. "Regione": clic dentro un'area chiusa da linee qualsiasi (si evidenzia passando sopra);
  "Contorno": disegna il bordo punto per punto. L'ombreggiatura si può aggiungere anche a poligoni chiusi e cerchi dalle
  proprietà; le linee sono vere linee (anche in SVG/PDF) e restano allineate tra aree vicine.
- **Prospettiva** (`W`): con gli oggetti selezionati, trascina i 4 angoli del riquadro (o usa Indietro/Avanti/
  Sinistra/Destra con la percentuale scelta) e premi Applica o Invio. Archi e cerchi diventano spezzate; simboli e testi
  seguono posizione e dimensione.
- **Strumento Bisettrice** (`I`), con tre modalità:
  - **Angolo**: punto, vertice, punto → bisettrice dal vertice;
  - **Due linee**: due linee o lati → bisettrice dell'angolo dalla parte cliccata; se sono parallele, la piega a metà tra le due;
  - **Due punti**: la piega che porta un punto sull'altro (asse del segmento).

  La piega si prolunga fino al bordo della carta, fino alla prima linea oppure per una lunghezza fissa, e usa lo stile scelto.
- **Misure** (`Q`): distanza tra due punti, angolo da tre punti o tra due linee (o distanza se parallele).
  Le misure sono mostrate anche in **frazioni del lato della carta** (lato = 1) e i valori notevoli vengono riconosciuti
  (`0,4142` → `√2−1`, `0,7071` → `√2/2`, `1/3`, `1/φ`…). Con "Crea quota" la misura diventa una **quota** lineare o
  angolare del diagramma, esportata in SVG/PDF/PNG, in mm o in frazioni del lato (proprietà del documento).
- **Costruzioni** (`G`) — guida illustrata in `docs/guida-assiomi/guida-assiomi.pdf`: i sette **assiomi di Huzita–Hatori** (per due punti, punto su punto, linea su linea,
  perpendicolare per un punto, punto su linea per un punto, due punti su due linee, punto su linea perpendicolare a una
  linea) e la **parallela** a distanza data. Se ci sono più soluzioni si sceglie con un clic.
- **Piega di coniglio** (`O`): tre vertici → tre valli all'incentro e una piega a monte perpendicolare al lato scelto.
- **Taglia / Estendi** (`X`): taglia il tratto cliccato fino alle intersezioni più vicine (linee, archi, Bézier);
  estende una linea fino alla prima linea che incontra (Maiusc = modalità opposta).
- **Piega il lembo** (`F`): scegli la piega, poi tocca il lembo. In modalità **Regione** (predefinita) passando sopra la
  carta si evidenzia l'area chiusa dal bordo della carta (poligoni e linee "Bordo carta") e dalla piega: si piega solo
  quella, con le linee che contiene; "Tutto il lato" ribalta tutto ciò che sta da quella parte. Con oggetti selezionati
  si piegano solo quelli. Scegli la piega e il lato: la carta viene tagliata lungo la piega, la parte scelta viene
  ribaltata e il lato bianco/colorato si inverte. Modalità "Copia" (copia specchiata) e "Ribalta". Agisce solo sul
  riquadro del passo in cui si trova la piega (evidenziato durante la scelta del lato), e al suo interno sulla
  selezione se c'è; fuori dai riquadri agisce sulla selezione o su tutta la pagina.
- **Riquadri dei passi** (`S`): numerati automaticamente in tutto il documento, ritagliano il proprio contenuto;
  si creano anche tutti insieme dalla griglia dei passi. "Copia nel passo successivo" copia il contenuto di un riquadro
  nel riquadro con il numero seguente (anche su un'altra pagina).
- **Dettaglio** (`Z`): cerchio di ingrandimento collegato alla zona di origine, che mostra il contenuto reale della pagina.
- **Lato colorato**: riempimento colore o **retinato**, scambio rapido bianco ↔ colorato.
- **Crease pattern**: sui quadrati, **griglia di piega** n×n, diagonali (box pleating) e **raggi a 22,5°** come guide
  agganciabili (non esportate); **verifica di piegabilità in piano** (Maekawa e Kawasaki) con i vertici non validi
  evidenziati; **inversione valle ↔ monte** della selezione (`M`).
- **Importazione** (Ctrl+I): immagini (PNG, JPG, GIF, WebP) e disegni **SVG**, convertiti in oggetti modificabili
  (rosso = monte, blu = valle, come nei crease pattern).
- **Stili di piega**: bordo carta, valle (tratteggio), monte (tratto-punto-punto), piega segnata, x-ray, linee guida;
  punte di freccia piena (valle), mezza (monte), aperta, vuota (apri/spingi) su qualsiasi linea o curva.
- **Tavolozza di simboli** da trascinare nel diagramma: piega a valle/monte, piega e riapri, apri, piega dietro, ripeti,
  ripeti (curva o dritta), spingi/affonda, tira fuori, passo successivo, gira il modello, ruota, zig-zag, gonfia, lunghezze uguali, angolo, angolo retto,
  tieni qui, punto di vista, ingrandimento, taglia, vista x-ray, pinch, numero del passo, "x2".
  I simboli si ruotano (maniglia verde, Ctrl = a passi), si scalano e si specchiano.
- **Più pagine** con formato comune (A4, A5, A3, Letter, quadrata, personalizzato) e griglia guida dei passi (non esportata).
- **Esportazione SVG**: pagina corrente, un unico SVG multipagina (pagine vere in Inkscape 1.2+), un unico SVG con pagine
  impilate (compatibile ovunque) o un file SVG per pagina.
- **Esportazione PDF** (Ctrl+P): tutte le pagine in un unico PDF oppure solo la pagina corrente. Il PDF è vettoriale,
  ha il formato pagina del documento e il testo resta selezionabile.
- **Esportazione PNG** (Ctrl+G) a 96, 150, 300 o 600 dpi, pagina corrente o tutte le pagine.
- Progetti salvati in formato `.origami` (JSON), annulla/ripeti, copia/incolla anche tra pagine, specchia/ruota la selezione.
- **Aiuto** (pulsante `?` o F1): guida rapida e due guide illustrate, consultabili dentro l'app anche su Android.
  Dal visualizzatore, **Apri le figure nel programma** carica le figure della guida come progetto.
  - *Gli assiomi di Huzita–Hatori* — [PDF](docs/guida-assiomi/guida-assiomi.pdf)
  - *Le basi di partenza* (libro, armadio, blintz, aquilone, bomba d'acqua, preliminare, pesce, uccello): schemi delle
    pieghe verificati con Maekawa e Kawasaki, forme piegate, passi e come disegnarle — [PDF](docs/guida-basi/guida-basi.pdf)

## Scorciatoie principali

| Tasto | Azione |
|---|---|
| V L C B R E P N D I K T | Seleziona, Linea, Arco, Bézier, Rettangolo, Cerchio, Poligono, Nodo, Dividi, Bisettrice, Punto, Testo |
| Q G O X F S Z A W | Misura, Costruisci (assiomi), Coniglio, Taglia/Estendi, Piega lembo, Riquadro, Dettaglio, Area, Prospettiva |
| M | Inverti valle ↔ monte nella selezione |
| Ctrl+I / Ctrl+G | Importa immagine o SVG / Esporta PNG |
| Ctrl (tenuto) | Blocco angolo |
| Alt (tenuto) | Disattiva aggancio |
| Canc / Frecce | Elimina / sposta (Maiusc 5 mm, Alt 0,1 mm) |
| Ctrl+Z / Ctrl+Y | Annulla / ripeti |
| Ctrl+C / X / V / D | Copia / taglia / incolla / duplica: il punto sotto il cursore al momento della copia è il punto base, Ctrl+V lo porta sotto il cursore (con aggancio) |
| Ctrl+Maiusc+V | Incolla nella posizione originale |
| Tasto destro | Menu: copia o taglia con il punto base nel punto indicato, incolla qui, duplica, elimina |
| Pulsante Incolla | L'anteprima segue il puntatore: clic per posarla nel punto voluto (Ctrl blocca la direzione, Esc annulla) |
| Ctrl+S / Ctrl+O / Ctrl+N | Salva / apri / nuovo |
| Ctrl+E / Ctrl+Maiusc+E | Esporta SVG pagina / multipagina |
| Ctrl+P | Esporta PDF |
| Rotellina, tasto centrale o Spazio+trascina | Zoom, spostamento vista |
| F1 | Aiuto: guida rapida e guide illustrate |

## Versione Android

La stessa applicazione gira su smartphone e tablet Android (8.0 o successivo) con un'interfaccia touch:

- **barra degli strumenti in basso**, scorrevole; **☰** apre i comandi (nuovo, apri, salva, importa, esportazioni),
  **Opzioni** apre il pannello dello strumento, del blocco angolo e dell'aggancio, **Simboli** la tavolozza e le proprietà;
- **un dito** usa lo strumento attivo (trascinare oppure toccare due punti); **due dita** spostano e ingrandiscono la vista;
- i pulsanti rotondi sul disegno sostituiscono la tastiera: **∠** blocco angolo (Ctrl), **⊕** selezione multipla (Maiusc),
  **⌀** senza aggancio (Alt), **✓** termina (Invio), **✕** annulla (Esc), **cestino** elimina (Canc);
- **pressione prolungata** sul disegno: menu per copiare o tagliare con il punto base nel punto toccato, incollare qui,
  duplicare ed eliminare; **☰ → Incolla** mostra l'anteprima che si posa con un tocco (agganciata ai punti notevoli);
- selezionata una linea compare una **barra rapida** sopra gli strumenti: un tocco ne cambia il tipo (bordo, valle, monte,
  piega segnata, x-ray, frecce, guida); con un simbolo selezionato la barra propone gli altri simboli della stessa
  categoria (es. da "Piega e riapri" a "Piega a valle"), mantenendo posizione, rotazione e scala;
- maniglie e tolleranze di selezione più grandi quando si usa il dito;
- i file si salvano e si aprono con il selettore di Android (memoria del telefono, Drive, ecc.); "Salva" riscrive lo stesso file;
- **PDF**: si apre la finestra di stampa di Android, dove si sceglie **Salva come PDF** (vettoriale, formato della pagina del diagramma);
- il lavoro non salvato viene conservato se Android chiude l'app, e riproposto all'avvio;
- il tasto **Indietro** chiude pannelli e finestre, poi chiede conferma prima di uscire se ci sono modifiche.

**Aggiornamento dall'app**: menu **☰ → Aggiorna…** (su Windows il pulsante **Aggiorna…** nella barra) controlla
le release pubblicate su GitHub, mostra le novità, scarica il file e avvia l'installazione: su Android si apre la
schermata di installazione di sistema (la prima volta va consentito "Installa app sconosciute" per Origami Diagrammer),
su Windows parte il programma di installazione e l'app si chiude (la versione portable scarica il nuovo eseguibile
accanto a quello attuale). All'avvio l'app controlla da sola, al massimo ogni 12 ore, e segnala se c'è una build nuova.
Ogni push pubblica le release `android-N` e `windows-N` (si tengono le ultime 5 per ciascuna), scaricabili da chiunque
senza accesso a GitHub.

**Installazione**: ogni push avvia il workflow **Build Android** (`.github/workflows/build-android.yml`), che produce
`OrigamiDiagrammer-N.apk` negli artifact dell'esecuzione. Copia l'APK sul telefono, aprilo e consenti l'installazione
da fonti sconosciute quando richiesto.

L'APK è firmato con una chiave di sviluppo inclusa nel progetto (`android/app/dev-signing.keystore`, non segreta),
così gli aggiornamenti si installano sopra la versione precedente. Per una firma privata (ad es. per pubblicarla su
Google Play) aggiungi ai secret del repository `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`: passando a un'altra firma va disinstallata una volta la versione precedente.

Build locale (richiede Node 24, JDK 21 e Android SDK): `npm run android:apk`.

## Sviluppo

```bash
npm install
npm start          # avvia l'app
npm test           # test automatico dell'interfaccia (richiede Playwright)
npm run test:mobile  # test dell'interfaccia touch con il ponte Android simulato
npm run dist:win   # crea installer e versione portable in dist/
```

Ogni push su GitHub avvia il workflow **Build Windows** (`.github/workflows/build-windows.yml`), che produce
l'installer (`Origami Diagrammer Setup x.y.z.exe`) e la versione portable (`Origami Diagrammer x.y.z.exe`)
scaricabili dagli artifact dell'esecuzione.

### Struttura

- `main.js`, `preload.js` — processo principale Electron (finestre di dialogo, file).
- `src/js/geometry.js` — geometria: archi, Bézier, intersezioni, snap angolare, divisione, espressioni.
- `src/js/render.js` — stili di piega, punte di freccia, esportazione SVG.
- `src/js/symbols.js` — libreria dei simboli origami.
- `src/js/tools-ext.js` — misure, assiomi, coniglio, taglia/estendi, piega del lembo, riquadri, dettaglio,
  verifica di piegabilità, importazione ed esportazione PNG.
- `src/js/app.js` — editor: strumenti, aggancio, pannelli, pagine, file.
- `src/js/mobile.js`, `src/mobile.css` — interfaccia touch (gesti, cassetti, pulsanti dei modificatori, salvataggio automatico).
- `docs/guida-*/` — guide illustrate: `genera-figure.js` disegna le figure con il programma, `genera-pdf.js` crea il PDF;
  `node docs/copia-guide.js` le copia in `src/guide/` (incluse nelle app).
- `src/js/native-android.js` — ponte verso Android; `android/` — progetto Capacitor con il plugin
  `OrigamiFilesPlugin.java` (selettore di file e stampa/PDF).
