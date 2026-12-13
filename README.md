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
- **Strumento Bisettrice** (`I`), con tre modalità:
  - **Angolo**: punto, vertice, punto → bisettrice dal vertice;
  - **Due linee**: due linee o lati → bisettrice dell'angolo dalla parte cliccata; se sono parallele, la piega a metà tra le due;
  - **Due punti**: la piega che porta un punto sull'altro (asse del segmento).

  La piega si prolunga fino al bordo della carta, fino alla prima linea oppure per una lunghezza fissa, e usa lo stile scelto.
- **Stili di piega**: bordo carta, valle (tratteggio), monte (tratto-punto-punto), piega segnata, x-ray, linee guida;
  punte di freccia piena (valle), mezza (monte), aperta, vuota (apri/spingi) su qualsiasi linea o curva.
- **Tavolozza di simboli** da trascinare nel diagramma: piega a valle/monte, piega e riapri, apri, piega dietro, ripeti,
  spingi/affonda, passo successivo, gira il modello, ruota, zig-zag, gonfia, lunghezze uguali, angolo, angolo retto,
  tieni qui, punto di vista, ingrandimento, taglia, vista x-ray, pinch, numero del passo, "x2".
  I simboli si ruotano (maniglia verde, Ctrl = a passi), si scalano e si specchiano.
- **Più pagine** con formato comune (A4, A5, A3, Letter, quadrata, personalizzato) e griglia guida dei passi (non esportata).
- **Esportazione SVG**: pagina corrente, un unico SVG multipagina (pagine vere in Inkscape 1.2+), un unico SVG con pagine
  impilate (compatibile ovunque) o un file SVG per pagina.
- **Esportazione PDF** (Ctrl+P): tutte le pagine in un unico PDF oppure solo la pagina corrente. Il PDF è vettoriale,
  ha il formato pagina del documento e il testo resta selezionabile.
- Progetti salvati in formato `.origami` (JSON), annulla/ripeti, copia/incolla anche tra pagine, specchia/ruota la selezione.

## Scorciatoie principali

| Tasto | Azione |
|---|---|
| V L C B R P N D I K T | Seleziona, Linea, Arco, Bézier, Rettangolo, Poligono, Nodo, Dividi, Bisettrice, Punto, Testo |
| Ctrl (tenuto) | Blocco angolo |
| Alt (tenuto) | Disattiva aggancio |
| Canc / Frecce | Elimina / sposta (Maiusc 5 mm, Alt 0,1 mm) |
| Ctrl+Z / Ctrl+Y | Annulla / ripeti |
| Ctrl+C / X / V / D | Copia / taglia / incolla / duplica |
| Ctrl+S / Ctrl+O / Ctrl+N | Salva / apri / nuovo |
| Ctrl+E / Ctrl+Maiusc+E | Esporta SVG pagina / multipagina |
| Ctrl+P | Esporta PDF |
| Rotellina, tasto centrale o Spazio+trascina | Zoom, spostamento vista |
| F1 | Guida rapida |

## Sviluppo

```bash
npm install
npm start          # avvia l'app
npm test           # test automatico dell'interfaccia (richiede Playwright)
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
- `src/js/app.js` — editor: strumenti, aggancio, pannelli, pagine, file.
