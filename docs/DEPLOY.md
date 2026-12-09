# Guida: pubblicare FitArena su Vercel

Tempo: circa 20 minuti. Prerequisiti: il progetto Supabase già creato ([docs/SUPABASE.md](SUPABASE.md)), un account
GitHub e un account Vercel (il piano gratuito "Hobby" basta; è pensato per uso personale e non commerciale).

Vercel pubblica l'app su un indirizzo **HTTPS**, che serve per due cose: la **telecamera** (i browser la permettono
solo su HTTPS) e l'**installazione come app** (PWA).

---

## 0. Prima di iniziare: controllo locale

```powershell
npm run verify
```

Esegue in sequenza: allineamento delle regole di gioco, TypeScript, lint, tutti i test, la build e il controllo
dell'app installabile. Se è tutto verde, puoi pubblicare. (Su Vercel la build parte da sola: questo controllo è per
accorgerti dei problemi prima.)

## 1. Metti il codice su GitHub

Il progetto non è ancora un repository git. Dalla cartella del progetto:

```powershell
git init
git add .
git status
```

**Guarda l'elenco di `git status`**: non devono comparire `.env`, `node_modules`, `dist` e `public/mediapipe`
(sono già esclusi da `.gitignore`). Devono invece esserci `public/models/pose_landmarker_lite.task` (il modello,
5,6 MB) e `vercel.json`. Controllo rapido:

```powershell
git ls-files public/models vercel.json
```

Poi:

```powershell
git commit -m "FitArena"
```

