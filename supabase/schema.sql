-- PP2027 — schéma Supabase (projet partagé avec FitDaily et Favours, tables préfixées pp2027_).
-- Pas de compte : chaque appareil reçoit une clé secrète à l'inscription.
-- La table est fermée (RLS sans politique) : tout passe par les fonctions ci-dessous,
-- qui imposent le pseudo unique, le changement de pseudo unique et la clôture des pronos.

create table if not exists public.pp2027_players (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  pseudo text not null check (char_length(pseudo) between 2 and 20),
  pseudo_changed boolean not null default false,
  picks text[] not null default '{}' check (cardinality(picks) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pp2027_players_pseudo_key on public.pp2027_players (lower(pseudo));

alter table public.pp2027_players enable row level security;
revoke all on public.pp2027_players from anon, authenticated;

-- Clôture : mercredi 10 mars 2027 à 12:00, heure suisse (CET = UTC+1).
create or replace function public.pp2027_deadline()
returns timestamptz language sql immutable as $$ select timestamptz '2027-03-10 12:00:00+01' $$;

create or replace function public.pp2027_hash(p_token text)
returns text language sql immutable as $$ select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') $$;

create or replace function public.pp2027_clean_pseudo(p_pseudo text)
returns text language plpgsql immutable as $$
declare v text := regexp_replace(btrim(coalesce(p_pseudo, '')), '\s+', ' ', 'g');
begin
  if char_length(v) < 2 then raise exception 'pseudo_too_short'; end if;
  if char_length(v) > 20 then raise exception 'pseudo_too_long'; end if;
  return v;
end $$;

create or replace function public.pp2027_player_json(p public.pp2027_players)
returns json language sql stable as $$
  select json_build_object(
    'pseudo', p.pseudo,
    'pseudoChanged', p.pseudo_changed,
    'picks', p.picks,
    'deadline', public.pp2027_deadline()
  )
$$;

-- Inscription : crée le joueur et renvoie sa clé secrète (à garder sur l'appareil).
create or replace function public.pp2027_register(p_pseudo text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pseudo text := pp2027_clean_pseudo(p_pseudo);
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_player pp2027_players;
begin
  if now() >= pp2027_deadline() then raise exception 'closed'; end if;
  if exists (select 1 from pp2027_players where lower(pseudo) = lower(v_pseudo)) then
    raise exception 'pseudo_taken';
  end if;
  insert into pp2027_players (token_hash, pseudo)
  values (pp2027_hash(v_token), v_pseudo)
  returning * into v_player;
  return json_build_object('token', v_token, 'player', pp2027_player_json(v_player));
end $$;

-- Joueur courant.
create or replace function public.pp2027_me(p_token text)
returns json language plpgsql security definer set search_path = public as $$
declare v_player pp2027_players;
begin
  select * into v_player from pp2027_players where token_hash = pp2027_hash(p_token);
  if not found then raise exception 'unknown_player'; end if;
  return pp2027_player_json(v_player);
end $$;

-- Changement de pseudo : une seule fois.
create or replace function public.pp2027_rename(p_token text, p_pseudo text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pseudo text := pp2027_clean_pseudo(p_pseudo);
  v_player pp2027_players;
begin
  select * into v_player from pp2027_players where token_hash = pp2027_hash(p_token) for update;
  if not found then raise exception 'unknown_player'; end if;
  if v_player.pseudo_changed then raise exception 'already_changed'; end if;
  if v_pseudo = v_player.pseudo then raise exception 'same_pseudo'; end if;
  if exists (select 1 from pp2027_players where lower(pseudo) = lower(v_pseudo) and id <> v_player.id) then
    raise exception 'pseudo_taken';
  end if;
  update pp2027_players
     set pseudo = v_pseudo, pseudo_changed = true, updated_at = now()
   where id = v_player.id
  returning * into v_player;
  return pp2027_player_json(v_player);
end $$;

-- Enregistrement des pronos (20 noms max), refusé après la clôture.
create or replace function public.pp2027_save_picks(p_token text, p_picks text[])
returns json language plpgsql security definer set search_path = public as $$
declare
  v_picks text[];
  v_player pp2027_players;
begin
  if now() >= pp2027_deadline() then raise exception 'closed'; end if;
  select coalesce(array_agg(name order by ord), '{}') into v_picks
    from (
      select left(regexp_replace(btrim(x), '\s+', ' ', 'g'), 80) as name, ord
        from unnest(coalesce(p_picks, '{}')) with ordinality as t(x, ord)
    ) s
   where name <> '';
  if cardinality(v_picks) > 20 then raise exception 'too_many_picks'; end if;
  update pp2027_players
     set picks = v_picks, updated_at = now()
   where token_hash = pp2027_hash(p_token)
  returning * into v_player;
  if not found then raise exception 'unknown_player'; end if;
  return pp2027_player_json(v_player);
end $$;

-- Droits : seules les fonctions publiques sont appelables depuis le site.
revoke all on function public.pp2027_register(text), public.pp2027_me(text),
  public.pp2027_rename(text, text), public.pp2027_save_picks(text, text[]),
  public.pp2027_player_json(public.pp2027_players) from public;
grant execute on function public.pp2027_register(text), public.pp2027_me(text),
  public.pp2027_rename(text, text), public.pp2027_save_picks(text, text[]) to anon, authenticated;
