-- PP2027 — comptes : pseudo + mot de passe, pour retrouver ses pronos sur n'importe quel appareil.
-- À exécuter après admin-tools.sql.
--
-- Principe : chaque joueur garde sa clé secrète d'appareil (token). Quand il choisit un mot de passe,
-- on stocke :
--   - password_hash : le mot de passe haché (bcrypt), pour vérifier la connexion ;
--   - token_box     : sa clé chiffrée avec son mot de passe. À la connexion sur un autre appareil,
--                     le bon mot de passe la déchiffre et la renvoie : les deux appareils partagent la même clé.
-- Ni le mot de passe ni la clé ne sont lisibles en clair dans la base.
-- Après 5 essais ratés, le compte est bloqué 15 minutes.

alter table public.pp2027_players
  add column if not exists password_hash text,
  add column if not exists token_box bytea,
  add column if not exists failed_logins int not null default 0,
  add column if not exists locked_until timestamptz;

-- Le joueur sait désormais s'il a un mot de passe.
create or replace function public.pp2027_player_json(p public.pp2027_players)
returns json language sql stable as $$
  select json_build_object(
    'pseudo', p.pseudo,
    'pseudoChanged', p.pseudo_changed,
    'picks', p.picks,
    'deadline', public.pp2027_deadline(),
    'hasPassword', p.password_hash is not null
  )
$$;

create or replace function public.pp2027_check_password(p_password text)
returns void language plpgsql immutable as $$
begin
  if char_length(coalesce(p_password, '')) < 6 then raise exception 'password_too_short'; end if;
  if char_length(p_password) > 72 then raise exception 'password_too_long'; end if;
end $$;

-- Inscription : le mot de passe est facultatif côté base (les anciennes pages ne l'envoient pas),
-- mais le site le demande toujours.
drop function if exists public.pp2027_register(text, text);

create or replace function public.pp2027_register(p_pseudo text, p_invite text, p_password text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pseudo text;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_player pp2027_players;
begin
  if coalesce(p_invite, '') in ('', 'CHOISIS-UN-MOT-DE-PASSE')
     or not exists (select 1 from pp2027_invite where code_hash = pp2027_hash(btrim(p_invite))) then
    raise exception 'bad_invite';
  end if;
  v_pseudo := pp2027_clean_pseudo(p_pseudo);
  if p_password is not null then perform pp2027_check_password(p_password); end if;
  if now() >= pp2027_deadline() then raise exception 'closed'; end if;
  if exists (select 1 from pp2027_players where lower(pseudo) = lower(v_pseudo)) then
    raise exception 'pseudo_taken';
  end if;
  insert into pp2027_players (token_hash, pseudo, password_hash, token_box)
  values (
    pp2027_hash(v_token), v_pseudo,
    case when p_password is null then null else extensions.crypt(p_password, extensions.gen_salt('bf', 8)) end,
    case when p_password is null then null else extensions.pgp_sym_encrypt(v_token, p_password) end
  )
  returning * into v_player;
  return json_build_object('token', v_token, 'player', pp2027_player_json(v_player));
end $$;

-- Choisir ou changer son mot de passe (depuis l'appareil déjà inscrit).
create or replace function public.pp2027_set_password(p_token text, p_password text)
returns json language plpgsql security definer set search_path = public as $$
declare v_player pp2027_players;
begin
  perform pp2027_check_password(p_password);
  update pp2027_players
     set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 8)),
         token_box = extensions.pgp_sym_encrypt(p_token, p_password),
         failed_logins = 0, locked_until = null, updated_at = now()
   where token_hash = pp2027_hash(p_token)
  returning * into v_player;
  if not found then raise exception 'unknown_player'; end if;
  return pp2027_player_json(v_player);
end $$;

-- Connexion : renvoie la clé du joueur, ou {"error": ...}.
-- Les échecs ne lèvent pas d'exception, sinon le compteur d'essais serait annulé avec la transaction.
create or replace function public.pp2027_login(p_pseudo text, p_password text)
returns json language plpgsql security definer set search_path = public as $$
declare v_player pp2027_players;
begin
  select * into v_player from pp2027_players
   where lower(pseudo) = lower(regexp_replace(btrim(coalesce(p_pseudo, '')), '\s+', ' ', 'g'))
   for update;
  if not found or v_player.password_hash is null then
    return json_build_object('error', 'bad_login');
  end if;
  if v_player.locked_until is not null and v_player.locked_until > now() then
    return json_build_object('error', 'too_many_tries');
  end if;
  if extensions.crypt(coalesce(p_password, ''), v_player.password_hash) <> v_player.password_hash then
    if v_player.failed_logins + 1 >= 5 then
      update pp2027_players set failed_logins = 0, locked_until = now() + interval '15 minutes' where id = v_player.id;
      return json_build_object('error', 'too_many_tries');
    end if;
    update pp2027_players set failed_logins = failed_logins + 1 where id = v_player.id;
    return json_build_object('error', 'bad_login');
  end if;
  update pp2027_players set failed_logins = 0, locked_until = null where id = v_player.id;
  return json_build_object(
    'token', extensions.pgp_sym_decrypt(v_player.token_box, p_password),
    'player', pp2027_player_json(v_player)
  );
end $$;

-- Admin : mot de passe oublié. Donne un nouveau mot de passe provisoire au joueur
-- (les appareils déjà connectés sont déconnectés).
create or replace function public.pp2027_admin_reset_password(p_code text, p_pseudo text, p_new text)
returns void language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform pp2027_require_admin(p_code);
  perform pp2027_check_password(p_new);
  update pp2027_players
     set token_hash = pp2027_hash(v_token),
         password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 8)),
         token_box = extensions.pgp_sym_encrypt(v_token, p_new),
         failed_logins = 0, locked_until = null, updated_at = now()
   where lower(pseudo) = lower(p_pseudo);
  if not found then raise exception 'unknown_player'; end if;
end $$;

revoke all on function public.pp2027_check_password(text) from public;
revoke all on function public.pp2027_register(text, text, text), public.pp2027_set_password(text, text),
  public.pp2027_login(text, text), public.pp2027_admin_reset_password(text, text, text) from public;
grant execute on function public.pp2027_register(text, text, text), public.pp2027_set_password(text, text),
  public.pp2027_login(text, text), public.pp2027_admin_reset_password(text, text, text) to anon, authenticated;
