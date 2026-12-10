-- ════════════════════════════════════════════════════════════════════
-- FILE GENERATO da GAME.md con `npm run game:sql`: NON modificarlo a mano.
-- Esegui: Dashboard Supabase → SQL Editor → incolla → Run (si può rieseguire).
-- ════════════════════════════════════════════════════════════════════
begin;

insert into public.exercise_rules (exercise, label, kind, points_per_valid_rep, seconds_per_point) values
  ('pushup', 'Piegamenti', 'reps', 1, null),
  ('squat', 'Squat', 'reps', 1, null),
  ('situp', 'Addominali', 'reps', 1, null),
  ('plank', 'Plank', 'hold', 0, 5),
  ('lunge', 'Affondi', 'reps', 1, null),
  ('bridge', 'Ponte glutei', 'reps', 1, null)
on conflict (exercise) do update set label = excluded.label, kind = excluded.kind,
  points_per_valid_rep = excluded.points_per_valid_rep, seconds_per_point = excluded.seconds_per_point;

delete from public.levels;
insert into public.levels (level, name, min_points) values
  (1, 'Rookie', 0),
  (2, 'Sprint', 50),
  (3, 'Atleta', 150),
  (4, 'Guerriero', 350),
  (5, 'Gladiatore', 700),
  (6, 'Campione', 1200),
  (7, 'Fuoriclasse', 2000),
  (8, 'Leggenda', 3200),
  (9, 'Titano', 5000),
  (10, 'Mito', 8000);

insert into public.badges (code, name, description, icon, metric, threshold, sort) values
  ('first_workout', 'Primo passo', 'Hai salvato il tuo primo allenamento', '🎯', 'workouts', 1, 1),
  ('workouts_10', 'Costante', '10 allenamenti salvati', '💪', 'workouts', 10, 2),
  ('workouts_50', 'Instancabile', '50 allenamenti salvati', '🔥', 'workouts', 50, 3),
  ('reps_100', 'Centurione', '100 ripetizioni valide in totale', '💯', 'valid_reps', 100, 4),
  ('reps_500', 'Cinquecento', '500 ripetizioni valide in totale', '🏅', 'valid_reps', 500, 5),
  ('reps_1000', 'Mille!', '1000 ripetizioni valide in totale', '🏆', 'valid_reps', 1000, 6),
  ('plank_60', 'Un minuto di ferro', 'Un plank da 60 secondi', '⏱️', 'plank_seconds', 60, 7),
  ('plank_180', 'Muro', 'Un plank da 3 minuti', '🧱', 'plank_seconds', 180, 8),
  ('plank_300', 'Roccia', 'Un plank da 5 minuti', '🗿', 'plank_seconds', 300, 9),
  ('streak_3', 'Tre di fila', 'Ti alleni 3 giorni consecutivi', '🔥', 'streak', 3, 10),
  ('streak_7', 'Settimana perfetta', 'Ti alleni 7 giorni consecutivi', '📅', 'streak', 7, 11),
  ('streak_30', 'Mese di fuoco', 'Ti alleni 30 giorni consecutivi', '🌋', 'streak', 30, 12),
  ('clean_10', 'Pulito', '10 ripetizioni valide senza nemmeno uno scarto', '✨', 'clean_reps', 10, 13),
  ('clean_25', 'Impeccabile', '25 ripetizioni valide senza nemmeno uno scarto', '💎', 'clean_reps', 25, 14),
  ('all_rounder', 'Completo', 'Hai provato 4 esercizi diversi', '🧩', 'exercises', 4, 15),
  ('all_rounder_6', 'Atleta completo', 'Hai provato tutti e 6 gli esercizi', '🏵️', 'exercises', 6, 16),
  ('points_1000', 'Mille punti', 'Hai raggiunto 1000 punti', '⭐', 'points', 1000, 17)
on conflict (code) do update set name = excluded.name, description = excluded.description, icon = excluded.icon,
  metric = excluded.metric, threshold = excluded.threshold, sort = excluded.sort;

insert into public.game_settings (key, value, note) values
  ('app_timezone', 'Europe/Rome', 'Fuso orario per giorni, settimane e mesi'),
  ('streak_min_points', '1', 'Punti minimi di un allenamento perché il giorno conti per la serie'),
  ('max_reps_per_workout', '500', 'Massimo di ripetizioni (valide o scartate) in un solo salvataggio'),
  ('max_workout_seconds', '14400', 'Durata massima di una sessione a ripetizioni (4 ore)'),
  ('max_plank_seconds', '3600', 'Durata massima di un plank (1 ora)'),
  ('max_workouts_per_hour', '30', 'Massimo di salvataggi per utente in un''ora'),
  ('manual_points_percent', '50', 'Allenamenti a mano (telecamera spenta): percentuale dei punti normali'),
  ('manual_daily_points_cap', '60', 'Allenamenti a mano: massimo di punti al giorno')
on conflict (key) do update set value = excluded.value, note = excluded.note;

commit;
