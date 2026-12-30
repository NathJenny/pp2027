-- PP2027 — paiement visible par le joueur, numéro TWINT réservé aux inscrits, tendances sans noms.
-- À exécuter après paid-only.sql. Aucune donnée existante n'est modifiée ni supprimée.
--
-- Niveaux : la base ne connaît pas le niveau des artistes (il est dans data/idx/). Le site du joueur envoie donc
-- le niveau de ses propres cases (0 = vide, 1 à 4, 5 = hors base). Ils ne servent qu'à l'encart « Les tendances »,
-- jamais au calcul des points.

alter table public.pp2027_state add column if not exists twint text not null default '';

alter table public.pp2027_players
  add column if not exists pick_tiers smallint[],
  add column if not exists pick_tiers_for text; -- empreinte de la liste dont viennent les niveaux

-- Le joueur sait s'il a payé, où payer, et si ses niveaux correspondent à sa liste actuelle.
create or replace function public.pp2027_player_json(p public.pp2027_players)
returns json language sql stable as $$
  select json_build_object(
    'pseudo', p.pseudo,
    'pseudoChanged', p.pseudo_changed,
    'picks', p.picks,
    'deadline', public.pp2027_deadline(),
    'hasPassword', p.password_hash is not null,
    'paid', p.paid,
    'twint', (select s.twint from public.pp2027_state s where s.id = 1),
    'tiersOk', p.pick_tiers_for is not distinct from md5(p.picks::text)
  )
$$;

-- Numéro TWINT pour la relance de l'admin.
create or replace function public.pp2027_admin_twint(p_code text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  return (select twint from pp2027_state where id = 1);
end $$;

-- Niveaux des cases du joueur. Ignorés si la liste a changé entre-temps.
create or replace function public.pp2027_set_tiers(p_token text, p_picks text[], p_tiers int[])
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
  if p_picks is null or p_tiers is null
     or cardinality(p_picks) > 20 or cardinality(p_tiers) <> cardinality(p_picks)
     or exists (select 1 from unnest(p_tiers) as t(x) where x is null or x not between 0 and 5) then
    return false;
  end if;
  update pp2027_players
     set pick_tiers = p_tiers::smallint[], pick_tiers_for = md5(picks::text)
   where token_hash = pp2027_hash(p_token) and picks = p_picks;
  return found;
end $$;

-- Tendances : uniquement des nombres, jamais un nom d'artiste ni un pseudo.
-- Rien avant 3 joueurs, sinon on devinerait la liste de quelqu'un.
create or replace function public.pp2027_trends(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_players int;
begin
  if not exists (select 1 from pp2027_players where token_hash = pp2027_hash(p_token)) then
    raise exception 'unknown_player';
  end if;
  select count(*) into v_players from pp2027_players
   where pick_tiers_for = md5(picks::text) and exists (select 1 from unnest(pick_tiers) as t(x) where x > 0);
  if v_players < 3 then return json_build_object('players', v_players); end if;

  return (
    with raw as (
      select p.id, u.tier, u.ord, lower(normalize(u.pick, NFD)) as pick
        from pp2027_players p, unnest(p.picks, p.pick_tiers) with ordinality as u(pick, tier, ord)
       where p.pick_tiers_for = md5(p.picks::text) and u.tier > 0
    ), cases as (
      -- Même rapprochement des noms que PP.artistKey : sans accents, ponctuation ni « The » initial.
      select id, tier, ord, coalesce(
        nullif(regexp_replace(regexp_replace(replace(replace(replace(replace(replace(
          translate(pick, 'øłđðı', 'olddi'), 'œ', 'oe'), 'æ', 'ae'), 'ß', 'ss'), 'þ', 'th'), '&', ' and '),
          '^the\s+', ''), '[^a-z0-9]+', '', 'g'), ''),
        pick) as key
        from raw
    ), artists as (
      select key, count(distinct id)::int as n, min(tier) as tier from cases group by key
    ), per_player as (
      select id, tier, count(*)::int as n from cases group by id, tier
    ), records as (
      select tier, n, count(*)::int as who, row_number() over (partition by tier order by n desc) as r
        from per_player group by tier, n
    )
    select json_build_object(
      'players', v_players,
      'totals', (select json_object_agg(tier, n) from (select tier, count(*) as n from cases group by tier) t),
      'distinct', (select count(*) from artists),
      'alone', (select count(*) from artists where n = 1),
      'top', (select json_build_object('count', n, 'tier', tier) from artists where n > 1 order by n desc, tier desc limit 1),
      'records', (select json_object_agg(tier, json_build_object('n', n, 'who', who)) from records where r = 1),
      'hearts', (select count(*) from cases where ord <= 3),
      'heartStars', (select count(*) from cases where ord <= 3 and tier = 1)
    )
  );
end $$;

revoke all on function public.pp2027_admin_twint(text), public.pp2027_set_tiers(text, text[], int[]),
  public.pp2027_trends(text) from public;
grant execute on function public.pp2027_admin_twint(text), public.pp2027_set_tiers(text, text[], int[]),
  public.pp2027_trends(text) to anon, authenticated;

-- Numéro TWINT : remplace TON-NUMERO par le vrai avant d'exécuter (jamais dans ce fichier, le dépôt est public).
update public.pp2027_state set twint = 'TON-NUMERO' where id = 1;
