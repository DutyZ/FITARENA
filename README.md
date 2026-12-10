# FitArena

Web app (PWA) per allenarsi a corpo libero con gli amici, in stile gioco con classifiche.
La telecamera riconosce l'esercizio e conta solo le ripetizioni fatte bene
(es. "12 fatti, 10 validi"). Tutto gira sul dispositivo, nessun video viene caricato.

Stack: Vite + React + TypeScript, MediaPipe Pose (`@mediapipe/tasks-vision`), Supabase (accesso, punteggi e classifiche).

## Comandi

```powershell
npm install        # installa le dipendenze (solo la prima volta)
npm run dev        # avvia il server di sviluppo -> http://localhost:5173
npm run dev:phone  # come sopra, ma in HTTPS e visibile dal telefono (vedi sotto)
npm run build      # controllo TypeScript + build di produzione in dist/
npm run preview    # serve la build di produzione (qui funziona la PWA installabile)
npm run lint       # controllo del codice
npm test           # test automatici (una volta sola)
npm run game:sql   # trasforma le regole di GAME.md in supabase/game_rules.sql
npm run game:check # controlla che game_rules.sql sia allineato a GAME.md
npm run icons      # rigenera icone PWA e favicon da src/assets/logo.svg
npm run check:pwa  # controlla che la build in dist/ sia un'app installabile
npm run verify     # controllo finale: regole, TypeScript, lint, test, build e PWA
npm run test:watch # test che si rilanciano a ogni modifica
```

### Provare dal telefono

Il browser del telefono permette la telecamera solo su pagine HTTPS, quindi serve questo comando
(al posto di `npm run dev`):

```powershell
npm run dev:phone
```

1. Telefono e PC devono essere sulla **stessa rete Wi-Fi/router**.
2. Nel terminale compaiono più indirizzi `Network`: usa quello della tua rete di casa
   (di solito `192.168.x.x`), ignora quelli di VPN (Tailscale, Radmin...).
3. Sul telefono apri `https://192.168.x.x:5173` (HTTPS, non http).
4. Compare un avviso "connessione non privata": è normale, il certificato di sviluppo è
   autofirmato. Su Chrome: *Avanzate* → *Procedi*. Su Safari: *Mostra dettagli* → *visita questo sito web*.
5. Vai su **Allenamento**, premi **Avvia telecamera** e consenti l'uso della fotocamera.

Se la pagina non si apre dal telefono, quasi sempre è il firewall di Windows: alla prima
esecuzione di `npm run dev:phone` consenti Node.js sulle **reti private**.

## Struttura

```
src/
  theme.ts          colori dell'app (unico file da modificare per il tema)
  index.css         stili globali
  App.tsx           schermata attiva + navigazione
  components/       BottomNav, PoseCamera (telecamera + indicatori), ExerciseSelector,
                    ExerciseGuide (istruzioni telefono), ExerciseStats (contatori / cronometro)
  screens/          Home, Allenamento, Classifica, Profilo
  exercises/        riconoscimento degli esercizi, senza React
    config.ts         TUTTE le soglie di tutti gli esercizi (unico file da regolare)
    RepCounter.ts     macchina a stati su → giù → su, valida o scartata + motivo
    HoldTimer.ts      cronometro del plank (gira solo con il corpo in linea)
    pushup.ts, squat.ts, situp.ts, plank.ts   dai landmark agli angoli, uno per esercizio
    RepDetector.ts, common.ts   parti condivise (filtro, lato del corpo, allineamento)
    registry.ts, guides.ts      elenco esercizi, righe "live" e istruzioni telefono
    geometry.ts, smoothing.ts, messages.ts
    *.test.ts, simulate.ts   test con sequenze di angoli e pose simulate
  pose/             riconoscimento della posa, senza React
    PoseEngine.ts     ciclo per frame: MediaPipe + scheletro + FPS + analisi
    analysis.ts       corpo intero? luce sufficiente?
    camera.ts         apertura telecamera frontale e tipi di errore
    landmarker.ts     caricamento del modello (GPU, con ripiego su CPU)
    draw.ts, skeletons.ts   scheletro semplificato: per ogni esercizio solo i punti che misura (lista in skeletons.ts)
    landmarks.ts
public/icons/       icone della PWA
public/models/      pose_landmarker_lite.task (modello MediaPipe, ~6 MB)
public/mediapipe/   file wasm, copiati da node_modules dopo `npm install` (non in git)
scripts/            copia dei wasm di MediaPipe
GAME.md             regole di gioco (esercizi, punteggi, livelli, badge, ...)
```

