-- PP2027 — suppression d'un joueur depuis l'admin. À exécuter après payments.sql.
-- Supprime définitivement le joueur (pseudo, liste, paiement). Son appareil perd l'accès :
-- il devra se réinscrire avec le mot de passe du jeu.

create or replace function public.pp2027_admin_delete_player(p_code text, p_pseudo text)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  delete from pp2027_players where lower(pseudo) = lower(p_pseudo);
  return pp2027_results(p_code);
end $$;

revoke all on function public.pp2027_admin_delete_player(text, text) from public;
grant execute on function public.pp2027_admin_delete_player(text, text) to anon, authenticated;
