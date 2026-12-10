-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — dati personali: corpo, obiettivo, peso e pasti
--
-- Come usarlo: di solito NON serve a mano: è già dentro supabase/setup.sql (il file unico).
-- Se vuoi eseguirlo da solo: SQL Editor → incolla → Run (dopo schema.sql). Si può rieseguire senza danni.
--
-- Privacy: sono dati di salute, quindi restano PRIVATI.
--  • Nessuna tabella è leggibile o scrivibile direttamente dall'app: tutto passa da funzioni qui sotto,
--    che lavorano solo sui dati di chi è collegato (auth.uid()).
--  • Gli amici NON vedono mai peso, calorie o pasti: nessuna funzione di classifica/recap li legge.
--  • Le foto dei piatti NON vengono salvate: si salvano solo nome, calorie e quantità.
-- ════════════════════════════════════════════════════════════════════════════

-- ───────────────────────── 1. Tabelle ─────────────────────────

create table if not exists public.body_profiles (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  sex                  text not null check (sex in ('male', 'female')),
  -- Si salva l'anno di nascita (non l'età) così il dato non invecchia
  birth_year           int  not null check (birth_year between 1900 and 2100),
  height_cm            numeric(4,1) not null check (height_cm between 120 and 230),
  weight_kg            numeric(4,1) not null check (weight_kg between 35 and 250),
  target_weight_kg     numeric(4,1) not null check (target_weight_kg between 35 and 250),
  activity             text not null check (activity in ('sedentary', 'light', 'moderate', 'active')),
  level                text not null check (level in ('beginner', 'intermediate', 'advanced')),
  workout_days         int  not null check (workout_days between 1 and 6),
  pace                 text not null check (pace in ('gentle', 'normal', 'fast')),
  cheat_meals_per_week int  not null default 0 check (cheat_meals_per_week between 0 and 7),
  cheat_extra_kcal     int  not null default 600 check (cheat_extra_kcal between 100 and 2000),
  plan_started_at      date not null,
  updated_at           timestamptz not null default now()
);

-- Quanti esercizi in ogni allenamento (aggiunta in un secondo momento: si può rieseguire senza perdere dati)
alter table public.body_profiles
  add column if not exists exercises_per_session int not null default 4;
alter table public.body_profiles drop constraint if exists body_profiles_exercises_per_session_check;
alter table public.body_profiles
  add constraint body_profiles_exercises_per_session_check check (exercises_per_session between 3 and 6);

-- Calorie al giorno del piano (calcolate dall'app, ma controllate qui: vedi save_body_profile)
alter table public.body_profiles add column if not exists daily_kcal_target int;
alter table public.body_profiles drop constraint if exists body_profiles_daily_kcal_target_check;
alter table public.body_profiles
  add constraint body_profiles_daily_kcal_target_check check (daily_kcal_target is null or daily_kcal_target between 800 and 6000);

-- Quanti pasti al giorno fa (1-4): chi salta colazione e spuntino fa meno pasti, e per i punti "calorie giuste" ne bastano meno
alter table public.body_profiles add column if not exists meals_per_day int not null default 4;
alter table public.body_profiles drop constraint if exists body_profiles_meals_per_day_check;
alter table public.body_profiles add constraint body_profiles_meals_per_day_check check (meals_per_day between 1 and 4);

-- Chi ha già fatto il tutorial (e quale versione): così lo si vede una volta sola, su qualunque telefono
create table if not exists public.onboarding (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  tutorial_version int  not null default 0,
  done_at          timestamptz not null default now()
);

create table if not exists public.weight_log (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  day       date not null,
  weight_kg numeric(4,1) not null check (weight_kg between 35 and 250),
  primary key (user_id, day)
);

create table if not exists public.meals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  day        date not null,
  name       text not null check (char_length(name) between 1 and 120),
  kcal       int  not null check (kcal between 0 and 5000),
  grams      int  check (grams is null or grams between 1 and 5000),
  protein_g  int  check (protein_g is null or protein_g between 0 and 500),
  carbs_g    int  check (carbs_g is null or carbs_g between 0 and 1000),
  fat_g      int  check (fat_g is null or fat_g between 0 and 500),
  source     text not null check (source in ('photo', 'manual')),
  -- Ingredienti stimati dall'IA: [{ "name": "riso", "grams": 180, "kcal": 230 }, ...]
  items      jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 20),
  created_at timestamptz not null default now()
);
create index if not exists meals_user_day on public.meals (user_id, day);
-- Origine del pasto: foto (stima dall'IA), text (stima dalla descrizione scritta), manual (scritto a mano). Aggiunta in un secondo momento.
alter table public.meals drop constraint if exists meals_source_check;
alter table public.meals add constraint meals_source_check check (source in ('photo', 'text', 'manual'));

-- Pasti preferiti: si rimettono in un tocco
create table if not exists public.favorite_meals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  kcal       int  not null check (kcal between 0 and 5000),
  grams      int  check (grams is null or grams between 1 and 5000),
  protein_g  int  check (protein_g is null or protein_g between 0 and 500),
  carbs_g    int  check (carbs_g is null or carbs_g between 0 and 1000),
  fat_g      int  check (fat_g is null or fat_g between 0 and 500),
  created_at timestamptz not null default now()
);
create unique index if not exists favorite_meals_name on public.favorite_meals (user_id, lower(name));

