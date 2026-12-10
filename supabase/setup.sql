-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — INSTALLAZIONE COMPLETA DEL DATABASE (un solo file)
--
-- Come usarlo: Supabase → SQL Editor → New query → incolla TUTTO → Run.
-- Alla fine deve comparire una riga con: esercizi = 6, livelli = 10, badge = 17 (o più, se ne hai aggiunti).
-- Si può rieseguire senza danni. File GENERATO (schema.sql + fitness.sql + wellness.sql + invites.sql + challenges.sql + regole di GAME.md): non modificarlo a mano,
-- rigeneralo con `npm run game:sql`.
-- ════════════════════════════════════════════════════════════════════════════

-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — schema del database (Supabase / PostgreSQL)
--
-- Come usarlo: Dashboard Supabase → SQL Editor → New query → incolla TUTTO questo file → Run.
-- (Dopo, esegui anche supabase/game_rules.sql: contiene le regole del gioco generate da GAME.md.)
-- Si può rieseguire senza danni: usa "if not exists" / "create or replace".
--
-- Sicurezza in breve:
--  • Il PUNTEGGIO lo calcola il database, mai l'app. Gli utenti non possono scrivere (insert/update/
--    delete) nelle tabelle: l'unico modo di salvare un allenamento è la funzione submit_workout(),
--    che legge le regole da exercise_rules e calcola i punti da sola.
--  • Row Level Security attiva ovunque: ognuno legge solo i propri dati; i dati degli amici (classifica,
--    recap) passano solo da funzioni che restituiscono totali, mai righe grezze.
-- ════════════════════════════════════════════════════════════════════════════

-- ───────────────────────── 1. Regole del gioco (modificabili, vedi GAME.md) ─────────────────────────

create table if not exists public.game_settings (
  key   text primary key,
  value text not null,
  note  text
);

create table if not exists public.exercise_rules (
  exercise             text primary key check (exercise ~ '^[a-z_]{2,30}$'),
  label                text not null,
  kind                 text not null check (kind in ('reps', 'hold')),
  points_per_valid_rep int  not null default 0 check (points_per_valid_rep >= 0),
  seconds_per_point    int  check (seconds_per_point is null or seconds_per_point > 0),
  check (kind <> 'hold' or seconds_per_point is not null)
);

-- Gli id degli esercizi non sono più un elenco fisso (così se ne aggiungono senza cambiare lo schema).
-- Su un database già installato il vecchio vincolo va sostituito.
alter table public.exercise_rules drop constraint if exists exercise_rules_exercise_check;
alter table public.exercise_rules add constraint exercise_rules_exercise_check check (exercise ~ '^[a-z_]{2,30}$');

create table if not exists public.levels (
  level      int  primary key check (level >= 1),
  name       text not null,
  min_points int  not null check (min_points >= 0)
);

create table if not exists public.badges (
  code        text primary key,
  name        text not null,
  description text not null,
  icon        text not null,
  -- Cosa si misura: workouts, valid_reps, points, plank_seconds (record in un solo plank),
  -- streak (serie giornaliera più lunga), clean_reps (ripetizioni valide in un allenamento senza scarti),
  -- exercises (esercizi diversi provati)
  metric      text not null check (metric in ('workouts', 'valid_reps', 'points', 'plank_seconds', 'streak', 'clean_reps', 'exercises')),
  threshold   int  not null check (threshold > 0),
  sort        int  not null default 0
);

-- ───────────────────────── 2. Dati degli utenti ─────────────────────────

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at   timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

create table if not exists public.friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
create unique index if not exists friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create table if not exists public.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  exercise      text not null references public.exercise_rules (exercise),
  valid_reps    int  not null default 0 check (valid_reps >= 0),
  rejected_reps int  not null default 0 check (rejected_reps >= 0),
  -- Plank: secondi di tenuta validi. Altri esercizi: durata della sessione (non dà punti).
  seconds       int  not null default 0 check (seconds >= 0),
  points        int  not null check (points >= 0),
  created_at    timestamptz not null default now(),
  -- Giorno "di calendario" nel fuso dell'app (serve per le serie giornaliere)
  day           date not null
);
-- Come è stato registrato: con la telecamera (ripetizioni controllate dall'app) o a mano (telecamera spenta).
-- Quelli a mano valgono meno punti e non contano per badge sulle ripetizioni né per le sfide a ripetizioni.
alter table public.workouts add column if not exists source text not null default 'camera';
alter table public.workouts drop constraint if exists workouts_source_check;
alter table public.workouts add constraint workouts_source_check check (source in ('camera', 'manual'));

-- Codice scelto dall'app per ogni salvataggio: se la rete cade e l'app riprova, il database riconosce il doppione
alter table public.workouts add column if not exists client_id uuid;
create unique index if not exists workouts_client_id on public.workouts (user_id, client_id) where client_id is not null;
create index if not exists workouts_user_time on public.workouts (user_id, created_at desc);
create index if not exists workouts_time on public.workouts (created_at);

create table if not exists public.user_badges (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  badge_code text not null references public.badges (code) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_code)
);

-- ───────────────────────── 3. Funzioni di appoggio ─────────────────────────

create or replace function public.app_tz() returns text
language sql stable set search_path = public as $$
  select coalesce((select value from public.game_settings where key = 'app_timezone'), 'Europe/Rome')
$$;

create or replace function public.setting_int(p_key text, p_default int) returns int
language sql stable set search_path = public as $$
  select coalesce((select value::int from public.game_settings where key = p_key), p_default)
$$;

create or replace function public.today_local() returns date
language sql stable set search_path = public as $$
  select (now() at time zone public.app_tz())::date
$$;

-- Inizio e fine di una settimana (lunedì-domenica) o di un mese, nel fuso dell'app.
-- p_offset: 0 = periodo in corso, 1 = quello precedente, ...  'all' = da sempre.
create or replace function public.period_bounds(p_period text, p_offset int default 0)
returns table (start_at timestamptz, end_at timestamptz)
language plpgsql stable set search_path = public as $$
declare
  tz text := public.app_tz();
  local_now timestamp := now() at time zone tz;
  s timestamp;
  e timestamp;
begin
  if p_period = 'week' then
    s := date_trunc('week', local_now) - (p_offset * interval '1 week');
    e := s + interval '1 week';
  elsif p_period = 'month' then
    s := date_trunc('month', local_now) - (p_offset * interval '1 month');
    e := s + interval '1 month';
  elsif p_period = 'all' then
    return query select '-infinity'::timestamptz, 'infinity'::timestamptz;
    return;
  else
    raise exception 'invalid_period';
  end if;
  return query select (s at time zone tz), (e at time zone tz);
