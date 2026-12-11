-- PP2027 — outils admin : renommer un joueur, message d'annonce sur la page d'accueil.
-- À exécuter après payments.sql.

-- Renommer un joueur (ne compte pas comme son changement de pseudo à lui).
create or replace function public.pp2027_admin_rename_player(p_code text, p_pseudo text, p_new text)
returns json language plpgsql security definer set search_path = public as $$
declare v_new text := pp2027_clean_pseudo(p_new);
begin
  perform pp2027_require_admin(p_code);
  if exists (select 1 from pp2027_players where lower(pseudo) = lower(v_new) and lower(pseudo) <> lower(p_pseudo)) then
    raise exception 'pseudo_taken';
  end if;
  update pp2027_players set pseudo = v_new, updated_at = now() where lower(pseudo) = lower(p_pseudo);
  return pp2027_results(p_code);
end $$;

-- Message d'annonce : vide = rien affiché.
alter table public.pp2027_state add column if not exists message text not null default '';

create or replace function public.pp2027_message()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select message from pp2027_state where id = 1), '')
$$;

create or replace function public.pp2027_admin_set_message(p_code text, p_message text)
returns text language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_message, ''));
begin
  perform pp2027_require_admin(p_code);
  if char_length(v) > 280 then raise exception 'Message trop long (280 caractères au plus).'; end if;
  update pp2027_state set message = v, updated_at = now() where id = 1;
  return v;
end $$;

revoke all on function public.pp2027_admin_rename_player(text, text, text), public.pp2027_message(),
  public.pp2027_admin_set_message(text, text) from public;
grant execute on function public.pp2027_admin_rename_player(text, text, text), public.pp2027_message(),
  public.pp2027_admin_set_message(text, text) to anon, authenticated;
