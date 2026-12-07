-- PP2027 — compteur de joueurs. À exécuter après invite.sql.
-- Ajoute « pickedCount » aux résultats : le nombre de joueurs qui ont déjà inscrit au moins un artiste.
-- Seul un nombre est renvoyé avant la publication, jamais les noms ni les pronos.

create or replace function public.pp2027_results(p_code text default null, p_token text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_published boolean;
  v_admin boolean := pp2027_is_admin(p_code);
  v_picked int := (select count(*) from pp2027_players where coalesce(cardinality(picks), 0) > 0);
begin
  if not v_admin and not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
  select published into v_published from pp2027_state where id = 1;
  if not coalesce(v_published, false) and not v_admin then
    return json_build_object(
      'published', false,
      'playerCount', (select count(*) from pp2027_players),
      'pickedCount', v_picked
    );
  end if;
  return json_build_object(
    'published', coalesce(v_published, false),
    'admin', v_admin,
    'playerCount', (select count(*) from pp2027_players),
    'pickedCount', v_picked,
    'lineup', coalesce((select json_agg(json_build_object('key', artist_key, 'name', name, 'tier', tier) order by position, name) from pp2027_lineup), '[]'),
    'aliases', coalesce((select json_object_agg(pick_key, artist_key) from pp2027_aliases), '{}'),
    'players', coalesce((select json_agg(json_build_object('pseudo', pseudo, 'picks', picks) order by lower(pseudo)) from pp2027_players), '[]')
  );
end $$;

revoke all on function public.pp2027_results(text, text) from public;
grant execute on function public.pp2027_results(text, text) to anon, authenticated;
