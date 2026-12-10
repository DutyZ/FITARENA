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
