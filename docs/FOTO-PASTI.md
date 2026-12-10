# Guida: attivare le calorie dalla foto del piatto

Nella sezione **Piano → Pasti** puoi fotografare un piatto: l'app ti dice cosa vede (es. "Risotto allo zafferano,
circa 320 g, 520 kcal") e chiede **"È questo che hai mangiato?"**. Se rispondi di no, scrivi cosa non torna
(*"è risotto al formaggio"*, *"la porzione era più piccola"*) e ricalcola.

Per guardare le foto serve un'intelligenza artificiale che vede le immagini: usiamo **Gemini** (Google), che ha un
**piano gratuito**. Non gira sul telefono, quindi servono **una chiave gratuita di Google** e una piccola funzione su
Supabase. Senza questi passi tutto il resto del Piano funziona; solo il pulsante "Scatta una foto" risponde
*"L'analisi delle foto non è ancora attivata"*, e puoi sempre scrivere i pasti a mano.

## Anche a parole: "scrivi cosa hai mangiato"

Non hai voglia di fare la foto? In **Piano → Pasti → Scrivi cosa hai mangiato** descrivi il pasto come lo diresti a un amico
(*"un panino con salame, mozzarella e insalata"*). L'IA stima ingredienti, grammi e calorie; se non scrivi le quantità assume
porzioni normali e lo dice (con una fiducia più bassa). Poi si procede come con la foto: **"È questo che hai mangiato?"** →
salva, oppure correggi (*"il salame era piccante e le mozzarelle erano due"*) e ricalcola. Usa la stessa funzione, la stessa
chiave e gli stessi limiti (20 richieste all'ora, 60 al giorno). Il testo che scrivi viene inviato a Google come la foto.
Per provarlo dal computer: `npm run try:meal -- "un panino con salame, mozzarella e insalata"`.

**Dopo aver cambiato questa funzione va ripubblicata**: `npx supabase functions deploy analyze-meal --use-api`.

## Come funziona (e la privacy)

```
telefono → riduce la foto (~100 KB) → funzione Supabase "analyze-meal" → Gemini → stima → telefono
```

- La **chiave di Gemini sta solo su Supabase** (come segreto del server): non finisce mai nell'app né in GitHub.
- **Noi non salviamo la foto**: si salvano solo nome, grammi e calorie del pasto.
- ⚠️ **Sul piano gratuito Google può usare le foto inviate per migliorare i suoi servizi**, e le condizioni dicono che
  persone possono leggerle; chiedono anche di non inviare dati personali. Quindi: **fotografa solo il piatto**, senza
  persone, volti, documenti o scritte personali. L'app lo ricorda sotto il pulsante. Se non ti va bene, esiste il piano
  a pagamento (Google dichiara che lì non usa i contenuti per migliorare i prodotti): vedi "Se vuoi più privacy".
- Le condizioni di Google per il piano gratuito parlano di uso "professionale", non "da consumatore". Per un gruppo di
  amici è una zona grigia: per un'app pubblica con tanti utenti passa al piano a pagamento.
- I dati dei pasti, il peso e l'obiettivo sono **privati**: gli amici non li vedono mai, nemmeno in classifica.
- Ogni utente può analizzare al massimo **20 foto all'ora e 60 al giorno** (limiti nella tabella `game_settings`:
  `max_ai_requests_per_hour`, `max_ai_requests_per_day`). Il piano gratuito di Google ha anche limiti suoi,
  che si vedono in AI Studio.

## Passo per passo

### 1. Aggiorna il database (una volta)

La parte "corpo, peso e pasti" è già dentro `supabase/setup.sql`. Se avevi installato il database prima di questa
funzione, **incolla di nuovo tutto `setup.sql`** nell'SQL Editor di Supabase e premi Run: si può rieseguire senza
perdere niente. Poi nel Table Editor vedrai anche `body_profiles`, `weight_log`, `meals` e `ai_requests`.

### 2. Crea la chiave di Gemini (gratis)

1. Vai su <https://aistudio.google.com/apikey> e accedi con un account Google. La prima volta accetta le condizioni.
2. Premi **Create API key** (se ti chiede un progetto, usa quello creato in automatico) e **copia la chiave**.
3. Non incollarla in chat, in GitHub o nel file `.env`.

### 3. (Consigliato) Provala dal tuo computer

Prima di pubblicare, controlla che chiave e modello funzionino. Scegli una foto di un piatto e, in PowerShell,
nella cartella del progetto:

```powershell
$env:GEMINI_API_KEY = "LA_TUA_CHIAVE"
```