-- Ogni analisi di una foto costa soldi (chiamata all'IA): le contiamo per limitarle
create table if not exists public.ai_requests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_requests_user_time on public.ai_requests (user_id, created_at desc);

alter table public.body_profiles enable row level security;
alter table public.weight_log    enable row level security;
alter table public.meals         enable row level security;
alter table public.ai_requests   enable row level security;
alter table public.favorite_meals enable row level security;
alter table public.onboarding    enable row level security;
-- Nessuna policy e nessun permesso: l'app non tocca le tabelle, usa solo le funzioni
revoke all on public.body_profiles, public.weight_log, public.meals, public.ai_requests, public.favorite_meals, public.onboarding from anon, authenticated;

-- ───────────────────────── 2. Corpo e obiettivo ─────────────────────────

-- Fabbisogno per mantenere il peso (Mifflin-St Jeor × stile di vita), kcal al giorno.
-- Serve a controllare che le calorie del piano siano plausibili (stessa formula dell'app).
create or replace function public.maintenance_kcal(p_sex text, p_age int, p_height numeric, p_weight numeric, p_activity text)
returns numeric
language sql immutable as $$
  select (10 * p_weight + 6.25 * p_height - 5 * p_age + case when p_sex = 'male' then 5 else -161 end)
         * case p_activity when 'sedentary' then 1.2 when 'light' then 1.375 when 'moderate' then 1.55 else 1.725 end
$$;

-- Versioni precedenti: le tolgo, altrimenti resterebbero come doppioni
drop function if exists public.save_body_profile(text, int, numeric, numeric, numeric, text, text, int, text, int, int);
drop function if exists public.save_body_profile(text, int, numeric, numeric, numeric, text, text, int, text, int, int, int);

create or replace function public.save_body_profile(
  p_sex text, p_age int, p_height_cm numeric, p_weight_kg numeric, p_target_kg numeric,
  p_activity text, p_level text, p_workout_days int, p_pace text,
  p_cheat_meals int, p_cheat_extra_kcal int, p_exercises_per_session int default 4, p_daily_kcal int default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.today_local();
  this_year int := extract(year from public.today_local())::int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  if p_sex is null or p_age is null or p_height_cm is null or p_weight_kg is null or p_target_kg is null
     or p_activity is null or p_level is null or p_workout_days is null or p_pace is null
     or p_cheat_meals is null or p_cheat_extra_kcal is null or p_exercises_per_session is null
     or p_sex not in ('male', 'female')
     or p_age not between 14 and 90
     or p_height_cm not between 120 and 230
     or p_weight_kg not between 35 and 250
     or p_target_kg not between 35 and 250
     or p_activity not in ('sedentary', 'light', 'moderate', 'active')
     or p_level not in ('beginner', 'intermediate', 'advanced')
     or p_workout_days not between 1 and 6
     or p_pace not in ('gentle', 'normal', 'fast')
     or p_cheat_meals not between 0 and 7
     or p_cheat_extra_kcal not between 100 and 2000
     or p_exercises_per_session not between 3 and 6 then
    raise exception 'invalid_profile';
  end if;

  -- Le calorie del piano devono essere plausibili rispetto al fabbisogno (altrimenti le "calorie giuste" sarebbero un trucco)
  if p_daily_kcal is not null and (
       p_daily_kcal not between 800 and 6000
       or p_daily_kcal < 0.6 * public.maintenance_kcal(p_sex, p_age, p_height_cm, p_weight_kg, p_activity)
       or p_daily_kcal > 1.4 * public.maintenance_kcal(p_sex, p_age, p_height_cm, p_weight_kg, p_activity)) then
    raise exception 'invalid_profile';
  end if;

  -- Obiettivo troppo basso: indice di massa corporea sotto 18,5
  if p_target_kg < p_weight_kg and p_target_kg / power(p_height_cm / 100.0, 2) < 18.5 then
    raise exception 'target_too_low';
  end if;

  insert into public.body_profiles as b (
    user_id, sex, birth_year, height_cm, weight_kg, target_weight_kg, activity, level,
    workout_days, pace, cheat_meals_per_week, cheat_extra_kcal, exercises_per_session, daily_kcal_target, plan_started_at
  ) values (
    uid, p_sex, this_year - p_age, p_height_cm, p_weight_kg, p_target_kg, p_activity, p_level,
    p_workout_days, p_pace, p_cheat_meals, p_cheat_extra_kcal, p_exercises_per_session, p_daily_kcal, today
  )
  on conflict (user_id) do update set
    sex = excluded.sex, birth_year = excluded.birth_year, height_cm = excluded.height_cm,
    weight_kg = excluded.weight_kg, target_weight_kg = excluded.target_weight_kg,
    activity = excluded.activity, level = excluded.level, workout_days = excluded.workout_days,
    pace = excluded.pace, cheat_meals_per_week = excluded.cheat_meals_per_week,
    cheat_extra_kcal = excluded.cheat_extra_kcal, exercises_per_session = excluded.exercises_per_session,
    daily_kcal_target = excluded.daily_kcal_target, updated_at = now();

  -- Il peso di oggi entra nello storico
  insert into public.weight_log (user_id, day, weight_kg) values (uid, today, p_weight_kg)
  on conflict (user_id, day) do update set weight_kg = excluded.weight_kg;

  return public.get_body_profile();
end
$$;

-- Il mio profilo, con l'età calcolata dall'anno di nascita (null se non l'ho ancora compilato)
create or replace function public.get_body_profile() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b public.body_profiles%rowtype;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into b from public.body_profiles where user_id = uid;
  if not found then return null; end if;
  return jsonb_build_object(
    'sex', b.sex,
    'age', extract(year from public.today_local())::int - b.birth_year,
    'height_cm', b.height_cm,
    'weight_kg', b.weight_kg,
    'target_weight_kg', b.target_weight_kg,
    'activity', b.activity,
    'level', b.level,
    'workout_days', b.workout_days,
    'pace', b.pace,
    'cheat_meals_per_week', b.cheat_meals_per_week,
    'cheat_extra_kcal', b.cheat_extra_kcal,
    'exercises_per_session', b.exercises_per_session,
    'daily_kcal_target', b.daily_kcal_target,
    'meals_per_day', b.meals_per_day,
    'plan_started_at', b.plan_started_at
  );
end
$$;

-- Il tutorial: l'ho già fatto? (vale la versione richiesta o una più nuova)
create or replace function public.tutorial_status(p_version int default 1) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return exists (select 1 from public.onboarding o where o.user_id = uid and o.tutorial_version >= p_version);
end
$$;

create or replace function public.complete_tutorial(p_version int default 1) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_version is null or p_version not between 1 and 1000 then raise exception 'invalid_values'; end if;
  insert into public.onboarding (user_id, tutorial_version) values (uid, p_version)
  on conflict (user_id) do update set tutorial_version = greatest(public.onboarding.tutorial_version, excluded.tutorial_version), done_at = now();
end
$$;

-- Quanti pasti al giorno fa l'utente (la dieta si adatta; serve ai punti "calorie giuste")
create or replace function public.set_meals_per_day(p_meals int) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_meals is null or p_meals not between 1 and 4 then raise exception 'invalid_values'; end if;
  update public.body_profiles set meals_per_day = p_meals where user_id = uid;
end
$$;

-- Aggiorna le calorie del piano (l'app le ricalcola quando cambia il peso). Stessi controlli di save_body_profile.
create or replace function public.set_daily_kcal_target(p_daily_kcal int) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b public.body_profiles%rowtype;
  m numeric;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into b from public.body_profiles where user_id = uid;
  if not found then raise exception 'invalid_profile'; end if;
  m := public.maintenance_kcal(b.sex, extract(year from public.today_local())::int - b.birth_year, b.height_cm, b.weight_kg, b.activity);
  if p_daily_kcal is null or p_daily_kcal not between 800 and 6000 or p_daily_kcal < 0.6 * m or p_daily_kcal > 1.4 * m then
    raise exception 'invalid_profile';
  end if;
  update public.body_profiles set daily_kcal_target = p_daily_kcal where user_id = uid;
end
$$;

-- Storico del peso, dal più vecchio al più recente
create or replace function public.weight_history(p_days int default 180)
returns table (day date, weight_kg numeric)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    select w.day, w.weight_kg from public.weight_log w
    where w.user_id = uid and w.day >= public.today_local() - greatest(1, least(coalesce(p_days, 180), 3650))
    order by w.day;
end
$$;

-- ───────────────────────── 3. Pasti ─────────────────────────

create or replace function public.add_meal(
  p_name text, p_kcal int, p_grams int, p_protein int, p_carbs int, p_fat int, p_source text, p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.today_local();
  mid uuid;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 120
     or p_kcal is null or p_kcal not between 0 and 5000
     or p_source is null or p_source not in ('photo', 'text', 'manual')
     or (p_grams is not null and p_grams not between 1 and 5000)
     or (p_protein is not null and p_protein not between 0 and 500)
     or (p_carbs is not null and p_carbs not between 0 and 1000)
     or (p_fat is not null and p_fat not between 0 and 500)
     or (p_items is not null and (jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20)) then
    raise exception 'invalid_values';
  end if;

  if (select count(*) from public.meals m where m.user_id = uid and m.day = today)
     >= public.setting_int('max_meals_per_day', 30) then
    raise exception 'too_many_meals';
  end if;

  insert into public.meals (user_id, day, name, kcal, grams, protein_g, carbs_g, fat_g, source, items)
  values (uid, today, trim(p_name), p_kcal, p_grams, p_protein, p_carbs, p_fat, p_source, coalesce(p_items, '[]'::jsonb))
  returning id into mid;

  return jsonb_build_object('id', mid, 'day', today);
end
$$;

-- I pasti di un giorno (oggi se non indico nulla) con il totale delle calorie
create or replace function public.list_meals(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := coalesce(p_day, public.today_local());
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'day', d,
    'total_kcal', coalesce((select sum(m.kcal) from public.meals m where m.user_id = uid and m.day = d), 0)::int,
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'kcal', m.kcal, 'grams', m.grams, 'protein_g', m.protein_g,
        'carbs_g', m.carbs_g, 'fat_g', m.fat_g, 'source', m.source, 'items', m.items, 'created_at', m.created_at
      ) order by m.created_at)
      from public.meals m where m.user_id = uid and m.day = d
    ), '[]'::jsonb)
  );
end
$$;

create or replace function public.delete_meal(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  delete from public.meals where id = p_id and user_id = uid;
end
$$;

-- I pasti mangiati di recente (uno per nome, l'ultimo): per rimetterli senza riscrivere nulla
create or replace function public.recent_meals(p_limit int default 8) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', t.name, 'kcal', t.kcal, 'grams', t.grams,
                                        'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g) order by t.created_at desc)
    from (
      select * from (
        select distinct on (lower(m.name)) m.name, m.kcal, m.grams, m.protein_g, m.carbs_g, m.fat_g, m.created_at
        from public.meals m
        where m.user_id = uid and m.day >= public.today_local() - 60
        order by lower(m.name), m.created_at desc
      ) d order by d.created_at desc limit greatest(1, least(coalesce(p_limit, 8), 30))
    ) t
  ), '[]'::jsonb);
end
$$;

-- Calorie giorno per giorno degli ultimi N giorni (i giorni senza pasti valgono 0)
create or replace function public.meals_week(p_days int default 7)
returns table (day date, total_kcal int)
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n int := greatest(1, least(coalesce(p_days, 7), 60));
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    select d::date, coalesce((select sum(m.kcal) from public.meals m where m.user_id = uid and m.day = d::date), 0)::int
    from generate_series(public.today_local() - (n - 1), public.today_local(), interval '1 day') d
    order by 1;
end
$$;

create or replace function public.save_favorite_meal(
  p_name text, p_kcal int, p_grams int, p_protein int, p_carbs int, p_fat int
) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 120
     or p_kcal is null or p_kcal not between 0 and 5000
     or (p_grams is not null and p_grams not between 1 and 5000)
     or (p_protein is not null and p_protein not between 0 and 500)
     or (p_carbs is not null and p_carbs not between 0 and 1000)
     or (p_fat is not null and p_fat not between 0 and 500) then
    raise exception 'invalid_values';
  end if;
  if not exists (select 1 from public.favorite_meals f where f.user_id = uid and lower(f.name) = lower(trim(p_name)))
     and (select count(*) from public.favorite_meals f where f.user_id = uid) >= 30 then
    raise exception 'too_many_favorites';
  end if;
  insert into public.favorite_meals (user_id, name, kcal, grams, protein_g, carbs_g, fat_g)
  values (uid, trim(p_name), p_kcal, p_grams, p_protein, p_carbs, p_fat)
  on conflict (user_id, lower(name)) do update
    set kcal = excluded.kcal, grams = excluded.grams, protein_g = excluded.protein_g,
        carbs_g = excluded.carbs_g, fat_g = excluded.fat_g;
end
$$;

create or replace function public.list_favorite_meals() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kcal', f.kcal, 'grams', f.grams,
                                        'protein_g', f.protein_g, 'carbs_g', f.carbs_g, 'fat_g', f.fat_g) order by lower(f.name))
    from public.favorite_meals f where f.user_id = uid
  ), '[]'::jsonb);