Il modello e i wasm sono serviti dall'app stessa: nessun CDN, nessun video esce dal dispositivo.

## Pubblicare online (Vercel)

Guida passo passo in **[docs/DEPLOY.md](docs/DEPLOY.md)**: GitHub → Vercel, le due variabili d'ambiente
(`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`), impostazioni di Supabase e come installare l'app sul telefono.
La configurazione è già in [vercel.json](vercel.json). Prima di pubblicare esegui `npm run verify`.

## Logo e aspetto

- **Logo:** sostituisci [src/assets/logo.svg](src/assets/logo.svg) (è un segnaposto), poi `npm run icons` per rigenerare
  le icone dell'app installata (`public/icons`) e la favicon.
- **Colori:** solo in [src/theme.ts](src/theme.ts) (compresi oro/argento/bronzo del podio e il colore della fiamma).
- **Stile e animazioni:** [src/styles.game.css](src/styles.game.css). Rispetta l'impostazione del sistema
  "riduci animazioni" (le spegne tutte).

## Gioco: account, punti, classifiche (Supabase)

Serve un progetto Supabase gratuito: **segui [docs/SUPABASE.md](docs/SUPABASE.md)** (circa 15 minuti). In breve:

1. crea il progetto e incolla **un solo file**, `supabase/setup.sql`, nell'SQL Editor (installa tabelle, sicurezza, funzioni e regole);
2. `Copy-Item .env.example .env` e inserisci Project URL e chiave `anon` (il file `.env` non va committato: è già in `.gitignore`);
3. riavvia `npm run dev`.

Senza `.env` l'app mostra una schermata di configurazione e permette di provare gli allenamenti senza salvare.

Cosa c'è: registrazione e accesso; ogni allenamento si salva con esercizio, ripetizioni valide e scartate,
secondi, punti e data; classifica settimanale, mensile e storica tra amici (si aggiungono per nome utente);
serie giornaliera, livelli e badge; recap di fine settimana e fine mese; profilo con le statistiche.

**Le regole del gioco** (punti, livelli, badge, limiti) sono in [GAME.md](GAME.md): modificale lì, esegui
`npm run game:sql` e incolla `supabase/game_rules.sql` (o di nuovo `setup.sql`) nell'SQL Editor.

