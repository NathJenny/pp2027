-- PP2027 — changement du code admin depuis la page admin.
-- Il faut connaître le code actuel. Le nouveau code n'est jamais stocké en clair : seulement son empreinte.
create or replace function public.pp2027_admin_set_code(p_code text, p_new text)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform pp2027_require_admin(p_code);
  if length(btrim(coalesce(p_new, ''))) < 6 then raise exception 'Le nouveau code doit faire au moins 6 caractères.'; end if;
  if btrim(p_new) = 'CHOISIS-UN-CODE' then raise exception 'Choisis un autre code.'; end if;
  update pp2027_admin set code_hash = pp2027_hash(btrim(p_new)) where id = 1;
  return json_build_object('ok', true);
end $$;
revoke all on function public.pp2027_admin_set_code(text, text) from public;
grant execute on function public.pp2027_admin_set_code(text, text) to anon, authenticated;
