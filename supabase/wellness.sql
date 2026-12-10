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