Su <https://github.com/new> crea un repository **vuoto** (anche privato va bene, senza README), poi collega e invia
(sostituisci l'indirizzo con il tuo):

```powershell
git remote add origin https://github.com/TUO-UTENTE/fitarena.git
git branch -M main
git push -u origin main
```

> I file wasm di MediaPipe (`public/mediapipe`, 30 MB) **non vanno su GitHub**: li ricrea da solo `npm install`
> (script `postinstall`), anche su Vercel.

## 2. Crea il progetto su Vercel

1. Vai su <https://vercel.com> → accedi con GitHub.
2. **Add New… → Project** → seleziona il repository `fitarena` (se non lo vedi, autorizza Vercel ad accedervi).
3. Vercel riconosce **Vite** da solo. Lascia i valori proposti (sono gli stessi di `vercel.json`):
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: quello predefinito.
4. **Prima di premere Deploy**, apri **Environment Variables** e aggiungi le due variabili:

| Nome | Valore | Dove lo trovi |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://xxxxxxxx.supabase.co` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | la chiave `anon` / *publishable* | Supabase → Project Settings → API |

   - Lascia selezionati tutti gli ambienti (**Production**, **Preview**, **Development**).
   - ⚠️ **Mai** la chiave `service_role` / *secret*.
   - Sono le stesse due del tuo `.env` locale. Non servono altre variabili.
5. **Deploy**. Dopo uno o due minuti ottieni un indirizzo tipo `https://fitarena-xxxx.vercel.app`.

> **Importante:** le variabili `VITE_…` vengono "cucite" nel codice **durante la build**. Se le cambi (o le aggiungi
> dopo) devi rifare il deploy: *Deployments → ⋯ → Redeploy*. Se dimentichi le variabili, l'app online mostra la
> schermata "Manca la configurazione di Supabase".

## 3. Dì a Supabase qual è l'indirizzo dell'app

Nel progetto Supabase: **Authentication → URL Configuration**.

- **Site URL**: l'indirizzo di produzione, es. `https://fitarena-xxxx.vercel.app`
- **Redirect URLs**: aggiungi `https://fitarena-xxxx.vercel.app/**` e, per le anteprime di Vercel,
  `https://*-TUO-TEAM.vercel.app/**` (il nome del team lo vedi nei link delle anteprime).

Serve soprattutto se hai attivo "Confirm email": il link nell'email porta a quell'indirizzo. Con la conferma email
disattivata non cambia nulla, ma conviene farlo comunque.

## 4. Provala dal telefono

1. Apri l'indirizzo su telefono, registrati e fai un allenamento di prova: la telecamera funziona perché è HTTPS.
2. **Installa l'app**:
   - **Android (Chrome)**: menu ⋮ → **Installa app** (o **Aggiungi a schermata Home**);
   - **iPhone (Safari)**: tasto Condividi → **Aggiungi alla schermata Home**.
3. La prima apertura scarica il motore di riconoscimento (circa 30 MB); poi resta salvato sul telefono e l'app si
   apre molto più velocemente, anche senza rete (per **salvare** gli allenamenti serve comunque la connessione).

Per controllare l'installabilità da computer: apri il sito in Chrome → `F12` → scheda **Application** →
**Manifest** (nome, icone, "Installability") e **Service workers** (deve risultare *activated*).

## 5. Aggiornare l'app

- **Codice**: `git add . ; git commit -m "..." ; git push` → Vercel pubblica da solo. L'app installata si aggiorna
  alla successiva apertura (è un aggiornamento automatico).
- **Regole del gioco** (punti, livelli, badge): non servono deploy. Modifica [GAME.md](../GAME.md), `npm run game:sql`
  e incolla `supabase/game_rules.sql` nell'SQL Editor di Supabase.
- **Variabili d'ambiente**: cambiale su Vercel → *Settings → Environment Variables* e poi **Redeploy**.
- **Logo**: sostituisci `src/assets/logo.svg`, esegui `npm run icons` (rigenera icone e favicon), poi commit e push.

## 6. Alternativa senza GitHub: Vercel da terminale

```powershell
npm install -g vercel
vercel login
vercel
```

Rispondi alle domande (progetto nuovo, cartella `.`). Poi aggiungi le variabili e pubblica in produzione:

```powershell
vercel env add VITE_SUPABASE_URL
vercel env add VITE_SUPABASE_ANON_KEY
vercel --prod
```

(Ti chiede il valore e gli ambienti. Il file `.env` locale **non** viene caricato: per questo servono i comandi
`vercel env add`.)

## 7. Dominio personalizzato (facoltativo)

Vercel → progetto → **Settings → Domains** → aggiungi il tuo dominio e segui le istruzioni DNS. Poi aggiorna *Site
URL* e *Redirect URLs* su Supabase (passo 3).

## 8. Problemi comuni

| Sintomo | Causa e rimedio |
| --- | --- |
| Online vedo "Manca la configurazione di Supabase" | Variabili mancanti o aggiunte dopo il deploy: controlla i nomi (esattamente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`) e fai **Redeploy**. |
| La build su Vercel fallisce con un errore TypeScript | Lancia `npm run verify` in locale: mostra lo stesso errore. |
| "Failed to load the model" / riconoscimento che non parte | Manca `public/models/pose_landmarker_lite.task` nel repository (`git ls-files public/models`). |
| La telecamera non si apre | Serve HTTPS (su Vercel c'è) e il permesso del browser: tocca il lucchetto accanto all'indirizzo → Fotocamera → Consenti. |
| Registrazione: il link nell'email non funziona | Redirect URLs non aggiornati su Supabase (passo 3), oppure disattiva "Confirm email". |
| L'app installata mostra una versione vecchia | Chiudila del tutto e riaprila (si aggiorna all'avvio), oppure svuota i dati del sito. |
| Dopo giorni di inattività il login non funziona | I progetti Supabase gratuiti vanno in pausa dopo circa una settimana senza attività: riattivali dalla dashboard. |

## 9. Sicurezza in due righe

- Nell'app (e quindi nel browser di tutti) c'è solo la chiave `anon`: è fatta per essere pubblica. A proteggere i dati
  sono le policy del database ([docs/SUPABASE.md](SUPABASE.md), passo 7).
- Non mettere mai su Vercel o su GitHub la chiave `service_role` né la password del database.
- `vercel.json` aggiunge intestazioni di sicurezza (nosniff, no-iframe, permessi limitati alla sola telecamera).
  Una *Content-Security-Policy* più severa è possibile, ma va provata con calma perché il riconoscimento usa WebAssembly.
