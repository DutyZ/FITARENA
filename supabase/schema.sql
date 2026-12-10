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
