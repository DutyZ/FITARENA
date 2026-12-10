# Guida: creare il progetto Supabase per FitArena

Tempo: circa 15 minuti. Costo: il piano gratuito basta. Non serve installare nulla oltre a quello che hai già.

Alla fine avrai: un database con tabelle, regole di sicurezza e funzioni già pronte, e due chiavi
da copiare in un file `.env` (che **non va mai committato**: è già escluso da git).

---

## 1. Crea l'account e il progetto

1. Vai su <https://supabase.com> e registrati (puoi usare GitHub o l'email).
2. **New project** (se ti chiede un'organizzazione, creane una: il nome non conta).
3. Compila:
   - **Name**: `fitarena` (o come vuoi);
   - **Database password**: genera una password e **salvala in un gestore di password**. Per FitArena non
     serve mai incollarla nell'app, ma ti servirebbe per accessi diretti al database;
   - **Region**: una europea (es. Frankfurt) per essere vicino ai tuoi amici;
   - piano **Free**.
4. **Create new project** e aspetta uno o due minuti, finché la dashboard non è pronta.

## 2. Installa tutto il database (un solo incolla)

1. Nel menu a sinistra apri **SQL Editor** → **New query**.
2. Apri il file [`supabase/setup.sql`](../supabase/setup.sql) di questo progetto, copia **tutto** il contenuto
   (`Ctrl+A`, `Ctrl+C`), incollalo nell'editor e premi **Run**.
3. In basso deve comparire una tabella con una sola riga:

   | esercizi | livelli | badge | impostazioni | esito |
   | --- | --- | --- | --- | --- |
   | 6 | 10 | 17 | 6 | tutto pronto: ora puoi usare l'app |

   Se vedi questa riga, tabelle, regole di sicurezza, funzioni, punteggi, livelli e badge sono installati. Niente altro da fare qui.

> **Hai già installato il database in passato?** Quando l'app riceve nuove funzioni (es. Piano e pasti) basta
> incollare di nuovo **tutto** `setup.sql` e premere Run: non cancella i dati esistenti.

Il file si può rieseguire senza problemi. Contiene sei cose generate in automatico: lo schema
([`schema.sql`](../supabase/schema.sql)), i dati personali di corpo e pasti ([`fitness.sql`](../supabase/fitness.sql)), i punti costanza ([`wellness.sql`](../supabase/wellness.sql)), i link d'invito ([`invites.sql`](../supabase/invites.sql)), le sfide tra amici ([`challenges.sql`](../supabase/challenges.sql)) e le regole del gioco di [GAME.md](../GAME.md)
([`game_rules.sql`](../supabase/game_rules.sql)). Se cambi le regole non devi reinstallare tutto: vedi il passo 6.

**Controllo (facoltativo):** in **Table Editor** devi vedere le tabelle `profiles`, `friendships`, `workouts`,
`user_badges`, `exercise_rules`, `levels`, `badges`, `game_settings`, tutte con l'etichetta **RLS enabled**.

> Se compare un errore rosso, copia il messaggio e la riga indicata: di solito basta rilanciare lo stesso file
> (non lascia niente a metà che dia fastidio). Non modificare il file a mano.

## 3. Impostazioni di accesso (Authentication)

Menu **Authentication**:

- **Providers → Email**: deve essere attivo (lo è di default).
- **Confirm email** (si trova tra le impostazioni del provider Email, a volte sotto *Sign In / Providers*):
  - **Durante i test conviene disattivarlo**: il piano gratuito limita molto le email di conferma e
    potresti ritrovarti bloccato dopo due o tre registrazioni.
  - Se lo lasci attivo, dopo la registrazione l'app dice "controlla la tua email" e l'utente deve
    cliccare il link prima di poter entrare.
- **URL Configuration**:
  - **Site URL**: `http://localhost:5173` mentre sviluppi (poi l'indirizzo reale dell'app);
  - **Redirect URLs**: aggiungi `http://localhost:5173/**` e, se provi dal telefono con `npm run dev:phone`,
    anche `https://192.168.x.x:5173/**` (il tuo indirizzo di rete).
  - Servono al link di **"password dimenticata"**: l'email porta alla pagina indicata in *Site URL*. Se resta
    `http://localhost:3000`, chi clicca il link finisce su una pagina che non esiste. Quando l'app è online metti
    come **Site URL** il suo indirizzo (es. `https://fitarena-seven.vercel.app`) e aggiungi
    `https://fitarena-seven.vercel.app/**` tra i **Redirect URLs**.
  - Vale anche per il link di conferma email, se lo lasci attivo.
- Con **Confirm email** spento chi si registra entra subito, ma può usare anche email sbagliate o false: se
  sbaglia l'indirizzo non potrà recuperare la password. Se condividi l'app con tanti sconosciuti, attiva il captcha
  in **Attack Protection**.

## 4. Copia le due chiavi nel file `.env`

1. **Project Settings** (icona ingranaggio) → **API** (nelle versioni recenti: **API Keys**).
2. Ti servono due valori:
   - **Project URL**, tipo `https://abcdefghij.supabase.co`;
   - la chiave **`anon`** (public) — nelle dashboard più recenti si chiama **Publishable key**.
3. Nella cartella del progetto crea il file `.env` copiando l'esempio:

   ```powershell
   Copy-Item .env.example .env
   ```

4. Apri `.env` e sostituisci i due valori:

   ```
   VITE_SUPABASE_URL=https://abcdefghij.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...   (la chiave anon / publishable)
   ```

5. **Riavvia il server** (`Ctrl+C`, poi `npm run dev`): Vite legge `.env` solo all'avvio.

> ⚠️ **Mai** la chiave `service_role` (o "secret key"): ha poteri totali e scavalca tutte le regole di
> sicurezza. Nell'app va **solo** la chiave `anon`/publishable. Quella chiave finisce comunque nel codice che
> arriva al browser: per questo la sicurezza non dipende dal tenerla nascosta, ma dalle policy del database
> (che avete già, dal passo 2). Il file `.env` resta comunque fuori da git.

## 5. Prova che funzioni

1. `npm run dev` e apri <http://localhost:5173>: invece della schermata di configurazione vedi **Accedi / Registrati**.
2. Registra un utente (email, password di almeno 6 caratteri, nome utente di 3-20 lettere, numeri o `_`).
3. Per provare la classifica tra amici serve un secondo utente: usa una **finestra anonima** (o un altro browser)
   e registra un secondo account. Poi, da **Classifica → Amici**, invia la richiesta di amicizia usando
   il nome utente e accettala dall'altro account.
4. Dalla schermata **Allenamento** fai (o simula) qualche ripetizione e premi **Salva allenamento**: i punti
   compaiono in classifica.

Dove guardare se qualcosa non va: dashboard → **Logs** (Postgres / API) e **Table Editor**.

## 6. Cambiare le regole del gioco

Le regole sono in [GAME.md](../GAME.md). Dopo averle modificate:

```powershell
npm run game:sql
```

poi incolla `supabase/game_rules.sql` (solo le regole) oppure di nuovo `supabase/setup.sql` nell'SQL Editor e premi **Run**. Valgono per i salvataggi da quel momento.
(Il comando `npm run game:check` controlla se il file SQL è allineato a GAME.md.)

## 7. Come è protetto il punteggio (e cosa no)

Cosa **impedisce** di barare con il punteggio:

- Gli utenti **non possono scrivere** nelle tabelle (né inserire, né modificare, né cancellare): non esistono
  policy di scrittura e i permessi sono revocati. Il solo modo di salvare un allenamento è la funzione
  `submit_workout`, che **calcola i punti da sola** con le regole del database: l'app non può inviare un
  punteggio.
- Ognuno legge solo i propri allenamenti. Classifica e recap passano da funzioni che restituiscono solo totali e
  solo per te e i tuoi amici accettati.
- Le regole (punti, livelli, badge) si possono leggere ma non cambiare.
- La funzione rifiuta valori assurdi: massimo 500 ripetizioni per salvataggio, massimo 1 ora di plank, massimo
  30 salvataggi all'ora (limiti modificabili in GAME.md).

Cosa **non** può garantire, e va saputo: le ripetizioni vengono contate **sul telefono** (il video non esce mai
dal dispositivo, per scelta). Un utente esperto che manomette l'app potrebbe quindi dichiarare ripetizioni mai
fatte, restando dentro ai limiti sopra. Il database impedisce di scrivere direttamente i punti, ma non può
verificare le ripetizioni. Va bene tra amici; se in futuro servisse di più, si possono aggiungere tetti
giornalieri ai punti o controlli sulla coerenza tra durata e ripetizioni.

## 8. Problemi comuni

| Sintomo | Causa e rimedio |
| --- | --- |
| L'app mostra "Configura Supabase" | Manca `.env` o hai dimenticato di riavviare `npm run dev`. |
| "Invalid API key" / errori 401 | Chiave sbagliata o troncata: ricopiala per intero (è lunga). |
| Registrazione: "Database error saving new user" | Il nome utente non rispetta le regole (3-20 caratteri tra lettere, numeri e `_`) o è già preso. |
| "permission denied for function …" | L'installazione non è stata eseguita per intero. Rilancia `supabase/setup.sql`. |
| Salvataggio: "rate_limited" | Più di 30 salvataggi in un'ora (limite in GAME.md). |
| "email rate limit exceeded" | Limite del piano gratuito sulle email: disattiva *Confirm email* (passo 3). |
| Le classifiche sono vuote | Avete accettato l'amicizia? (le richieste in sospeso non contano) |
