-- PP2027 — cases à rôle fixe (coups de cœur 1-3, seul contre tous 4-6). À exécuter après payments.sql.
-- L'enregistrement garde la position de chaque nom : une case vide reste vide au lieu de faire
-- remonter les noms suivants. Seules les cases vides en fin de liste sont retirées.

create or replace function public.pp2027_save_picks(p_token text, p_picks text[])
returns json language plpgsql security definer set search_path = public as $$
declare
  v_picks text[];
  v_last int;
  v_player pp2027_players;
begin
  if now() >= pp2027_deadline() then raise exception 'closed'; end if;
  select coalesce(array_agg(name order by ord), '{}') into v_picks
    from (
      select left(regexp_replace(btrim(coalesce(x, '')), '\s+', ' ', 'g'), 80) as name, ord
        from unnest(coalesce(p_picks, '{}')) with ordinality as t(x, ord)
    ) s;
  -- Dernière case remplie : tout ce qui suit est retiré.
  select max(ord) into v_last
    from unnest(v_picks) with ordinality as t(x, ord)
   where x <> '';
  v_picks := coalesce(v_picks[1:v_last], '{}');
  if cardinality(v_picks) > 20 then raise exception 'too_many_picks'; end if;
  update pp2027_players
     set picks = v_picks, updated_at = now()
   where token_hash = pp2027_hash(p_token)
  returning * into v_player;
  if not found then raise exception 'unknown_player'; end if;
  return pp2027_player_json(v_player);
end $$;

revoke all on function public.pp2027_save_picks(text, text[]) from public;
grant execute on function public.pp2027_save_picks(text, text[]) to anon, authenticated;
