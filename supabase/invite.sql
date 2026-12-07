-- PP2027 — mot de passe du jeu. À exécuter après schema.sql et results.sql.
-- L'inscription demande un mot de passe commun (donné aux amis), vérifié par la base.
-- Le classement n'est lisible que par les joueurs inscrits (clé d'appareil) et par l'admin.

create table if not exists public.pp2027_invite (
  id int primary key default 1 check (id = 1),
  code_hash text not null
);
alter table public.pp2027_invite enable row level security;
revoke all on public.pp2027_invite from anon, authenticated;

-- L'ancienne inscription sans mot de passe est supprimée pour qu'on ne puisse pas la contourner.
drop function if exists public.pp2027_register(text);

create or replace function public.pp2027_register(p_pseudo text, p_invite text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pseudo text;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_player pp2027_players;
begin
  -- Le mot de passe d'exemple du script n'est jamais accepté.
  if coalesce(p_invite, '') in ('', 'CHOISIS-UN-MOT-DE-PASSE')
     or not exists (select 1 from pp2027_invite where code_hash = pp2027_hash(btrim(p_invite))) then
    raise exception 'bad_invite';
  end if;
  v_pseudo := pp2027_clean_pseudo(p_pseudo);
  if now() >= pp2027_deadline() then raise exception 'closed'; end if;
  if exists (select 1 from pp2027_players where lower(pseudo) = lower(v_pseudo)) then
    raise exception 'pseudo_taken';
  end if;
  insert into pp2027_players (token_hash, pseudo)
  values (pp2027_hash(v_token), v_pseudo)
  returning * into v_player;
  return json_build_object('token', v_token, 'player', pp2027_player_json(v_player));
end $$;

-- Résultats : réservés aux joueurs inscrits et à l'admin.
drop function if exists public.pp2027_results(text);

create or replace function public.pp2027_results(p_code text default null, p_token text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_published boolean;
  v_admin boolean := pp2027_is_admin(p_code);
begin
  if not v_admin and not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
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

revoke all on function public.pp2027_register(text, text), public.pp2027_results(text, text) from public;
grant execute on function public.pp2027_register(text, text), public.pp2027_results(text, text) to anon, authenticated;

-- Mot de passe du jeu : remplace CHOISIS-UN-MOT-DE-PASSE par celui que tu donneras à tes amis, puis exécute.
-- (Pour le changer plus tard, relance seulement cette instruction.)
insert into public.pp2027_invite (id, code_hash) values (1, public.pp2027_hash('CHOISIS-UN-MOT-DE-PASSE'))
on conflict (id) do update set code_hash = excluded.code_hash;
