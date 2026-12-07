-- PP2027 — résultats : programmation officielle, correspondances de noms, publication.
-- À exécuter après schema.sql. Tables fermées (RLS sans politique), accès par fonctions.
-- Les clés de noms (artist_key, pick_key) sont calculées par le site (PP.artistKey) :
-- minuscules, sans accents, ponctuation ni « The » initial.

-- Code admin (une seule ligne). Nathan le définit lui-même, voir la fin du fichier.
create table if not exists public.pp2027_admin (
  id int primary key default 1 check (id = 1),
  code_hash text not null
);

-- Programmation officielle. tier = niveau dans la base PP2027 (null = hors base, 5 points).
create table if not exists public.pp2027_lineup (
  artist_key text primary key,
  name text not null,
  tier smallint check (tier between 1 and 4),
  position int not null default 0
);

-- Correspondances validées à la main : un nom tapé par un joueur = un artiste de la programmation.
create table if not exists public.pp2027_aliases (
  pick_key text primary key,
  artist_key text not null references public.pp2027_lineup (artist_key) on delete cascade
);

-- Publication des résultats.
create table if not exists public.pp2027_state (
  id int primary key default 1 check (id = 1),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.pp2027_state (id) values (1) on conflict (id) do nothing;

alter table public.pp2027_admin enable row level security;
alter table public.pp2027_lineup enable row level security;
alter table public.pp2027_aliases enable row level security;
alter table public.pp2027_state enable row level security;
revoke all on public.pp2027_admin, public.pp2027_lineup, public.pp2027_aliases, public.pp2027_state
  from anon, authenticated;

create or replace function public.pp2027_is_admin(p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  -- Le code d'exemple du script n'ouvre jamais l'admin.
  select coalesce(p_code, '') not in ('', 'CHOISIS-UN-CODE')
     and exists (select 1 from pp2027_admin where code_hash = pp2027_hash(p_code))
$$;

create or replace function public.pp2027_require_admin(p_code text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not pp2027_is_admin(p_code) then raise exception 'forbidden'; end if;
end $$;

-- Résultats. Avant publication : seulement le nombre de joueurs (sauf pour l'admin).
-- Après publication : programmation, correspondances et pronos de chacun ; le site calcule les points.
create or replace function public.pp2027_results(p_code text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_published boolean;
  v_admin boolean := pp2027_is_admin(p_code);
begin
  select published into v_published from pp2027_state where id = 1;
  if not coalesce(v_published, false) and not v_admin then
    return json_build_object(
      'published', false,
      'playerCount', (select count(*) from pp2027_players)
    );
  end if;
  return json_build_object(
    'published', coalesce(v_published, false),
    'admin', v_admin,
    'playerCount', (select count(*) from pp2027_players),
    'lineup', coalesce((select json_agg(json_build_object('key', artist_key, 'name', name, 'tier', tier) order by position, name) from pp2027_lineup), '[]'),
    'aliases', coalesce((select json_object_agg(pick_key, artist_key) from pp2027_aliases), '{}'),
    'players', coalesce((select json_agg(json_build_object('pseudo', pseudo, 'picks', picks) order by lower(pseudo)) from pp2027_players), '[]')
  );
end $$;

-- Remplace la programmation (les correspondances des artistes conservés sont gardées).
-- p_lineup : [{ "key": "...", "name": "...", "tier": 1..4 | null }, ...]
create or replace function public.pp2027_admin_set_lineup(p_code text, p_lineup json)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  delete from pp2027_lineup
   where artist_key not in (
     select e.v ->> 'key' from json_array_elements(coalesce(p_lineup, '[]')) as e(v)
      where e.v ->> 'key' is not null
   );
  insert into pp2027_lineup (artist_key, name, tier, position)
    select distinct on (x.key) x.key, x.name, case when x.tier between 1 and 4 then x.tier end, x.ord
      from (
        select e.v ->> 'key' as key, btrim(e.v ->> 'name') as name,
               (e.v ->> 'tier')::smallint as tier, e.ord
          from json_array_elements(coalesce(p_lineup, '[]')) with ordinality as e(v, ord)
      ) x
     where coalesce(x.key, '') <> '' and coalesce(x.name, '') <> ''
     order by x.key, x.ord
  on conflict (artist_key) do update
    set name = excluded.name, tier = excluded.tier, position = excluded.position;
  return pp2027_results(p_code);
end $$;

-- Valide (ou annule, si p_artist_key est null) une correspondance de nom.
create or replace function public.pp2027_admin_set_alias(p_code text, p_pick_key text, p_artist_key text)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  if p_artist_key is null then
    delete from pp2027_aliases where pick_key = p_pick_key;
  else
    insert into pp2027_aliases (pick_key, artist_key) values (p_pick_key, p_artist_key)
    on conflict (pick_key) do update set artist_key = excluded.artist_key;
  end if;
  return pp2027_results(p_code);
end $$;

-- Publie ou masque les résultats.
create or replace function public.pp2027_admin_publish(p_code text, p_published boolean)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  update pp2027_state set published = coalesce(p_published, false), updated_at = now() where id = 1;
  return pp2027_results(p_code);
end $$;

revoke all on function public.pp2027_is_admin(text), public.pp2027_require_admin(text),
  public.pp2027_results(text), public.pp2027_admin_set_lineup(text, json),
  public.pp2027_admin_set_alias(text, text, text), public.pp2027_admin_publish(text, boolean)
  from public;
grant execute on function public.pp2027_results(text), public.pp2027_admin_set_lineup(text, json),
  public.pp2027_admin_set_alias(text, text, text), public.pp2027_admin_publish(text, boolean)
  to anon, authenticated;

-- Code admin : remplace CHOISIS-UN-CODE par un code long, connu de toi seul, puis exécute.
-- (Pour le changer plus tard, relance seulement cette instruction avec le nouveau code.)
insert into public.pp2027_admin (id, code_hash) values (1, public.pp2027_hash('CHOISIS-UN-CODE'))
on conflict (id) do update set code_hash = excluded.code_hash;
