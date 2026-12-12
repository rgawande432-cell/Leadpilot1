-- Correct the AC alias boundary without changing buyer-request qualification or privacy behavior.
-- "AC" must be a standalone token; it must never be extracted from "Back Office".
create or replace function public.urbanleads_normalize_category(p_value text)
returns text
language plpgsql
immutable
strict
set search_path = pg_catalog
as $$
declare
  v_value text := lower(p_value);
begin
  -- AC and common repair/service phrases are handled with explicit non-alphanumeric boundaries.
  v_value := regexp_replace(v_value, '(^|[^[:alnum:]])ac([ -]?(service|repair|technician|installation))?([^[:alnum:]]|$)', E'\\1 airconditioning \\4', 'gi');

  v_value := regexp_replace(v_value, '\m(air[ -]?conditioning([ -]?(service|repair|technician))?|air[ -]?conditioner([ -]?(service|repair))?|hvac([ -]?(service|repair))?)\M', ' airconditioning ', 'gi');
  v_value := regexp_replace(v_value, '\m(smart[ -]?phone([ -]?(repair|service))?|cell[ -]?phone([ -]?(repair|service))?|mobile([ -]?(phone|repair|service))?)\M', ' mobilephone ', 'gi');
  v_value := regexp_replace(v_value, '\m(sofa(s)?|couch(es)?|wardrobe(s)?|cupboard(s)?|furniture)\M', ' furniture ', 'gi');
  v_value := regexp_replace(v_value, '\m(construction([ -]?(service|contractor|company))?|civil[ -]?(works|contractor|construction)|building[ -]?construction([ -]?service)?|building[ -]?contractor(s)?)\M', ' construction ', 'gi');
  v_value := regexp_replace(v_value, '\m(electrician(s)?|electrical([ -]?(service|repair|work|contractor|wiring([ -]?service)?))?|electric[ -]?(work|repair|service)|wiring[ -]?service(s)?)\M', ' electrical ', 'gi');
  v_value := regexp_replace(v_value, '\m(plumber(s)?|plumbing([ -]?(service|repair))?|pipe[ -]?(repair|fitting))\M', ' plumbing ', 'gi');
  v_value := regexp_replace(v_value, '\m(appliance(s)?([ -]?(repair|service))?|refrigerator(s)?([ -]?(repair|service))?|fridge(s)?([ -]?(repair|service))?|washing[ -]?machine(s)?([ -]?(repair|service))?|microwave(s)?([ -]?(repair|service))?)\M', ' appliances ', 'gi');
  v_value := regexp_replace(v_value, '\m(automotive([ -]?(repair|service))?|automobile([ -]?(repair|service))?|auto[ -]?(repair|service)|car([ -]?(repair|service))?|mechanic(s)?|bike([ -]?(repair|service))?)\M', ' automotive ', 'gi');
  v_value := regexp_replace(v_value, '\m(clothing|apparel|garment(s)?|readymade[ -]?garment(s)?)\M', ' clothing ', 'gi');
  v_value := regexp_replace(v_value, '[^[:alnum:]À-ÿ]+', ' ', 'g');
  return btrim(regexp_replace(v_value, '\s+', ' ', 'g'));
end;
$$;

revoke all on function public.urbanleads_normalize_category(text) from public, anon, authenticated;
grant execute on function public.urbanleads_normalize_category(text) to service_role;
