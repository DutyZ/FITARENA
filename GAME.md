# FitArena — Regole di gioco

> **Questo file è la fonte delle regole.** Le tabelle qui sotto vengono trasformate in SQL e
> caricate nel database: i punti, i livelli e i badge li calcola Supabase, mai l'app.
>
> **Per cambiare una regola:** modifica le tabelle qui sotto, poi
>
> ```powershell
> npm run game:sql
> ```
>
> e incolla il contenuto di `supabase/game_rules.sql` nell'SQL Editor di Supabase (Run).
> Non toccare le intestazioni delle tabelle (servono allo script). Le regole nuove valgono per gli
> allenamenti salvati da quel momento: i punti già assegnati non cambiano.

## Esercizi

Il riconoscimento (angoli, soglie, messaggi d'errore) è descritto nel [README](README.md) e si regola in
[`src/exercises/config.ts`](src/exercises/config.ts). In sintesi, una ripetizione conta come **valida**
solo se rispetta tutte le condizioni dell'esercizio; altrimenti è **scartata** e non dà punti.

| Esercizio | Valida se… |
| --- | --- |
| Piegamenti | il gomito scende sotto ~100°, le braccia si estendono in alto (~160°), il corpo resta in linea |
| Squat | il ginocchio scende sotto ~100° e le ginocchia non collassano verso l'interno |
| Addominali | il busto si solleva oltre ~40° da terra e poi torna giù |
| Affondi | il ginocchio davanti scende sotto ~105° e poi la gamba si stende (~160°); ogni discesa è una ripetizione, con qualunque gamba |
| Ponte glutei | l'anca sale fino a ~165° (corpo in linea retta) e poi torna giù (sotto ~135°) |
| Plank | non conta ripetizioni ma **secondi**: il tempo corre solo con il corpo in linea |

## Punteggi

Un allenamento vale i punti qui sotto. Il calcolo lo fa il database al momento del salvataggio.

| Esercizio | Id | Tipo | Punti per ripetizione valida | Secondi per 1 punto |
| --- | --- | --- | --- | --- |
| Piegamenti | pushup | reps | 1 | – |
| Squat | squat | reps | 1 | – |
| Addominali | situp | reps | 1 | – |
| Plank | plank | hold | – | 5 |
| Affondi | lunge | reps | 1 | – |
| Ponte glutei | bridge | reps | 1 | – |

- Ripetizioni scartate: 0 punti (ma vengono registrate: "12 fatti, 10 validi").
- Plank: 1 punto ogni 5 secondi interi (12 s → 2 punti).
- `Tipo`: `reps` = si contano ripetizioni, `hold` = si contano secondi.

## Livelli

Il livello dipende dal totale dei punti di sempre.

| Livello | Nome | Punti minimi |
| --- | --- | --- |
| 1 | Rookie | 0 |
| 2 | Sprint | 50 |
| 3 | Atleta | 150 |
| 4 | Guerriero | 350 |
| 5 | Gladiatore | 700 |
| 6 | Campione | 1200 |
| 7 | Fuoriclasse | 2000 |
| 8 | Leggenda | 3200 |
| 9 | Titano | 5000 |
| 10 | Mito | 8000 |

## Badge

Si assegnano da soli al salvataggio di un allenamento, appena la soglia viene raggiunta.

`Metrica` può essere: `workouts` (allenamenti salvati), `valid_reps` (ripetizioni valide totali),
`points` (punti totali), `plank_seconds` (record in un solo plank), `streak` (giorni consecutivi,
il record), `clean_reps` (ripetizioni valide in un allenamento senza nessuno scarto), `exercises`
(esercizi diversi provati).

| Id | Icona | Nome | Descrizione | Metrica | Soglia |
| --- | --- | --- | --- | --- | --- |
| first_workout | 🎯 | Primo passo | Hai salvato il tuo primo allenamento | workouts | 1 |
| workouts_10 | 💪 | Costante | 10 allenamenti salvati | workouts | 10 |
| workouts_50 | 🔥 | Instancabile | 50 allenamenti salvati | workouts | 50 |
| reps_100 | 💯 | Centurione | 100 ripetizioni valide in totale | valid_reps | 100 |
| reps_500 | 🏅 | Cinquecento | 500 ripetizioni valide in totale | valid_reps | 500 |
| reps_1000 | 🏆 | Mille! | 1000 ripetizioni valide in totale | valid_reps | 1000 |
| plank_60 | ⏱️ | Un minuto di ferro | Un plank da 60 secondi | plank_seconds | 60 |
| plank_180 | 🧱 | Muro | Un plank da 3 minuti | plank_seconds | 180 |
| plank_300 | 🗿 | Roccia | Un plank da 5 minuti | plank_seconds | 300 |
| streak_3 | 🔥 | Tre di fila | Ti alleni 3 giorni consecutivi | streak | 3 |
| streak_7 | 📅 | Settimana perfetta | Ti alleni 7 giorni consecutivi | streak | 7 |
| streak_30 | 🌋 | Mese di fuoco | Ti alleni 30 giorni consecutivi | streak | 30 |
| clean_10 | ✨ | Pulito | 10 ripetizioni valide senza nemmeno uno scarto | clean_reps | 10 |
| clean_25 | 💎 | Impeccabile | 25 ripetizioni valide senza nemmeno uno scarto | clean_reps | 25 |
| all_rounder | 🧩 | Completo | Hai provato 4 esercizi diversi | exercises | 4 |
| all_rounder_6 | 🏵️ | Atleta completo | Hai provato tutti e 6 gli esercizi | exercises | 6 |
| points_1000 | ⭐ | Mille punti | Hai raggiunto 1000 punti | points | 1000 |

## Classifiche

Si confrontano **te e i tuoi amici** (richiesta e accettazione, per nome utente). Tre classifiche:
**settimanale** (lunedì-domenica), **mensile** (mese di calendario) e **storica** (da sempre).
Si ordina per punti; a parità, per ripetizioni valide.

**Serie giornaliera (streak)**: giorni consecutivi con almeno un allenamento che ha dato punti. La serie
resta viva finché non salti un giorno intero: se oggi non ti sei ancora allenato, conta quella di ieri.

Impostazioni generali (giorni, settimane e mesi si calcolano nel fuso orario indicato; i limiti
servono a scartare salvataggi assurdi):

| Impostazione | Valore | Note |
| --- | --- | --- |
| app_timezone | Europe/Rome | Fuso orario per giorni, settimane e mesi |
| streak_min_points | 1 | Punti minimi di un allenamento perché il giorno conti per la serie |
| max_reps_per_workout | 500 | Massimo di ripetizioni (valide o scartate) in un solo salvataggio |
| max_workout_seconds | 14400 | Durata massima di una sessione a ripetizioni (4 ore) |
| max_plank_seconds | 3600 | Durata massima di un plank (1 ora) |
| max_workouts_per_hour | 30 | Massimo di salvataggi per utente in un'ora |
| manual_points_percent | 50 | Allenamenti a mano (telecamera spenta): percentuale dei punti normali |
| manual_daily_points_cap | 60 | Allenamenti a mano: massimo di punti al giorno |

## Recap

A fine settimana e a fine mese l'app mostra un riepilogo del periodo appena concluso:

- **vincitore** tra gli amici (e podio);
- **miglior esercizio** (quello che ti ha dato più punti) e quello del vincitore;
- **i tuoi progressi**: punti, ripetizioni valide, giorni attivi, confronto con il periodo precedente.

Si può guardare anche il recap del periodo in corso.