**Il punteggio non è modificabile dall'app**: gli utenti non possono scrivere nelle tabelle, e l'unico modo di
salvare un allenamento è la funzione `submit_workout`, che calcola i punti nel database con le regole di
`exercise_rules`. Limiti e dettagli onesti in [docs/SUPABASE.md](docs/SUPABASE.md#7-come-è-protetto-il-punteggio-e-cosa-no).

```
src/
  lib/supabase.ts       client Supabase (legge .env)
  auth/                 accesso e registrazione (context.ts, AuthProvider.tsx, validation.ts)
  game/                 chiamate al database (api.ts), calcoli puri (scoring.ts, workoutPayload.ts), tipi
  screens/              Home (serie/livello), Piano (scheda, calorie, pasti), Classifica (+ Podio, Recap, amici), Profilo
  plan/                 calcoli del Piano senza React: body.ts (calorie, sgarri, tempi), catalog.ts (esercizi e varianti),
                        workoutPlan.ts (scheda a blocchi di 2 settimane), api.ts
  meal/                 riduzione della foto prima dell'invio
  components/           ... + Podium, CelebrationOverlay (festa livello/badge), Confetti, Logo
supabase/
  setup.sql             UNICO file da incollare in Supabase (schema + fitness + regole), generato
  schema.sql            tabelle, sicurezza (RLS) e funzioni del gioco
  fitness.sql           dati privati: corpo, peso, pasti, preferiti, esporta/cancella i miei dati (solo tramite funzioni)
  wellness.sql          pesata quotidiana, punti costanza e classifica tra amici
  invites.sql           link d'invito per aggiungere amici
  challenges.sql        sfide tra amici
  functions/            analyze-meal (foto → calorie con Gemini), parte testabile in _shared/
  game_rules.sql        regole di gioco generate da GAME.md
  tests/                test del database su un Postgres locale (PGlite) con lo schema reale
scripts/                generatore SQL da GAME.md
```

## Piano: scheda, calorie e foto dei piatti

Nella schermata **Piano** inserisci età, altezza, peso e **peso obiettivo** (più livello, giorni di allenamento, ritmo e
quanti sgarri a settimana). L'app calcola:

- la **scheda** della settimana (giorni, esercizi, serie e ripetizioni). Scegli tu **quanti esercizi** per allenamento (3-6, anche se
  sei all'inizio). **Ogni 2 settimane la scheda si rinnova da sola**: sale di fase (Basi → Costruzione → Intensità → Sfida → Élite)
  e compaiono varianti più difficili (piegamenti larghi, diamante, a V, arciere; squat sumo, con pausa, bulgaro; plank laterale,
  hollow hold, V-up, ponte a una gamba...). Le varianti dei piegamenti e degli squat la telecamera le conta come l'esercizio
  base; le altre si fanno a occhio, con la spiegazione "Come si fa". Il catalogo è in `src/plan/catalog.ts`;
- le **calorie al giorno** per arrivare all'obiettivo (formula di Mifflin-St Jeor, con limiti di sicurezza: mai sotto
  1200/1500 kcal, deficit mai oltre il 25%; sotto i 18 anni solo mantenimento);
- il **tempo stimato** per arrivarci, **con gli sgarri**: confronta 0-4 sgarri a settimana. Per **dimagrire** gli sgarri sono calorie
  in più e allungano il traguardo (e dice quante calorie togliere negli altri giorni per non perdere tempo). Per **mettere massa**
  NON lo accorciano (sono calorie grasse): vanno tenuti dentro il budget della settimana, e se li mangi in più l'app avvisa quando
  il surplus supera quello utile per i muscoli (circa 0,35 kg a settimana);
- il **registro del peso** con grafico verso l'obiettivo;
- i **pasti**: fotografa il piatto e Gemini (Google, piano gratuito) stima cosa c'è e le calorie; confermi con "È questo che hai mangiato?" oppure
  correggi a parole (*"è risotto al formaggio"*) e ricalcola. Da attivare con [docs/FOTO-PASTI.md](docs/FOTO-PASTI.md).

Sono dati di salute, quindi **privati** (nessun amico li vede) e le foto **non vengono salvate**. I calcoli sono in
`src/plan/` (funzioni pure, con test); tutte le costanti (calorie per kg, minimi, ritmi) sono in `src/plan/body.ts`.
Sono stime orientative, non consigli medici.

## Dieta, pesata quotidiana e classifica "Costanza"

- **Dieta** (Piano → Dieta): un menu per ogni giorno della settimana (colazione 25%, pranzo 35%, spuntino 10%, cena 30%) che
  arriva alle calorie del tuo piano. Le porzioni si adattano da sole; puoi **cambiare** un pasto o **sceglierlo tu** tra tutte
  le ricette, e segnare **"Mangiato"** (finisce nel diario). C'è l'opzione vegetariano. Alimenti e ricette sono in
  `src/plan/foods.ts` (basta una riga per aggiungerne uno), il generatore in `src/plan/diet.ts`.
- **Pesata quotidiana** (Piano → Calorie): scegli l'ora (di solito la mattina), registra il peso e, con "Promemoria ogni giorno nel
  calendario", ricevi l'avviso. Dalle pesate e da quello che mangi l'app stima **quante calorie consumi davvero** e se stai andando
  bene (`src/plan/expenditure.ts`).
- **Punti costanza** (assegnati dal database, una volta al giorno): pesata del giorno **+3**, 7 giorni di pesate di fila **+10**,
  giorno con le calorie giuste (almeno 3 pasti, entro ±10% dell'obiettivo) **+6** (entro ±20% **+3**), settimana con il peso nella
  direzione giusta a ritmo sano **+10**. Le calorie del piano sono controllate dal database (devono essere plausibili rispetto al
  fabbisogno). Valori modificabili in `game_settings` (`wellness_*`).
- **Classifica Costanza** (Classifica → Costanza): podio, distacchi ("ti mancano 8 punti per superare Marco"), serie 🔥 e pesate di
  ogni amico. Gli amici vedono solo punti e conteggi, **mai** il tuo peso né le tue calorie. Tabelle e funzioni in
  `supabase/wellness.sql`.
- **Nuovo aspetto**: sfondo aurora, card di vetro, barra in basso con indicatore che scivola, numeri che salgono, anelli di
  avanzamento, comparsa a cascata. Si regola in `src/styles.fx.css` (e i colori in `src/theme.ts`); con "riduci movimento"
  attivo sul telefono le animazioni si fermano.

## Pasti a scelta, link d'invito, esempi e tutorial

- **Quanti pasti fai** (Piano → Dieta): togli colazione e spuntino e le calorie si ripartiscono sugli altri (due pasti abbondanti);
  con un solo pasto il piatto si compone con più piatti ("primo + secondo"), fino a tre. Per i punti "calorie giuste" ne bastano
  meno se ne fai meno. Logica in `src/plan/diet.ts` (`slots`, `dishesFor`).
- **Link d'invito** (Classifica → "Invita gli amici con un link"): ognuno ha un codice personale (12 caratteri casuali); il link
  `https://tuo-sito/?invite=CODICE` si manda su WhatsApp e chi lo apre e accede diventa subito amico. Il codice si può cambiare
  (il vecchio smette di funzionare). Il codice resta ricordato anche durante registrazione e accesso. Tabelle e funzioni in
  `supabase/invites.sql`, logica del link in `src/game/invite.ts`.
- **Esempi animati e video** (Allenamento e "Come si fa" nella scheda): un omino esegue il movimento in loop (`src/exercises/demos.ts`:
  poche pose per esercizio, gomiti e ginocchia si calcolano da soli) e il link "Guarda un video" apre su YouTube la ricerca
  dell'esercizio (non ospitiamo video). Per aggiungere un esempio basta una voce in `DEMOS` e il collegamento in `DEMO_FOR_EXERCISE`.
- **Tutorial**: si vede una volta per account (anche per chi si era già registrato) e non si può saltare; si rivede dal Profilo.
  Il contenuto è in `src/tutorial/steps.ts`: se lo cambi molto alza `TUTORIAL_VERSION` e tutti lo rivedranno.

## Calorie anche scrivendo cosa hai mangiato

Oltre alla foto, in Pasti c'è **"Scrivi cosa hai mangiato"**: descrivi il pasto a parole e l'IA stima le calorie (porzioni normali
se non dici le quantità), con lo stesso giro di conferma e correzione. Vedi [docs/FOTO-PASTI.md](docs/FOTO-PASTI.md).

## Allenarsi senza telecamera

In Allenamento, **"Senza telecamera"** (si ricorda per la volta dopo): un grande pulsante da toccare a ogni ripetizione (con
−1 e +5) oppure un cronometro per il plank, con l'esempio animato dell'esercizio. Poiché l'app non può controllare le
ripetizioni:
- i punti valgono la **metà** (`manual_points_percent` in [GAME.md](GAME.md)) e c'è un **tetto di 60 punti al giorno**
  (`manual_daily_points_cap`); i punti li calcola il database come sempre;
- le ripetizioni a mano **non contano** per i badge sulle ripetizioni, per la colonna "rip." della classifica, per la precisione
  nel Profilo né per le **sfide a ripetizioni o secondi** (nelle sfide "a punti" sì, già ridotti);
- non esistono ripetizioni "scartate" a mano; il salvataggio funziona anche senza rete come gli altri.
Logica in `src/components/ManualTracker.tsx` e `src/game/manual.ts`; regole nel database in `submit_workout` (`supabase/schema.sql`).

## Edizione pubblica: ValidRep

Lo stesso codice produce due app (`src/edition.ts`, `src/editionNames.ts`):
| | **Privata** (di partenza) | **Pubblica** |
|---|---|---|
| Nome | FitArena | **ValidRep** (V = spunta ✓ = ripetizione valida) |
| Come si sceglie | niente (o `VITE_EDITION` vuota) | `VITE_EDITION=public` |
| Foto/testo-calorie | attive (chiave gratuita di Gemini) | bloccate: "in arrivo con Premium" |
| Registrazione | come ora | con consenso a Privacy, Termini e dati di salute |
| Icone e pagine legali | `public/` | `editions/validrep/public/` (icone) e pagine con il nome ValidRep |

- **Costruire la pubblica**: su Vercel (progetto nuovo) metti la variabile `VITE_EDITION=public`; in locale in PowerShell
  `$env:VITE_EDITION='public'; npm run build`. Prima della costruzione `scripts/prepare-edition.ts` prepara la cartella
  `.build-public/` (copia di `public/` con le icone di ValidRep e le pagine legali rinominate); per l'edizione privata non fa nulla.
- **Cambiare il nome**: solo `APP_NAMES` in `src/editionNames.ts` (poi rigenera le icone se cambi il logo).
- **Cambiare il logo**: modifica `src/assets/logo-validrep.svg` e lancia `node scripts/make-icons.ts validrep`
  (scrive in `editions/validrep/public/`).
- **Non impostare mai** `VITE_EDITION=public` nel progetto Vercel della tua app privata.

## Su tablet e computer

La stessa pagina si adatta a ogni schermo (`src/styles.desktop.css`, caricato per ultimo), con una **griglia** vera: le card
di una riga sono allineate e della stessa altezza.
- **telefono** (sotto 720 px): come sempre, una colonna con la barra in basso;
- **tablet** (da 720 px): card su **due colonne**; la **Home** diventa una dashboard (serie e livello affiancati, due
  contatori, "Oggi in scheda" e "Costanza" affiancati, i due pulsanti affiancati);
- **computer** (da 1024 px): **menu a sinistra** con il logo (la "pillola" scivola in verticale) e contenuto a **tutta
  larghezza**, con tante colonne (da almeno 360 px) quante ne entrano; in Allenamento il **video a sinistra** e
  conteggi/salvataggio a destra, con il riquadro della webcam già orizzontale.
Sul computer si usa la webcam: la guida dice "telefono" ma vale lo stesso (appoggia il portatile e allontanati finché non ti
vede dalla testa ai piedi). Come per il telefono, si può installare come app dal menu del browser.

## Allenamento guidato ("Con coach")

In Allenamento, **"Con coach"**: l'app ti segue a voce per tutta la seduta, come un personal trainer. Scegli gli esercizi (di
partenza c'è la **scheda di oggi**, oppure la prossima seduta nei giorni di riposo; puoi cambiare esercizi, serie e ripetizioni
o aggiungerne), le opzioni, e leggi la **durata prevista**. Premi "Inizia allenamento" e per ogni esercizio:

1. *"Prossimo esercizio: Squat, 3 serie da 12. Hai 10 secondi per posizionarti"* (con "Sono pronto" per saltare l'attesa);
2. **3, 2, 1, Vai!** e poi conta le ripetizioni al ritmo scelto (1, 2, 3… fino all'ultima) oppure i secondi del plank;
3. *"Ottimo! Pausa di 30 secondi"* (e "Dieci secondi" quando sta per finire);
4. *"Serie 2 di 3. In posizione."* → di nuovo 3, 2, 1, Vai. Così per tutte le serie e tutti gli esercizi; per gli esercizi "per lato"
   dice anche *"Cambia lato"*. Alla fine *"Allenamento completato!"*.

Opzioni (si ricordano per la volta dopo): **velocità** delle ripetizioni (lento 4 s, normale 3 s, veloce 2 s a ripetizione),
**pausa** tra le serie (15-90 s), **tempo per posizionarsi** (5-20 s). Durante l'allenamento: Pausa/Riprendi, "Sono pronto" /
"Salta la pausa", "Voce sì/no" e "Termina" (tiene quello che hai fatto); lo schermo resta acceso e il telefono vibra a ogni fase.

Come per "Senza telecamera" l'app non può controllare le ripetizioni: alla fine "Salva allenamento" registra gli esercizi fatti
come allenamenti **a mano** (punti dimezzati, tetto giornaliero; gli esercizi "senza conteggio" non danno punti). Nessuna
modifica al database. Logica pura e testata in `src/coach/plan.ts` (linea del tempo con frasi e secondi), schermata in
`src/components/GuidedWorkout.tsx`.

## Altre funzioni

- **Password dimenticata e cambio password**: dalla schermata di accesso ("Password dimenticata?") arriva un'email con il link;
  dal Profilo si cambia anche da dentro. Perché il link funzioni, in Supabase → Authentication → URL Configuration serve il
  **Site URL** giusto (vedi [docs/SUPABASE.md](docs/SUPABASE.md)).
- **Voce durante l'allenamento**: dice il numero a ogni ripetizione valida, il motivo se è scartata e i secondi del plank
  (sintesi vocale del telefono; si spegne col pulsante "Voce" sotto il video). Logica in `src/exercises/announce.ts`.
- **Salvataggi anche senza rete**: se manca la connessione l'allenamento resta sul telefono e parte da solo quando torna.
  Ogni salvataggio ha un codice, quindi se l'invio era già arrivato non viene contato due volte (`src/game/offlineQueue.ts`).
- **Affondi e ponte glutei con la telecamera** (oltre a piegamenti, squat, addominali, plank): soglie in
  `src/exercises/config.ts`, punti in [GAME.md](GAME.md). Nella scheda ci sono anche molte varianti senza conteggio.
- **Sfide tra amici** (Classifica → Sfide): scegli esercizio (o "tutti", a punti), durata (3/7/14 giorni) e amici; vince chi fa
  di più nel periodo. I punteggi derivano dagli allenamenti già verificati dal database.
- **Pasti**: dopo la foto o a mano, "Di nuovo?" rimette in un tocco i pasti recenti e i preferiti (★); il grafico mostra le
  calorie degli ultimi 7 giorni.
- **I miei dati** (Profilo): si scaricano in un file e si può cancellare l'account con tutti i dati (si conferma scrivendo il
  nome utente).
- **Promemoria**: nella scheda, "Aggiungi al calendario" scarica un file `.ics` con un evento ripetuto nei giorni della scheda e un
  avviso 15 minuti prima (funziona su Android e iPhone senza notifiche push, che richiederebbero un server dedicato). In Home una
  scheda ricorda cosa c'è in programma oggi.

## Come vengono contati gli esercizi

Sotto il video, la riga "Gomito 128° · Corpo 5° dritto" mostra gli angoli in tempo reale:
è il modo più rapido per capire quale soglia regolare. Dopo aver modificato
`src/exercises/config.ts` basta ricaricare la pagina. `smoothing.tauMs` regola quanto viene
"lisciato" il tremolio (più alto = più stabile ma più in ritardo). Scegli l'esercizio dal
selettore della schermata Allenamento: cambiando esercizio compaiono le istruzioni per il telefono.

Piegamenti, squat e addominali contano **ripetizioni** (su → giù → su): una ripetizione è
**valida** solo se tutte le condizioni sono rispettate, altrimenti è **scartata** e l'app mostra il motivo.

| Esercizio | Telefono | Condizione | Soglia (in `config.ts`) | Messaggio se manca |
| --- | --- | --- | --- | --- |
| Piegamenti | di fianco | gomito in basso | `PUSHUP_CONFIG.elbow.depthMax` = 100° | Non sei sceso abbastanza |
| | | braccia estese in alto | `elbow.upMin` = 160° | Non hai esteso le braccia |
| | | schiena in linea | `body.maxSagDeg` = 20° | Schiena troppo inarcata |
| | | bacino non troppo alto | `body.maxPikeDeg` = 25° | Bacino troppo alto |
| Squat | di fronte | ginocchio in basso | `SQUAT_CONFIG.knee.depthMax` = 100° | Non sei sceso abbastanza |
| | | di nuovo in piedi | `knee.upMin` = 160° | Non sei tornato in piedi |
| | | ginocchia non verso l'interno | `form.maxKneeIn` = 0,25 | Le ginocchia cedono verso l'interno |
| Addominali | di fianco | busto sollevato | `SITUP_CONFIG.torso.liftMin` = 40° | Non ti sei sollevato abbastanza |
| | | di nuovo giù | `torso.restMax` = 15° | Non sei tornato giù |

Il **plank** non conta ripetizioni ma secondi: il cronometro parte dopo 1 s con il corpo in linea
(spalla-anca-caviglia) e **si ferma** se il bacino cala (`body.maxSagDeg` = 15°) o sale
(`body.maxPikeDeg` = 20°) per più di `timer.graceMs` (0,6 s). Con `timer.penaltySec` > 0 ogni
cedimento toglie anche qualche secondo dal totale (di default 0: il cronometro si limita a fermarsi).

Note utili: nello squat con il telefono di fianco la profondità si conta ma le ginocchia non si
possono controllare. Gli esercizi a terra funzionano meglio con il telefono in orizzontale
(la PWA non blocca l'orientamento).

## Test

```powershell
npm test
```

Verificano macchina a stati, cronometro e rilevatori con sequenze di angoli e pose simulate
(ripetizioni valide e scartate, tremolio, persona che sparisce, soglie al limite...). Le soglie
usate nei test sono fisse (`simulate.ts`), quindi regolare `config.ts` non li rompe.

I test del database (`supabase/tests/`) eseguono lo **schema SQL reale** su un Postgres locale (PGlite) che
imita Supabase, e provano anche a barare: scrivere punti a mano, leggere dati altrui, chiamare funzioni
interne, ecc. Non servono né account né rete.

## Cambiare i colori

Modifica solo [src/theme.ts](src/theme.ts). I valori diventano variabili CSS
(`--bg`, `--accent`, ...) e alimentano anche manifest e barra del browser.
Le icone in `public/icons/` sono immagini PNG: se cambi molto i colori vanno rifatte.