```powershell
npm run try:meal -- C:\percorso\foto.jpg
```

Deve stampare nome, grammi e calorie. Per provare la correzione aggiungi una frase:
`npm run try:meal -- C:\percorso\foto.jpg "è risotto al formaggio"`. Se dà errore, il messaggio dice cosa non va
(chiave, modello, limiti). La chiave resta solo in quella finestra di PowerShell.

### 4. Salvala su Supabase come segreto

Dashboard Supabase → **Edge Functions → Secrets** (o *Project Settings → Edge Functions → Secrets*) →
**Add new secret**: nome `GEMINI_API_KEY`, valore la chiave → **Save**.

### 5. Pubblica la funzione

Nel terminale, nella cartella del progetto (la prima volta il browser ti chiede di accedere a Supabase):

```powershell
npx supabase login
```

```powershell
npx supabase link --project-ref IL_TUO_CODICE
```

`IL_TUO_CODICE` è la parte dell'indirizzo del progetto prima di `.supabase.co`
(es. `https://abcdefghijklmnopqrst.supabase.co` → `abcdefghijklmnopqrst`). Poi:

```powershell
npx supabase functions deploy analyze-meal --use-api
```

Non serve Docker.

### 6. (Facoltativo) Scegliere il modello

Il modello predefinito è `gemini-4-hydrogen` (gratuito, legge le immagini). Se il nome cambia o vuoi un modello più
leggero, aggiungi il segreto `GEMINI_MODEL` (es. `gemini-3.5-flash-lite`) e, per provarlo da PC, imposta anche
`$env:GEMINI_MODEL`. I modelli e i prezzi si vedono su <https://aistudio.google.com/docs/pricing>.
Dopo aver cambiato un segreto non serve ripubblicare.

### 7. Prova nell'app

Apri l'app → **Piano → Pasti → Scatta una foto**. Dopo qualche secondo compare la stima. Se compare un errore:

| Messaggio | Cosa fare |
| --- | --- |
| "L'analisi delle foto non è ancora attivata" | La funzione non è pubblicata (passo 5), manca il segreto `GEMINI_API_KEY` (passo 4) o la chiave non è valida. |
| "Il servizio è molto richiesto" | Hai raggiunto i limiti gratuiti di Google (al minuto o al giorno): riprova dopo. |
| "Hai analizzato troppe foto in poco tempo" | Limite di FitArena (20/ora, 60/giorno): aspetta, o alzalo in `game_settings`. |
| "Nella foto non vedo del cibo" | Inquadra meglio il piatto, dall'alto e con luce. |
| "Non sono riuscito ad analizzare la foto" | Riprova; se continua guarda i log (sotto): spesso è il nome del modello. |

Per vedere gli errori veri: Dashboard Supabase → **Edge Functions → analyze-meal → Logs**.

## Se vuoi più privacy

In Google AI Studio puoi collegare la fatturazione al progetto della chiave (piano a pagamento). Secondo le condizioni
di Google, sul piano a pagamento le foto non vengono usate per migliorare i prodotti. Il costo per foto è di frazioni di
centesimo; imposta un limite di spesa nella console di Google Cloud.

## Quanto è precisa

È una **stima**: da una foto non si può sapere quanto olio c'è nel piatto né il peso esatto. Di solito sbaglia
del 15-30%, di più sui piatti misti o coperti da salse. Per questo c'è la conferma e la correzione: se sai che
la porzione era di 200 g, scrivilo. Per tenere il conto delle calorie va benissimo; non è uno strumento medico.

## Per chi sviluppa

- La funzione è in `supabase/functions/analyze-meal/index.ts`; la parte testabile (richiesta a Gemini, lettura della
  risposta, errori, istruzioni, controlli e correzione dei numeri) è in `supabase/functions/_shared/` (`gemini.ts`,
  `meal.ts`), provata da `supabase/tests/gemini.test.ts` e `meal.test.ts`.
- Usa l'API "Interactions" di Google (`POST /v1beta/interactions`, chiave nell'intestazione `x-goog-api-key`), con testo +
  immagine in `input`, `response_format` con lo schema JSON e `generation_config.thinking_level = "low"`.
  Se Google cambia l'API, si aggiusta solo `gemini.ts`.
- L'app riduce la foto a 1024 px (JPEG) in `src/meal/image.ts` prima di inviarla.
- La funzione rende interi e limita ogni numero ai valori accettati dal database; se il totale non torna con gli
  ingredienti usa la somma.
