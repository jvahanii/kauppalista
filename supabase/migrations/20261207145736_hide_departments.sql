-- Osastotieto piiloon palvelimelta: ostoksen osasto tallennetaan salattuna
-- (items.department), eikä palvelin näe, mihin osastoon ostos kuuluu. Myös valmiiden
-- osastojen tunnus (preset, esim. "dairy") on salattu, ja selain luo ne itse uudelle
-- ruokakunnalle. Vanha items.department_id jää käyttämättä; selain siirtää vanhat
-- tiedot salattuina (seal_departments) ja tyhjentää sen.

alter table public.items add column department text;

-- Ei enää valmiiden osastojen luontia palvelimella: niiden nimet ovat salattuja.
create or replace function public.get_departments(p_code text)
returns table (id uuid, preset text, name text, "position" integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select d.id, d.preset, d.name, d.position
    from public.departments d
    where d.code = p_code
    order by d.position, d.created_at;
end $$;

-- Selain antaa uuden ruokakunnan valmiit osastot salattuina; ne luodaan vain kerran.
create function public.seed_departments(p_code text, p_presets text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  perform pg_advisory_xact_lock(hashtext('departments:' || p_code));
  if exists (select 1 from public.departments d where d.code = p_code) then
    return;
  end if;
  insert into public.departments (code, preset, position)
  select p_code, public.check_secret(x.p), x.o
  from unnest(p_presets) with ordinality as x (p, o);
end $$;

drop function public.add_item(text, text, text, uuid);
create function public.add_item(p_code text, p_name text, p_qty text default null,
                                p_department text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.items (code, name, qty, department)
  values (p_code, public.check_secret(p_name), public.check_optional_secret(p_qty),
          public.check_optional_secret(p_department))
  returning id into v_id;
  return v_id;
end $$;

drop function public.update_item(text, uuid, text, text, uuid);
create function public.update_item(p_code text, p_id uuid, p_name text, p_qty text,
                                   p_department text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i
  set name = public.check_secret(p_name),
      qty = public.check_optional_secret(p_qty),
      department = public.check_optional_secret(p_department),
      department_id = null
  where i.id = p_id and i.code = p_code and i.archive_id is null;
end $$;

drop function public.get_items(text);
create function public.get_items(p_code text)
returns table (id uuid, name text, qty text, department text, done boolean, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department, i.done, i.created_at
    from public.items i
    where i.code = p_code and i.archive_id is null
    order by i.created_at;
end $$;

drop function public.get_history(text);
create function public.get_history(p_code text)
returns table (id uuid, name text, qty text, department text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department, i.created_at
    from public.items i
    where i.code = p_code and i.in_history
    order by i.created_at desc
    limit 5000;
end $$;

create or replace function public.get_archives(p_code text)
returns table (id uuid, store_name text, created_at timestamptz, items jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select a.id, a.store_name, a.created_at,
           coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty,
                                                 'department', i.department, 'done', i.done)
                              order by i.done desc, i.created_at) filter (where i.id is not null), '[]'::jsonb)
    from public.archives a
    left join public.items i on i.archive_id = a.id
    where a.code = p_code
    group by a.id, a.store_name, a.created_at
    order by a.created_at desc
    limit 200;
end $$;

-- Onko ruokakunnassa vielä selväkielistä osastotietoa (ennen tätä muutosta luotu)?
create function public.needs_sealing(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  return exists (select 1 from public.departments d
                 where d.code = p_code and d.preset is not null and d.preset not like 'e1.%')
      or exists (select 1 from public.items i where i.code = p_code and i.department_id is not null);
end $$;

-- Vanhat selväkieliset osastotiedot selaimelle salattaviksi.
create function public.export_departments(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  return jsonb_build_object(
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'preset', d.preset))
                             from public.departments d
                             where d.code = p_code and d.preset is not null and d.preset not like 'e1.%'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'department_id', i.department_id))
                       from public.items i where i.code = p_code and i.department_id is not null), '[]'::jsonb)
  );
end $$;

-- Selain antaa samat tiedot salattuina; selväkieliset poistetaan.
create function public.seal_departments(p_code text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.departments d set preset = public.check_secret(x.preset)
  from jsonb_to_recordset(coalesce(p_data -> 'departments', '[]'::jsonb)) as x (id uuid, preset text)
  where d.id = x.id and d.code = p_code;
  update public.items i set department = public.check_secret(x.department), department_id = null
  from jsonb_to_recordset(coalesce(p_data -> 'items', '[]'::jsonb)) as x (id uuid, department text)
  where i.id = x.id and i.code = p_code;
end $$;

revoke all on function
  public.seed_departments(text, text[]), public.add_item(text, text, text, text),
  public.update_item(text, uuid, text, text, text), public.get_items(text), public.get_history(text),
  public.needs_sealing(text), public.export_departments(text), public.seal_departments(text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.seed_departments(text, text[]), public.add_item(text, text, text, text),
  public.update_item(text, uuid, text, text, text), public.get_items(text), public.get_history(text),
  public.needs_sealing(text), public.export_departments(text), public.seal_departments(text, jsonb)
to anon;