end
$$;

create or replace function public.delete_favorite_meal(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  delete from public.favorite_meals where id = p_id and user_id = uid;
end
$$;

-- ───────────────────────── 4. Limite alle analisi con l'IA ─────────────────────────

-- La chiama la funzione che analizza la foto, PRIMA di spendere: se hai superato il limite, errore.
create or replace function public.consume_ai_quota() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if (select count(*) from public.ai_requests r where r.user_id = uid and r.created_at > now() - interval '1 hour')
       >= public.setting_int('max_ai_requests_per_hour', 20)
     or (select count(*) from public.ai_requests r where r.user_id = uid and r.created_at > now() - interval '1 day')
       >= public.setting_int('max_ai_requests_per_day', 60) then
    raise exception 'ai_rate_limited';
  end if;
  insert into public.ai_requests (user_id) values (uid);
end
$$;

-- ───────────────────────── 5. I miei dati: esportare e cancellare ─────────────────────────

-- Tutto quello che l'app sa di me, in un solo file (per scaricarlo).
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'esportato_il', now(),
    'profilo', (select to_jsonb(p) - 'id' from public.profiles p where p.id = uid),
    'corpo', public.get_body_profile(),
    'allenamenti', coalesce((select jsonb_agg(jsonb_build_object(
        'esercizio', w.exercise, 'ripetizioni_valide', w.valid_reps, 'ripetizioni_scartate', w.rejected_reps,
        'secondi', w.seconds, 'punti', w.points, 'data', w.created_at) order by w.created_at)
      from public.workouts w where w.user_id = uid), '[]'::jsonb),
    'peso', coalesce((select jsonb_agg(jsonb_build_object('giorno', l.day, 'kg', l.weight_kg) order by l.day)
      from public.weight_log l where l.user_id = uid), '[]'::jsonb),
    'pasti', coalesce((select jsonb_agg(jsonb_build_object(
        'giorno', m.day, 'nome', m.name, 'kcal', m.kcal, 'grammi', m.grams, 'proteine_g', m.protein_g,
        'carboidrati_g', m.carbs_g, 'grassi_g', m.fat_g, 'origine', m.source, 'ingredienti', m.items) order by m.created_at)
      from public.meals m where m.user_id = uid), '[]'::jsonb),
    'pasti_preferiti', coalesce((select jsonb_agg(jsonb_build_object('nome', f.name, 'kcal', f.kcal) order by lower(f.name))
      from public.favorite_meals f where f.user_id = uid), '[]'::jsonb),
    'badge', coalesce((select jsonb_agg(jsonb_build_object('badge', b.badge_code, 'ottenuto_il', b.awarded_at))
      from public.user_badges b where b.user_id = uid), '[]'::jsonb),
    'amici', coalesce((select jsonb_agg(p.username)
      from public.profiles p where p.id in (select public.circle_of(uid)) and p.id <> uid), '[]'::jsonb)
  );
