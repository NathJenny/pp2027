-- PP2027 — suivi des paiements TWINT. À exécuter après stats.sql.
-- L'admin coche « payé » pour chaque joueur. Les joueurs voient seulement le montant de la cagnotte,
-- jamais qui a payé.

alter table public.pp2027_players add column if not exists paid boolean not null default false;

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
    'lineup', coalesce((select json_agg(json_build_object('key', artist_key, 'name', name, 'tier', tier) order by position, name) from pp2027_lineup), '[]'),
    'aliases', coalesce((select json_object_agg(pick_key, artist_key) from pp2027_aliases), '{}'),
    'players', coalesce((select json_agg(
        case when v_admin
          then json_build_object('pseudo', pseudo, 'picks', picks, 'paid', paid)
          else json_build_object('pseudo', pseudo, 'picks', picks)
        end order by lower(pseudo)) from pp2027_players), '[]')
  );
end $$;

create or replace function public.pp2027_admin_set_paid(p_code text, p_pseudo text, p_paid boolean)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  update pp2027_players set paid = coalesce(p_paid, false) where lower(pseudo) = lower(p_pseudo);
  return pp2027_results(p_code);
end $$;

revoke all on function public.pp2027_results(text, text), public.pp2027_admin_set_paid(text, text, boolean) from public;
grant execute on function public.pp2027_results(text, text), public.pp2027_admin_set_paid(text, text, boolean) to anon, authenticated;
