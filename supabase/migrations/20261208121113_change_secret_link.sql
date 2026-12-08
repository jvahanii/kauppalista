-- Salaisen linkin vaihto: selain lukee ruokakunnan kaikki salatut tekstit, avaa ne vanhalla
-- avaimella, salaa ne uuden linkin avaimella ja siirtää kaiken uudelle koodille yhdellä
-- kertaa. Rivien tunnisteet pysyvät, joten osastot, kaupat ja vanhat listat säilyvät
-- ennallaan. Vanha linkki lakkaa toimimasta, koska vanhalle koodille ei jää mitään.

create function public.export_sealed(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  return jsonb_build_object(
    'name', (select h.name from public.households h where h.code = p_code),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'preset', d.preset))
                             from public.departments d where d.code = p_code), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name))
                        from public.stores s where s.code = p_code), '[]'::jsonb),
    'archives', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'store_name', a.store_name))
                          from public.archives a where a.code = p_code), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'qty', i.qty, 'department', i.department))
                       from public.items i where i.code = p_code), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name))
                         from public.members m where m.code = p_code), '[]'::jsonb),
    'product_departments', coalesce((select jsonb_agg(jsonb_build_object('tag', p.name_tag, 'name', p.name, 'department', p.department))
                                     from public.product_departments p where p.code = p_code), '[]'::jsonb)
  );
end $$;

create function public.rekey_household(p_code text, p_new_code text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  perform public.check_code(p_new_code);
  perform pg_advisory_xact_lock(hashtext('rekey:' || p_code));
  perform pg_advisory_xact_lock(hashtext('rekey:' || p_new_code));
  if not exists (select 1 from public.households h where h.code = p_code) then
    raise exception 'household_not_found';
  end if;
  if p_code = p_new_code
     or exists (select 1 from public.households h where h.code = p_new_code)
     or exists (select 1 from public.departments d where d.code = p_new_code)
     or exists (select 1 from public.items i where i.code = p_new_code)
     or exists (select 1 from public.members m where m.code = p_new_code) then
    raise exception 'household_exists';
  end if;

  -- Every row has to be in the new encryption: a row added meanwhile would be left unreadable.
  if exists (select 1 from public.items i where i.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'items', '[]')) x (id uuid) where x.id = i.id))
     or exists (select 1 from public.departments d where d.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'departments', '[]')) x (id uuid) where x.id = d.id))
     or exists (select 1 from public.stores s where s.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'stores', '[]')) x (id uuid) where x.id = s.id))
     or exists (select 1 from public.archives a where a.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'archives', '[]')) x (id uuid) where x.id = a.id))
     or exists (select 1 from public.members m where m.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'members', '[]')) x (id uuid) where x.id = m.id))
     or exists (select 1 from public.product_departments p where p.code = p_code and not exists (
               select 1 from jsonb_to_recordset(coalesce(p_data -> 'product_departments', '[]')) x (old_tag text) where x.old_tag = p.name_tag)) then
    raise exception 'household_changed';
  end if;

  update public.households h set code = p_new_code, name = public.check_optional_secret(p_data ->> 'name')
  where h.code = p_code;

  update public.departments d
  set code = p_new_code, name = public.check_optional_secret(x.name), preset = public.check_optional_secret(x.preset)
  from jsonb_to_recordset(p_data -> 'departments') as x (id uuid, name text, preset text)
  where d.id = x.id and d.code = p_code;

  update public.stores s set code = p_new_code, name = public.check_secret(x.name)
  from jsonb_to_recordset(p_data -> 'stores') as x (id uuid, name text)
  where s.id = x.id and s.code = p_code;

  update public.archives a set code = p_new_code, store_name = public.check_optional_secret(x.store_name)
  from jsonb_to_recordset(p_data -> 'archives') as x (id uuid, store_name text)
  where a.id = x.id and a.code = p_code;

  update public.items i
  set code = p_new_code, name = public.check_secret(x.name), qty = public.check_optional_secret(x.qty),
      department = public.check_optional_secret(x.department)
  from jsonb_to_recordset(p_data -> 'items') as x (id uuid, name text, qty text, department text)
  where i.id = x.id and i.code = p_code;

  update public.members m set code = p_new_code, name = public.check_secret(x.name), name_tag = x.tag
  from jsonb_to_recordset(p_data -> 'members') as x (id uuid, name text, tag text)
  where m.id = x.id and m.code = p_code;

  delete from public.product_departments p where p.code = p_code;
  insert into public.product_departments (code, name_tag, name, department)
  select p_new_code, x.tag, public.check_secret(x.name), public.check_optional_secret(x.department)
  from jsonb_to_recordset(coalesce(p_data -> 'product_departments', '[]')) as x (tag text, name text, department text)
  where length(x.tag) between 16 and 200
  on conflict (code, name_tag) do update set name = excluded.name, department = excluded.department;

  -- Nothing may stay behind under the old code.
  if exists (select 1 from public.items i where i.code = p_code)
     or exists (select 1 from public.departments d where d.code = p_code)
     or exists (select 1 from public.stores s where s.code = p_code)
     or exists (select 1 from public.archives a where a.code = p_code)
     or exists (select 1 from public.members m where m.code = p_code) then
    raise exception 'household_changed';
  end if;
end $$;

revoke all on function public.export_sealed(text), public.rekey_household(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.export_sealed(text), public.rekey_household(text, text, jsonb) to anon;