end
$$;

-- Cancella l'account e TUTTI i dati collegati (allenamenti, corpo, peso, pasti, amicizie, sfide).
-- Per evitare errori serve scrivere il proprio nome utente. Non si può annullare.
create or replace function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  uname text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select username into uname from public.profiles where id = uid;
  if uname is null or p_confirm is null or lower(trim(p_confirm)) <> lower(uname) then
    raise exception 'confirmation_mismatch';
  end if;
  -- i profili, e a cascata tutto il resto, dipendono da auth.users
  delete from auth.users where id = uid;
end
$$;

-- ───────────────────────── 6. Permessi ─────────────────────────
-- Le funzioni nuove nascono chiuse; riapro solo quelle che l'app deve chiamare.

revoke execute on function
  public.save_body_profile(text, int, numeric, numeric, numeric, text, text, int, text, int, int, int, int),
  public.get_body_profile(), public.set_daily_kcal_target(int), public.set_meals_per_day(int), public.weight_history(int),
  public.tutorial_status(int), public.complete_tutorial(int),
  public.add_meal(text, int, int, int, int, int, text, jsonb), public.list_meals(date),
  public.delete_meal(uuid), public.consume_ai_quota(),
  public.recent_meals(int), public.meals_week(int), public.save_favorite_meal(text, int, int, int, int, int),
  public.list_favorite_meals(), public.delete_favorite_meal(uuid),
  public.export_my_data(), public.delete_my_account(text)
from public, anon, authenticated;

grant execute on function
  public.save_body_profile(text, int, numeric, numeric, numeric, text, text, int, text, int, int, int, int),
  public.get_body_profile(), public.set_daily_kcal_target(int), public.set_meals_per_day(int), public.weight_history(int),
  public.tutorial_status(int), public.complete_tutorial(int),
  public.add_meal(text, int, int, int, int, int, text, jsonb), public.list_meals(date),
  public.delete_meal(uuid), public.consume_ai_quota(),
  public.recent_meals(int), public.meals_week(int), public.save_favorite_meal(text, int, int, int, int, int),
  public.list_favorite_meals(), public.delete_favorite_meal(uuid),
  public.export_my_data(), public.delete_my_account(text)
to authenticated;
