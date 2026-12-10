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
