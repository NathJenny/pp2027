-- PP2027 — seuls les joueurs qui ont payé comptent dans les résultats. À exécuter après accounts.sql.
-- Une fois les résultats publiés, les joueurs ne reçoivent que les listes des joueurs payés
-- (classement, gains, trophées et bonus « seul contre tous »).
-- L'admin reçoit toujours tout le monde. Aucune donnée n'est modifiée ni supprimée.
-- 'me' : pseudo et paiement du joueur qui regarde, pour lui dire s'il n'est pas dans le classement.

create or replace function public.pp2027_results(p_code text default null, p_token text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_published boolean;
  v_admin boolean := pp2027_is_admin(p_code);
  v_picked int := (select count(*) from pp2027_players where coalesce(cardinality(picks), 0) > 0);
  v_paid int := (select count(*) from pp2027_players where paid);
begin
  if not v_admin and not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
  select published into v_published from pp2027_state where id = 1;
  if not coalesce(v_published, false) and not v_admin then
    return json_build_object(
      'published', false,
      'playerCount', (select count(*) from pp2027_players),
      'pickedCount', v_picked,
      'paidCount', v_paid
    );
  end if;
  return json_build_object(
    'published', coalesce(v_published, false),
    'admin', v_admin,
    'playerCount', (select count(*) from pp2027_players),
    'pickedCount', v_picked,
    'paidCount', v_paid,
    'me', (select json_build_object('pseudo', pseudo, 'paid', paid) from pp2027_players
            where token_hash = pp2027_hash(p_token)),
    'lineup', coalesce((select json_agg(json_build_object('key', artist_key, 'name', name, 'tier', tier) order by position, name) from pp2027_lineup), '[]'),
    'aliases', coalesce((select json_object_agg(pick_key, artist_key) from pp2027_aliases), '{}'),
    'players', coalesce((select json_agg(
        case when v_admin
          then json_build_object('pseudo', pseudo, 'picks', picks, 'paid', paid)
          else json_build_object('pseudo', pseudo, 'picks', picks)
        end order by lower(pseudo)) from pp2027_players where v_admin or paid), '[]')
  );
end $$;

revoke all on function public.pp2027_results(text, text) from public;
grant execute on function public.pp2027_results(text, text) to anon, authenticated;