end
$$;

-- L'utente loggato e i suoi amici accettati
create or replace function public.circle_of(p_uid uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p_uid
  union
  select case when requester_id = p_uid then addressee_id else requester_id end
  from public.friendships
  where status = 'accepted' and (requester_id = p_uid or addressee_id = p_uid)
$$;

-- Vero se l'utente loggato è amico (accettato) di p_other. Usata dalle policy.
create or replace function public.is_friend(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = auth.uid() and f.addressee_id = p_other)
        or (f.addressee_id = auth.uid() and f.requester_id = p_other))
  )
$$;

-- Livello corrispondente a un totale di punti (e il prossimo da raggiungere)
create or replace function public.level_info(p_points int) returns jsonb
language sql stable set search_path = public as $$
  with cur as (select * from public.levels where min_points <= p_points order by min_points desc limit 1),
       nxt as (select * from public.levels where min_points >  p_points order by min_points asc  limit 1)
  select jsonb_build_object(
    'level',           (select level      from cur),
    'name',            (select name       from cur),
    'min_points',      (select min_points from cur),
    'next_level',      (select level      from nxt),
    'next_name',       (select name       from nxt),
    'next_min_points', (select min_points from nxt)
  )
$$;

-- Serie giornaliera: giorni consecutivi con almeno un allenamento valido.
-- La serie in corso resta viva anche se oggi non ti sei ancora allenato (ti basta essere stato attivo ieri).
create or replace function public.calc_streak(p_uid uuid)
returns table (current_streak int, longest_streak int, trained_today boolean)
language sql stable security definer set search_path = public as $$
  with d as (
    select distinct w.day from public.workouts w
    where w.user_id = p_uid and w.points >= public.setting_int('streak_min_points', 1)
  ), g as (
    select d.day, d.day - (row_number() over (order by d.day))::int as grp from d
  ), islands as (
    select count(*)::int as len, max(g.day) as last_day from g group by g.grp
  )
  select
    coalesce(max(len) filter (where last_day >= public.today_local() - 1), 0)::int,
    coalesce(max(len), 0)::int,
    exists (select 1 from d where d.day = public.today_local())
  from islands
$$;

-- ───────────────────────── 4. Profilo creato alla registrazione ─────────────────────────

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uname text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
                         'user_' || substr(replace(new.id::text, '-', ''), 1, 8));
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), uname));
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Controllo "nome utente libero?" durante la registrazione (chiamabile anche senza login)
create or replace function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(trim(p_username)))
$$;

-- ───────────────────────── 5. Badge ─────────────────────────

