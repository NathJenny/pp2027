-- PP2027 — avancement des joueurs avant les résultats : pseudo et nombre d'artistes, jamais les noms.
-- Réservé aux joueurs inscrits (clé de l'appareil). À exécuter après payments.sql.
create or replace function public.pp2027_progress(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
  return coalesce((
    select json_agg(json_build_object('pseudo', pseudo, 'count', n) order by n desc, lower(pseudo))
      from (
        select pseudo, (select count(*) from unnest(coalesce(picks, '{}')) as x where btrim(x) <> '') as n
          from pp2027_players
      ) t
  ), '[]');
end $$;
revoke all on function public.pp2027_progress(text) from public;
grant execute on function public.pp2027_progress(text) to anon, authenticated;