-- Assegna i badge appena meritati e restituisce quelli NUOVI (non chiamabile dall'app).
create or replace function public.award_badges(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m record;
  longest int;
  result jsonb;
begin
  select
    count(*)::int                                                          as workouts,
    coalesce(sum(w.valid_reps) filter (where w.source = 'camera'), 0)::int as valid_reps,
    coalesce(sum(w.points), 0)::int                                        as points,
    coalesce(max(w.seconds) filter (where w.exercise = 'plank' and w.source = 'camera'), 0)::int as plank_seconds,
    coalesce(max(w.valid_reps) filter (where w.rejected_reps = 0 and w.source = 'camera'), 0)::int as clean_reps,
    count(distinct w.exercise)::int                                        as exercises
  into m
  from public.workouts w where w.user_id = p_uid;

  select s.longest_streak into longest from public.calc_streak(p_uid) s;

  with metrics (metric, val) as (
    values ('workouts', m.workouts), ('valid_reps', m.valid_reps), ('points', m.points),
           ('plank_seconds', m.plank_seconds), ('clean_reps', m.clean_reps),
           ('exercises', m.exercises), ('streak', coalesce(longest, 0))
  ), earned as (
    insert into public.user_badges (user_id, badge_code)
    select p_uid, b.code
    from public.badges b join metrics x on x.metric = b.metric
    where x.val >= b.threshold
    on conflict do nothing
    returning badge_code
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', b.code, 'name', b.name, 'description', b.description, 'icon', b.icon) order by b.sort), '[]'::jsonb)
  into result
  from earned e join public.badges b on b.code = e.badge_code;

  return result;
end
$$;

-- ───────────────────────── 6. Salvataggio di un allenamento ─────────────────────────

-- L'UNICO modo per registrare un allenamento. I punti NON arrivano dall'app: li calcola questa
-- funzione con le regole della tabella exercise_rules.
-- Versioni precedenti: le tolgo, altrimenti resterebbero come doppioni della funzione
drop function if exists public.submit_workout(text, int, int, int);
drop function if exists public.submit_workout(text, int, int, int, uuid);

create or replace function public.submit_workout(
  p_exercise text, p_valid_reps int, p_rejected_reps int, p_seconds int, p_client_id uuid default null,
  p_manual boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.exercise_rules%rowtype;
  pts int;
  full_pts int;
  used_manual int;
  manual_cap int := public.setting_int('manual_daily_points_cap', 60);
  wid uuid;
  total_before int;
  total_after int;
  level_before int;
  level_after jsonb;
  new_badges jsonb;
  streak record;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  -- Stesso salvataggio già arrivato (l'app ha riprovato dopo un problema di rete): non lo conto due volte
  if p_client_id is not null then
    select w.id, w.points into wid, pts from public.workouts w where w.user_id = uid and w.client_id = p_client_id;
    if found then
      select coalesce(sum(w.points), 0)::int into total_after from public.workouts w where w.user_id = uid;
      select * into streak from public.calc_streak(uid);
      return jsonb_build_object(
        'workout_id', wid, 'points', pts, 'total_points', total_after,
        'level', public.level_info(total_after), 'leveled_up', false, 'new_badges', '[]'::jsonb,
        'streak', jsonb_build_object('current', streak.current_streak, 'longest', streak.longest_streak),
        'duplicate', true
      );
    end if;
  end if;

  select * into r from public.exercise_rules where exercise = p_exercise;
  if not found then raise exception 'unknown_exercise'; end if;

  if p_valid_reps is null or p_rejected_reps is null or p_seconds is null
     or p_valid_reps < 0 or p_rejected_reps < 0 or p_seconds < 0 then
    raise exception 'invalid_values';
  end if;

  -- Senza telecamera non esistono ripetizioni "scartate": l'app non le può controllare
  if p_manual and p_rejected_reps <> 0 then raise exception 'invalid_values'; end if;

  if r.kind = 'reps' then
    if p_valid_reps + p_rejected_reps = 0 then raise exception 'empty_workout'; end if;
    if p_valid_reps > public.setting_int('max_reps_per_workout', 500)
       or p_rejected_reps > public.setting_int('max_reps_per_workout', 500) then
      raise exception 'too_many_reps';
    end if;
    if p_seconds > public.setting_int('max_workout_seconds', 14400) then raise exception 'too_long'; end if;
  else
    if p_valid_reps <> 0 or p_rejected_reps <> 0 then raise exception 'invalid_values'; end if;
    if p_seconds = 0 then raise exception 'empty_workout'; end if;
    if p_seconds > public.setting_int('max_plank_seconds', 3600) then raise exception 'too_long'; end if;
  end if;

  if (select count(*) from public.workouts w
      where w.user_id = uid and w.created_at > now() - interval '1 hour')
     >= public.setting_int('max_workouts_per_hour', 30) then
    raise exception 'rate_limited';
  end if;

  -- ★ Calcolo dei punti: solo qui, solo con le regole del database ★
  if r.kind = 'reps' then
    pts := p_valid_reps * r.points_per_valid_rep;
  else
    pts := p_seconds / r.seconds_per_point; -- divisione intera = arrotonda per difetto
  end if;
  full_pts := pts;

  -- Allenamento a mano (telecamera spenta): punti ridotti (di solito la metà) e un tetto giornaliero
  if p_manual then
    pts := (pts * public.setting_int('manual_points_percent', 50)) / 100;
    select coalesce(sum(w.points), 0)::int into used_manual from public.workouts w
      where w.user_id = uid and w.source = 'manual' and w.day = public.today_local();
    if used_manual >= manual_cap then raise exception 'manual_cap_reached'; end if;
    pts := least(pts, manual_cap - used_manual);
  end if;

  select coalesce(sum(w.points), 0)::int into total_before from public.workouts w where w.user_id = uid;
  level_before := (public.level_info(total_before) ->> 'level')::int;

  insert into public.workouts (user_id, exercise, valid_reps, rejected_reps, seconds, points, day, client_id, source)
  values (uid, p_exercise, p_valid_reps, p_rejected_reps, p_seconds, pts, public.today_local(), p_client_id,
          case when p_manual then 'manual' else 'camera' end)
  returning id into wid;

  new_badges := public.award_badges(uid);
  total_after := total_before + pts;
  level_after := public.level_info(total_after);
  select * into streak from public.calc_streak(uid);

  return jsonb_build_object(
    'workout_id',   wid,
    'points',       pts,
    'total_points', total_after,
    'level',        level_after,
    'leveled_up',   coalesce((level_after ->> 'level')::int, 0) > coalesce(level_before, 0),
    'new_badges',   new_badges,
    'streak',       jsonb_build_object('current', streak.current_streak, 'longest', streak.longest_streak),
    'manual',       p_manual,
    -- true se il tetto giornaliero degli allenamenti a mano ha tolto dei punti
    'capped',       p_manual and pts < (full_pts * public.setting_int('manual_points_percent', 50)) / 100
  );
end
$$;

-- ───────────────────────── 7. Statistiche personali ─────────────────────────

create or replace function public.my_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  totals jsonb;
  by_ex jsonb;
  badge_list jsonb;
  streak record;
  total_points int;
  wk record;
  mo record;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  select jsonb_build_object(
           'points',        coalesce(sum(w.points), 0),
           'valid_reps',    coalesce(sum(w.valid_reps), 0),
           'rejected_reps', coalesce(sum(w.rejected_reps), 0),
           'manual_reps',   coalesce(sum(w.valid_reps) filter (where w.source = 'manual'), 0),
           'seconds',       coalesce(sum(w.seconds), 0),
           'workouts',      count(*),
           'active_days',   count(distinct w.day)),
         coalesce(sum(w.points), 0)::int
  into totals, total_points
  from public.workouts w where w.user_id = uid;

  select coalesce(jsonb_agg(jsonb_build_object(
           'exercise', e.exercise, 'label', e.label, 'kind', e.kind,
           'workouts', coalesce(a.n, 0), 'valid_reps', coalesce(a.vr, 0), 'rejected_reps', coalesce(a.rr, 0),
           'seconds', coalesce(a.sec, 0), 'points', coalesce(a.pts, 0),
           'best_reps', coalesce(a.best_reps, 0), 'best_seconds', coalesce(a.best_sec, 0)
         ) order by e.exercise), '[]'::jsonb)
  into by_ex
  from public.exercise_rules e
  left join (
    select w.exercise, count(*)::int n, sum(w.valid_reps)::int vr, sum(w.rejected_reps)::int rr,
           sum(w.seconds)::int sec, sum(w.points)::int pts, max(w.valid_reps)::int best_reps, max(w.seconds)::int best_sec
    from public.workouts w where w.user_id = uid group by w.exercise
  ) a on a.exercise = e.exercise;

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', b.code, 'name', b.name, 'description', b.description, 'icon', b.icon,
           'metric', b.metric, 'threshold', b.threshold, 'earned_at', ub.awarded_at
         ) order by b.sort), '[]'::jsonb)
  into badge_list
  from public.badges b
  left join public.user_badges ub on ub.badge_code = b.code and ub.user_id = uid;

  select * into streak from public.calc_streak(uid);
  select * into wk from public.period_bounds('week', 0);
  select * into mo from public.period_bounds('month', 0);

  return jsonb_build_object(
    'totals',      totals,
    'level',       public.level_info(total_points),
    'streak',      jsonb_build_object('current', streak.current_streak, 'longest', streak.longest_streak,
                                      'trained_today', streak.trained_today),
    'by_exercise', by_ex,
    'badges',      badge_list,
    'week_points', (select coalesce(sum(w.points), 0) from public.workouts w
                    where w.user_id = uid and w.created_at >= wk.start_at and w.created_at < wk.end_at),
    'month_points',(select coalesce(sum(w.points), 0) from public.workouts w
                    where w.user_id = uid and w.created_at >= mo.start_at and w.created_at < mo.end_at)
  );
end
$$;

-- ───────────────────────── 8. Classifiche e recap ─────────────────────────

-- Classifica tra me e i miei amici in un intervallo di tempo (non chiamabile dall'app)
create or replace function public.period_standings(p_uid uuid, p_start timestamptz, p_end timestamptz)
returns table (rank int, user_id uuid, username text, display_name text,
               points int, valid_reps int, plank_seconds int, workouts int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with agg as (
    select w.user_id as uid,
           sum(w.points)::int as pts,
           coalesce(sum(w.valid_reps) filter (where w.source = 'camera'), 0)::int as vr,
           coalesce(sum(w.seconds) filter (where w.exercise = 'plank' and w.source = 'camera'), 0)::int as ps,
           count(*)::int as n
    from public.workouts w
    where w.user_id in (select public.circle_of(p_uid)) and w.created_at >= p_start and w.created_at < p_end
    group by w.user_id
  )
  select (rank() over (order by coalesce(a.pts, 0) desc, coalesce(a.vr, 0) desc))::int,
         p.id, p.username, p.display_name,
         coalesce(a.pts, 0), coalesce(a.vr, 0), coalesce(a.ps, 0), coalesce(a.n, 0),
         (p.id = p_uid)
  from public.profiles p
  left join agg a on a.uid = p.id
  where p.id in (select public.circle_of(p_uid))
  order by 1, p.username
$$;

-- Classifica 'week' (settimana in corso), 'month' (mese in corso) o 'all' (storica) tra amici
create or replace function public.leaderboard(p_period text)
returns table (rank int, user_id uuid, username text, display_name text,
               points int, valid_reps int, plank_seconds int, workouts int, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b record;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into b from public.period_bounds(p_period, 0);
  return query select * from public.period_standings(uid, b.start_at, b.end_at);
end
$$;

-- Punti per esercizio di un utente in un intervallo (non chiamabile dall'app)
create or replace function public.period_by_exercise(p_uid uuid, p_start timestamptz, p_end timestamptz)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'exercise', x.exercise, 'label', x.label, 'kind', x.kind, 'points', x.pts,
           'valid_reps', x.vr, 'rejected_reps', x.rr, 'seconds', x.sec, 'workouts', x.n
         ) order by x.pts desc, x.exercise), '[]'::jsonb)
  from (
    select w.exercise, e.label, e.kind, sum(w.points)::int pts, sum(w.valid_reps)::int vr,
           sum(w.rejected_reps)::int rr, sum(w.seconds)::int sec, count(*)::int n
    from public.workouts w join public.exercise_rules e on e.exercise = w.exercise
    where w.user_id = p_uid and w.created_at >= p_start and w.created_at < p_end
    group by w.exercise, e.label, e.kind
  ) x
$$;

-- Recap di una settimana o di un mese: vincitore, miglior esercizio, miei progressi.
-- p_offset: 0 = periodo in corso, 1 = quello appena concluso, 2 = quello prima, ...
create or replace function public.recap(p_period text, p_offset int default 1) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b record;
  pb record;
  standings jsonb;
  winner jsonb;
  me jsonb;
  podium jsonb;
  my_ex jsonb;
  winner_ex jsonb;
  my_points int;
  prev record;
  active_days int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_period not in ('week', 'month') or p_offset is null or p_offset < 0 then
    raise exception 'invalid_period';
  end if;

  select * into b  from public.period_bounds(p_period, p_offset);
  select * into pb from public.period_bounds(p_period, p_offset + 1);

  select coalesce(jsonb_agg(to_jsonb(s) order by s.rank, s.username), '[]'::jsonb)
  into standings from public.period_standings(uid, b.start_at, b.end_at) s;

  select e into winner from jsonb_array_elements(standings) e
  where (e ->> 'points')::int > 0 order by (e ->> 'rank')::int, e ->> 'username' limit 1;

  select coalesce(jsonb_agg(e), '[]'::jsonb) into podium from (
    select e from jsonb_array_elements(standings) e
    where (e ->> 'points')::int > 0 order by (e ->> 'rank')::int, e ->> 'username' limit 3
  ) t;

  select e into me from jsonb_array_elements(standings) e where (e ->> 'is_me')::boolean limit 1;
  my_points := coalesce((me ->> 'points')::int, 0);

  my_ex := public.period_by_exercise(uid, b.start_at, b.end_at);
  if winner is not null then
    winner_ex := public.period_by_exercise((winner ->> 'user_id')::uuid, b.start_at, b.end_at);
  end if;

  select coalesce(sum(w.points), 0)::int as points, coalesce(sum(w.valid_reps), 0)::int as valid_reps,
         count(*)::int as workouts
  into prev from public.workouts w
  where w.user_id = uid and w.created_at >= pb.start_at and w.created_at < pb.end_at;

  select count(distinct w.day)::int into active_days from public.workouts w
  where w.user_id = uid and w.created_at >= b.start_at and w.created_at < b.end_at;

  return jsonb_build_object(
    'period',        p_period,
    'offset',        p_offset,
    'start',         b.start_at,
    'end',           b.end_at,
    'is_complete',   now() >= b.end_at,
    'participants',  (select count(*) from jsonb_array_elements(standings) e where (e ->> 'points')::int > 0),
    'winner',        winner,
    'winner_best_exercise', case when winner_ex is not null then winner_ex -> 0 end,
    'is_winner',     winner is not null and (winner ->> 'user_id') = uid::text,
    'podium',        podium,
    'me', jsonb_build_object(
      'rank',          me -> 'rank',
      'points',        my_points,
      'valid_reps',    coalesce((me ->> 'valid_reps')::int, 0),
      'plank_seconds', coalesce((me ->> 'plank_seconds')::int, 0),
      'workouts',      coalesce((me ->> 'workouts')::int, 0),
      'active_days',   active_days
    ),
    'previous', jsonb_build_object('points', prev.points, 'valid_reps', prev.valid_reps, 'workouts', prev.workouts),
    'delta_points',  my_points - prev.points,
    'delta_pct',     case when prev.points > 0 then round(100.0 * (my_points - prev.points) / prev.points) end,
    'best_exercise', case when my_points > 0 then my_ex -> 0 end,
    'by_exercise',   my_ex
  );
end
$$;

-- ───────────────────────── 9. Amici ─────────────────────────

create or replace function public.list_friends()
returns table (friendship_id uuid, user_id uuid, username text, display_name text, status text, direction text)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
  select f.id, p.id, p.username, p.display_name, f.status,
         case when f.status = 'accepted' then 'friend'
              when f.requester_id = uid then 'outgoing' else 'incoming' end
  from public.friendships f
  join public.profiles p on p.id = case when f.requester_id = uid then f.addressee_id else f.requester_id end
  where f.requester_id = uid or f.addressee_id = uid
  order by case when f.status = 'pending' and f.addressee_id = uid then 0 else 1 end, p.username;
end
$$;

-- Risultato: sent | accepted (c'era già una sua richiesta verso di te) | already_friends | already_sent | not_found | self
create or replace function public.send_friend_request(p_username text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  target uuid;
  f public.friendships%rowtype;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select id into target from public.profiles where lower(username) = lower(trim(p_username));
  if target is null then return jsonb_build_object('result', 'not_found'); end if;
  if target = uid then return jsonb_build_object('result', 'self'); end if;

  select * into f from public.friendships
  where least(requester_id, addressee_id) = least(uid, target)
    and greatest(requester_id, addressee_id) = greatest(uid, target);

  if found then
    if f.status = 'accepted' then return jsonb_build_object('result', 'already_friends'); end if;
    if f.requester_id = target then
      update public.friendships set status = 'accepted' where id = f.id;
      return jsonb_build_object('result', 'accepted');
    end if;
    return jsonb_build_object('result', 'already_sent');
  end if;

  insert into public.friendships (requester_id, addressee_id) values (uid, target);
  return jsonb_build_object('result', 'sent');
end
$$;

create or replace function public.respond_friend_request(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_accept then
    update public.friendships set status = 'accepted'
    where id = p_id and addressee_id = uid and status = 'pending';
  else
    delete from public.friendships where id = p_id and addressee_id = uid and status = 'pending';
  end if;
end
$$;

-- Toglie un amico o annulla una richiesta inviata
create or replace function public.remove_friend(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  delete from public.friendships where id = p_id and (requester_id = uid or addressee_id = uid);
end
$$;

-- ───────────────────────── 10. Sicurezza: RLS, permessi, funzioni esposte ─────────────────────────

alter table public.game_settings  enable row level security;
alter table public.exercise_rules enable row level security;
alter table public.levels         enable row level security;
alter table public.badges         enable row level security;
alter table public.profiles       enable row level security;
alter table public.friendships    enable row level security;
alter table public.workouts       enable row level security;
alter table public.user_badges    enable row level security;

-- Regole: leggibili da chi ha fatto il login (l'app le usa per l'anteprima dei punti), mai scrivibili
drop policy if exists "rules readable" on public.game_settings;
create policy "rules readable" on public.game_settings for select to authenticated using (true);
drop policy if exists "rules readable" on public.exercise_rules;
create policy "rules readable" on public.exercise_rules for select to authenticated using (true);
drop policy if exists "rules readable" on public.levels;
create policy "rules readable" on public.levels for select to authenticated using (true);
drop policy if exists "rules readable" on public.badges;
create policy "rules readable" on public.badges for select to authenticated using (true);

-- Profili: il mio e quelli dei miei amici. Posso cambiare solo il mio nome visualizzato.
drop policy if exists "own and friends profiles" on public.profiles;
create policy "own and friends profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_friend(id));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Amicizie, allenamenti e badge: leggo solo le mie righe. NESSUNA policy di scrittura:
-- si scrive solo tramite le funzioni qui sopra.
drop policy if exists "own friendships" on public.friendships;
create policy "own friendships" on public.friendships for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());
drop policy if exists "own workouts" on public.workouts;
create policy "own workouts" on public.workouts for select to authenticated using (user_id = auth.uid());
drop policy if exists "own badges" on public.user_badges;
create policy "own badges" on public.user_badges for select to authenticated using (user_id = auth.uid());

-- Permessi sulle tabelle: tolgo tutto, poi do solo la lettura (e il cambio del nome visualizzato)
revoke all on all tables in schema public from anon, authenticated;
grant select on public.game_settings, public.exercise_rules, public.levels, public.badges,
                public.profiles, public.friendships, public.workouts, public.user_badges to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Funzioni: di default Supabase le rende chiamabili da tutti. Le chiudo e riapro solo quelle dell'app.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

grant execute on function public.username_available(text)                 to anon, authenticated;
grant execute on function public.is_friend(uuid)                          to authenticated;
grant execute on function public.submit_workout(text, int, int, int, uuid, boolean) to authenticated;
grant execute on function public.my_stats()                               to authenticated;
grant execute on function public.leaderboard(text)                        to authenticated;
grant execute on function public.recap(text, int)                         to authenticated;
grant execute on function public.list_friends()                           to authenticated;
grant execute on function public.send_friend_request(text)                to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean)    to authenticated;
grant execute on function public.remove_friend(uuid)                      to authenticated;
-- level_info, setting_int, app_tz, today_local, period_bounds servono alle policy e alle funzioni sopra
grant execute on function public.level_info(int), public.setting_int(text, int), public.app_tz(),
                          public.today_local(), public.period_bounds(text, int) to authenticated;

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

-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — pesata quotidiana, dieta e "punti costanza"
--
-- Di solito NON serve a mano: è già dentro supabase/setup.sql (il file unico). Si può rieseguire senza danni.
--
-- La classifica "Costanza" premia l'impegno di ogni giorno, non solo gli allenamenti:
--   • pesata del giorno ........................ +3 punti (una al giorno)
--   • 7 giorni di pesate di fila ............... +10 punti (a ogni settimana piena)
--   • giorno con le calorie giuste ............. +6 punti (entro ±10% dall'obiettivo) o +3 (entro ±20%),
--                                                con almeno 3 pasti registrati (meno se fai meno pasti al giorno)
--   • settimana "nella direzione giusta" ....... +10 punti (media del peso verso l'obiettivo, a ritmo sano)
-- I punti li assegna il database, una volta sola per giorno. Gli amici vedono SOLO punti, serie e conteggi:
-- mai il peso né le calorie.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.wellness_points (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  day        date not null,
  kind       text not null check (kind in ('weighin', 'weighin_streak', 'diet', 'progress')),
  points     int  not null check (points between 1 and 50),
  created_at timestamptz not null default now(),
  primary key (user_id, day, kind)
);
create index if not exists wellness_points_day on public.wellness_points (day);

alter table public.wellness_points enable row level security;
revoke all on public.wellness_points from anon, authenticated;

-- Giorni di pesate consecutive che arrivano a oggi (o a ieri: la serie non si spezza finché non salti un giorno intero)
create or replace function public.weighin_streak(p_uid uuid) returns int
language sql stable security definer set search_path = public as $$
  with d as (
    select day, row_number() over (order by day desc) as rn from public.weight_log where user_id = p_uid
  ), last as (select max(day) as last_day from d)
  select case
    when (select last_day from last) is null or (select last_day from last) < public.today_local() - 1 then 0
    else (select count(*)::int from d, last where d.day = last.last_day - (d.rn - 1)::int)
  end
$$;

-- Registra il peso di oggi: aggiorna storico e profilo e assegna i punti della pesata
drop function if exists public.log_weight(numeric);
create or replace function public.log_weight(p_weight_kg numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.today_local();
  weigh_pts int := public.setting_int('wellness_weighin_points', 3);
  streak_pts int := public.setting_int('wellness_streak_points', 10);
  got_weighin boolean := false;
  got_bonus boolean := false;
  streak int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_weight_kg is null or p_weight_kg not between 35 and 250 then raise exception 'invalid_values'; end if;

  insert into public.weight_log (user_id, day, weight_kg) values (uid, today, p_weight_kg)
  on conflict (user_id, day) do update set weight_kg = excluded.weight_kg;
  update public.body_profiles set weight_kg = p_weight_kg, updated_at = now() where user_id = uid;

  insert into public.wellness_points (user_id, day, kind, points) values (uid, today, 'weighin', weigh_pts)
  on conflict do nothing;
  got_weighin := found;

  streak := public.weighin_streak(uid);
  if streak > 0 and streak % 7 = 0 then
    insert into public.wellness_points (user_id, day, kind, points) values (uid, today, 'weighin_streak', streak_pts)
    on conflict do nothing;
    got_bonus := found;
  end if;

  return jsonb_build_object(
    'weighin_points', case when got_weighin then weigh_pts else 0 end,
    'streak_bonus',   case when got_bonus then streak_pts else 0 end,
    'streak',         streak
  );
end
$$;

-- Assegna i punti "maturati" (giorni con le calorie giuste, settimana nella direzione giusta).
-- L'app la chiama quando si apre; si può chiamare quante volte si vuole: ogni giorno vale una volta sola.
create or replace function public.claim_wellness() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.today_local();
  b public.body_profiles%rowtype;
  d date;
  total int;
  n int;
  pts int;
  ratio numeric;
  wk date := (date_trunc('week', today::timestamp))::date;   -- lunedì di questa settimana
  prev_start date := wk - 7;
  prev2_start date := wk - 14;
  avg_now numeric;
  avg_before numeric;
  cnt_now int;
  cnt_before int;
  delta numeric;
  goal numeric;
  ok boolean := false;
  awarded jsonb := '[]'::jsonb;
  sum_new int := 0;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into b from public.body_profiles where user_id = uid;
  if not found then return jsonb_build_object('awarded', awarded, 'total', 0); end if;

  -- 1) Giorni con le calorie giuste: solo gli ultimi 3 giorni passati (così l'obiettivo non si può "adattare" a posteriori)
  if b.daily_kcal_target is not null then
    for d in select generate_series(today - 3, today - 1, interval '1 day')::date loop
      continue when exists (select 1 from public.wellness_points w where w.user_id = uid and w.day = d and w.kind = 'diet');
      select coalesce(sum(m.kcal), 0), count(*) into total, n from public.meals m where m.user_id = uid and m.day = d;
      continue when n < least(3, b.meals_per_day);
      ratio := abs(total - b.daily_kcal_target)::numeric / b.daily_kcal_target;
      pts := case when ratio <= 0.10 then public.setting_int('wellness_diet_points', 6)
                  when ratio <= 0.20 then public.setting_int('wellness_diet_points_close', 3)
                  else 0 end;
      continue when pts = 0;
      insert into public.wellness_points (user_id, day, kind, points) values (uid, d, 'diet', pts) on conflict do nothing;
      if found then
        awarded := awarded || jsonb_build_object('kind', 'diet', 'day', d, 'points', pts);
        sum_new := sum_new + pts;
      end if;
    end loop;
  end if;

  -- 2) Settimana appena finita: la media del peso si è mossa nella direzione dell'obiettivo, a ritmo sano?
  if not exists (select 1 from public.wellness_points w where w.user_id = uid and w.day = prev_start and w.kind = 'progress') then
    select avg(l.weight_kg), count(*) into avg_now, cnt_now from public.weight_log l
      where l.user_id = uid and l.day >= prev_start and l.day < wk;
    select avg(l.weight_kg), count(*) into avg_before, cnt_before from public.weight_log l
      where l.user_id = uid and l.day >= prev2_start and l.day < prev_start;
    if cnt_now >= 3 and cnt_before >= 3 then
      delta := avg_now - avg_before;                  -- > 0 = è salito
      goal := b.target_weight_kg - b.weight_kg;       -- > 0 = vuole salire
      if extract(year from today)::int - b.birth_year < 18 or abs(goal) < 0.5 then
        ok := abs(delta) <= 0.4;                      -- mantenimento: peso stabile
      elsif goal < 0 then
        ok := delta <= -0.1 and delta >= -1.2;        -- dimagrire: scende, ma non troppo in fretta
      else
        ok := delta >= 0.05 and delta <= 0.8;         -- mettere massa: sale, ma non troppo in fretta
      end if;
      if ok then
        pts := public.setting_int('wellness_progress_points', 10);
        insert into public.wellness_points (user_id, day, kind, points) values (uid, prev_start, 'progress', pts) on conflict do nothing;
        if found then
          awarded := awarded || jsonb_build_object('kind', 'progress', 'day', prev_start, 'points', pts);
          sum_new := sum_new + pts;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('awarded', awarded, 'total', sum_new);
end
$$;

-- Il mio riepilogo "costanza"
create or replace function public.my_wellness() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := public.today_local();
  wk date := (date_trunc('week', today::timestamp))::date;
  mo date := (date_trunc('month', today::timestamp))::date;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'points_week',  coalesce((select sum(points) from public.wellness_points where user_id = uid and day >= wk), 0)::int,
    'points_month', coalesce((select sum(points) from public.wellness_points where user_id = uid and day >= mo), 0)::int,
    'points_all',   coalesce((select sum(points) from public.wellness_points where user_id = uid), 0)::int,
    'weighin_streak', public.weighin_streak(uid),
    'weighed_today', exists (select 1 from public.weight_log where user_id = uid and day = today),
    'weighin_days', (select count(*) from public.weight_log where user_id = uid)::int
  );
end
$$;

-- Classifica "Costanza" tra me e i miei amici: 'week', 'month' o 'all'. Solo punti, serie e conteggi.
create or replace function public.wellness_leaderboard(p_period text)
returns table (rank int, user_id uuid, username text, display_name text,
               points int, weighins int, diet_days int, streak int, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b record;
  tz text := public.app_tz();
  d_start date;
  d_end date;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into b from public.period_bounds(p_period, 0);
  d_start := case when isfinite(b.start_at) then (b.start_at at time zone tz)::date else '-infinity'::date end;
  d_end   := case when isfinite(b.end_at)   then (b.end_at   at time zone tz)::date else 'infinity'::date end;
  return query
  with agg as (
    select w.user_id as u,
           sum(w.points)::int as pts,
           count(*) filter (where w.kind = 'weighin')::int as wi,
           count(*) filter (where w.kind = 'diet')::int as dd
    from public.wellness_points w
    where w.user_id in (select public.circle_of(uid)) and w.day >= d_start and w.day < d_end
    group by w.user_id
  )
  select (rank() over (order by coalesce(a.pts, 0) desc, coalesce(a.wi, 0) desc))::int,
         p.id, p.username, p.display_name,
         coalesce(a.pts, 0), coalesce(a.wi, 0), coalesce(a.dd, 0),
         public.weighin_streak(p.id),
         (p.id = uid)
  from public.profiles p left join agg a on a.u = p.id
  where p.id in (select public.circle_of(uid))
  order by 1, p.username;
end
$$;

revoke execute on function
  public.weighin_streak(uuid), public.log_weight(numeric), public.claim_wellness(),
  public.my_wellness(), public.wellness_leaderboard(text)
from public, anon, authenticated;

grant execute on function
  public.log_weight(numeric), public.claim_wellness(), public.my_wellness(), public.wellness_leaderboard(text)
to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — link d'invito per aggiungere amici
--
-- Di solito NON serve a mano: è già dentro supabase/setup.sql (il file unico). Si può rieseguire senza danni.
--
-- Ognuno ha un codice personale (12 caratteri casuali, impossibili da indovinare). Il link
-- https://tuo-sito/?invite=CODICE si manda su WhatsApp: chi lo apre e accede (o si registra) diventa
-- amico di chi l'ha mandato, senza cercare il nome utente. Chi ha mandato il link può cambiarlo quando vuole
-- (il vecchio smette di funzionare). Chi non ha il link non può vedere né indovinare il codice.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.invite_codes (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  code       text not null unique check (code ~ '^[a-f0-9]{12}$'),
  uses       int  not null default 0,
  created_at timestamptz not null default now()
);

alter table public.invite_codes enable row level security;
revoke all on public.invite_codes from anon, authenticated;

-- Un codice nuovo, casuale e non ancora usato (non chiamabile dall'app)
create or replace function public.new_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare c text;
begin
  loop
    c := substr(md5(random()::text || gen_random_uuid()::text || clock_timestamp()::text), 1, 12);
    exit when not exists (select 1 from public.invite_codes where code = c);
  end loop;
  return c;
end
$$;

-- Il mio codice (lo crea la prima volta)
create or replace function public.get_my_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select code into c from public.invite_codes where user_id = uid;
  if c is null then
    insert into public.invite_codes (user_id, code) values (uid, public.new_invite_code())
    on conflict (user_id) do nothing;
    select code into c from public.invite_codes where user_id = uid;
  end if;
  return c;
end
$$;

-- Cambia il mio codice: il link di prima smette di funzionare
create or replace function public.regenerate_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c text := public.new_invite_code();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  insert into public.invite_codes (user_id, code) values (uid, c)
  on conflict (user_id) do update set code = excluded.code, uses = 0, created_at = now();
  return c;
end
$$;

-- Chi ti ha invitato? Si può chiamare anche senza essere registrati (serve alla pagina di accesso).
-- Restituisce solo il nome visualizzato, e solo a chi ha già il codice.
create or replace function public.invite_preview(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('display_name', p.display_name)
  from public.invite_codes i join public.profiles p on p.id = i.user_id
  where lower(trim(p_code)) ~ '^[a-f0-9]{12}$' and i.code = lower(trim(p_code))
$$;

-- Accetta un invito: diventate amici (subito, senza dover accettare una richiesta).
-- Risultato: accepted | already_friends | self | not_found
create or replace function public.accept_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_code text := lower(trim(coalesce(p_code, '')));
  owner uuid;
  fid uuid;
  fstatus text;
  who record;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if v_code !~ '^[a-f0-9]{12}$' then return jsonb_build_object('result', 'not_found'); end if;

  select user_id into owner from public.invite_codes where invite_codes.code = v_code;
  if owner is null then return jsonb_build_object('result', 'not_found'); end if;
  select username, display_name into who from public.profiles where id = owner;
  if owner = uid then return jsonb_build_object('result', 'self', 'display_name', who.display_name, 'username', who.username); end if;

  select f.id, f.status into fid, fstatus from public.friendships f
  where (f.requester_id = uid and f.addressee_id = owner) or (f.requester_id = owner and f.addressee_id = uid);

  if fid is not null and fstatus = 'accepted' then
    return jsonb_build_object('result', 'already_friends', 'display_name', who.display_name, 'username', who.username);
  end if;

  if fid is not null then
    update public.friendships set status = 'accepted' where id = fid;   -- c'era una richiesta in attesa: ora è accettata
  else
    insert into public.friendships (requester_id, addressee_id, status) values (uid, owner, 'accepted');
  end if;
  update public.invite_codes set uses = uses + 1 where user_id = owner;
  return jsonb_build_object('result', 'accepted', 'display_name', who.display_name, 'username', who.username);
end
$$;

revoke execute on function
  public.new_invite_code(), public.get_my_invite_code(), public.regenerate_invite_code(),
  public.invite_preview(text), public.accept_invite(text)
from public, anon, authenticated;

grant execute on function
  public.get_my_invite_code(), public.regenerate_invite_code(), public.accept_invite(text)
to authenticated;
-- l'anteprima ("Marco ti ha invitato") si vede già nella pagina di accesso
grant execute on function public.invite_preview(text) to anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- FitArena — sfide tra amici
--
-- Di solito NON serve a mano: è già dentro supabase/setup.sql (il file unico). Si può rieseguire senza danni.
--
-- Una sfida: un esercizio (o "tutti", a punti), una durata, e un gruppo di amici invitati. Vince chi fa di più
-- nel periodo: ripetizioni valide (esercizi a ripetizioni), secondi (plank) oppure punti (tutti gli esercizi).
-- I punteggi si calcolano dagli allenamenti già salvati (che il database ha verificato): nessuno li scrive a mano.
-- Come per il resto, le tabelle non si toccano direttamente: tutto passa da funzioni.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.challenges (
  id         uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  -- null = tutti gli esercizi (si contano i punti)
  exercise   text references public.exercise_rules (exercise),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists challenges_creator on public.challenges (creator_id, created_at desc);

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
  primary key (challenge_id, user_id)
);
create index if not exists challenge_members_user on public.challenge_members (user_id);

alter table public.challenges        enable row level security;
alter table public.challenge_members enable row level security;
revoke all on public.challenges, public.challenge_members from anon, authenticated;

-- Crea una sfida e invita degli amici (per nome utente). Solo i propri amici si possono invitare.
create or replace function public.create_challenge(p_exercise text, p_days int, p_usernames text[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cid uuid;
  invitee uuid;
  uname text;
  invited int := 0;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_days is null or p_days not between 1 and 30 then raise exception 'invalid_values'; end if;
  if p_exercise is not null and not exists (select 1 from public.exercise_rules where exercise = p_exercise) then
    raise exception 'unknown_exercise';
  end if;
  if p_usernames is null or coalesce(array_length(p_usernames, 1), 0) not between 1 and 10 then
    raise exception 'invalid_values';
  end if;
  if (select count(*) from public.challenges c where c.creator_id = uid and c.ends_at > now())
       >= public.setting_int('max_active_challenges', 5) then
    raise exception 'too_many_challenges';
  end if;

  insert into public.challenges (creator_id, exercise, ends_at)
  values (uid, p_exercise, now() + make_interval(days => p_days))
  returning id into cid;
  insert into public.challenge_members (challenge_id, user_id, status) values (cid, uid, 'accepted');

  foreach uname in array p_usernames loop
    select p.id into invitee from public.profiles p
    where lower(p.username) = lower(trim(uname)) and p.id in (select public.circle_of(uid)) and p.id <> uid;
    if invitee is null then raise exception 'not_a_friend'; end if;
    insert into public.challenge_members (challenge_id, user_id) values (cid, invitee) on conflict do nothing;
    invited := invited + 1;
  end loop;

  return jsonb_build_object('id', cid, 'invited', invited);
end
$$;

-- Le mie sfide (in corso, in attesa di risposta, e finite da meno di 7 giorni) con la classifica di ciascuna.
create or replace function public.list_challenges() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'ends_at') desc)
    from (
      select jsonb_build_object(
        'id', c.id,
        'exercise', c.exercise,
        'label', coalesce(r.label, 'Tutti gli esercizi'),
        'metric', case when c.exercise is null then 'points' when r.kind = 'hold' then 'seconds' else 'valid_reps' end,
        'starts_at', c.starts_at,
        'ends_at', c.ends_at,
        'finished', c.ends_at <= now(),
        'creator', cp.username,
        'is_creator', c.creator_id = uid,
        'my_status', me.status,
        'members', (
          select coalesce(jsonb_agg(jsonb_build_object(
                   'user_id', x.user_id, 'username', x.username, 'display_name', x.display_name,
                   'status', x.status, 'score', x.score) order by x.score desc, x.username), '[]'::jsonb)
          from (
            select m.user_id, p.username, p.display_name, m.status,
                   case when m.status = 'accepted' then (
                     select coalesce(sum(case when c.exercise is null then w.points
                                              when r.kind = 'hold' then w.seconds
                                              else w.valid_reps end), 0)::int
                     from public.workouts w
                     where w.user_id = m.user_id and w.created_at >= c.starts_at and w.created_at < c.ends_at
                       and (c.exercise is null or w.exercise = c.exercise)
                       -- nelle sfide a ripetizioni o secondi contano solo gli allenamenti con la telecamera (quelli a mano non si possono controllare)
                       and (c.exercise is null or w.source = 'camera')
                   ) else 0 end as score
            from public.challenge_members m join public.profiles p on p.id = m.user_id
            where m.challenge_id = c.id and m.status <> 'declined'
          ) x
        )
      ) as item
      from public.challenges c
      join public.challenge_members me on me.challenge_id = c.id and me.user_id = uid and me.status <> 'declined'
      join public.profiles cp on cp.id = c.creator_id
      left join public.exercise_rules r on r.exercise = c.exercise
      -- inviti mai accettati: spariscono quando la sfida finisce; quelle a cui partecipo restano 7 giorni
      where c.ends_at > now() - interval '7 days' and (me.status = 'accepted' or c.ends_at > now())
    ) t
  ), '[]'::jsonb);
end
$$;

create or replace function public.respond_challenge(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  update public.challenge_members m
     set status = case when p_accept then 'accepted' else 'declined' end
   where m.challenge_id = p_id and m.user_id = uid and m.status = 'invited'
     and exists (select 1 from public.challenges c where c.id = p_id and c.ends_at > now());
end
$$;

-- Esce da una sfida; chi l'ha creata la annulla per tutti.
create or replace function public.leave_challenge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.challenges c where c.id = p_id and c.creator_id = uid) then
    delete from public.challenges where id = p_id;
  else
    delete from public.challenge_members where challenge_id = p_id and user_id = uid;
  end if;
end
$$;

revoke execute on function
  public.create_challenge(text, int, text[]), public.list_challenges(),
  public.respond_challenge(uuid, boolean), public.leave_challenge(uuid)
from public, anon, authenticated;

grant execute on function
  public.create_challenge(text, int, text[]), public.list_challenges(),
  public.respond_challenge(uuid, boolean), public.leave_challenge(uuid)
to authenticated;

-- ════════════════════════════════════════════════════════════════════
-- FILE GENERATO da GAME.md con `npm run game:sql`: NON modificarlo a mano.
-- Esegui: Dashboard Supabase → SQL Editor → incolla → Run (si può rieseguire).
-- ════════════════════════════════════════════════════════════════════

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

-- ───────────── Controllo finale ─────────────
select
  (select count(*) from public.exercise_rules) as esercizi,
  (select count(*) from public.levels)          as livelli,
  (select count(*) from public.badges)          as badge,
  (select count(*) from public.game_settings)   as impostazioni,
  'tutto pronto: ora puoi usare l''app' as esito;
