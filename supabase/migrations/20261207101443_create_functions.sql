-- Ainoa tie tietoihin: security definer -funktiot, jotka on annettu anon-roolille.
-- Jokainen hylkää alle 16 merkin listakoodin.

create function public.check_code(p_code text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_code is null or length(p_code) < 16 then
    raise exception 'invalid list code' using errcode = '22023';
  end if;
end $$;

create function public.clean_name(p_name text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := left(btrim(coalesce(p_name, '')), p_max);
begin
  if v = '' then
    raise exception 'name required' using errcode = '22023';
  end if;
  return v;
end $$;

-- Osastot ------------------------------------------------------------------

create function public.get_departments(p_code text)
returns table (id uuid, preset text, name text, "position" integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  perform pg_advisory_xact_lock(hashtext('departments:' || p_code));
  if not exists (select 1 from public.departments d where d.code = p_code) then
    insert into public.departments (code, preset, position)
    select p_code, x.p, x.o
    from unnest(array['produce','bread','meat','dairy','frozen','dry','drinks','snacks','household','hygiene'])
      with ordinality as x (p, o);
  end if;
  return query
    select d.id, d.preset, d.name, d.position
    from public.departments d
    where d.code = p_code
    order by d.position, d.created_at;
end $$;

create function public.add_department(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.departments (code, name, position)
  values (p_code, public.clean_name(p_name, 60),
          coalesce((select max(d.position) + 1 from public.departments d where d.code = p_code), 1))
  returning id into v_id;
  return v_id;
end $$;

create function public.rename_department(p_code text, p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.departments d set name = public.clean_name(p_name, 60)
  where d.id = p_id and d.code = p_code;
end $$;

create function public.remove_department(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.departments d where d.id = p_id and d.code = p_code;
end $$;

create function public.set_department_order(p_code text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.departments d set position = x.o
  from unnest(p_ids) with ordinality as x (id, o)
  where d.id = x.id and d.code = p_code;
end $$;

-- Kaupat ja niiden osastojärjestykset -----------------------------------------

create function public.get_stores(p_code text)
returns table (id uuid, name text, department_ids uuid[])
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select s.id, s.name,
           coalesce(array_agg(sd.department_id order by sd.position)
                    filter (where sd.department_id is not null), '{}')
    from public.stores s
    left join public.store_departments sd on sd.store_id = s.id
    where s.code = p_code
    group by s.id, s.name
    order by lower(s.name);
end $$;

create function public.add_store(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.stores (code, name) values (p_code, public.clean_name(p_name, 60))
  returning id into v_id;
  insert into public.store_departments (store_id, department_id, position)
  select v_id, d.id, row_number() over (order by d.position, d.created_at)
  from public.departments d where d.code = p_code;
  return v_id;
end $$;

create function public.rename_store(p_code text, p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.stores s set name = public.clean_name(p_name, 60)
  where s.id = p_id and s.code = p_code;
end $$;

create function public.remove_store(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.stores s where s.id = p_id and s.code = p_code;
end $$;

create function public.set_store_order(p_code text, p_store_id uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  if not exists (select 1 from public.stores s where s.id = p_store_id and s.code = p_code) then
    raise exception 'unknown store' using errcode = '22023';
  end if;
  delete from public.store_departments sd where sd.store_id = p_store_id;
  insert into public.store_departments (store_id, department_id, position)
  select p_store_id, x.id, min(x.o)
  from unnest(p_ids) with ordinality as x (id, o)
  join public.departments d on d.id = x.id and d.code = p_code
  group by x.id;
end $$;

-- Ostokset -------------------------------------------------------------------

create function public.get_items(p_code text)
returns table (id uuid, name text, qty text, department_id uuid, done boolean, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department_id, i.done, i.created_at
    from public.items i
    where i.code = p_code and i.archive_id is null
    order by i.created_at;
end $$;

create function public.add_item(p_code text, p_name text, p_qty text default null,
                                p_department_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.items (code, name, qty, department_id)
  values (p_code, public.clean_name(p_name, 100), nullif(left(btrim(p_qty), 30), ''),
          (select d.id from public.departments d where d.id = p_department_id and d.code = p_code))
  returning id into v_id;
  return v_id;
end $$;

create function public.update_item(p_code text, p_id uuid, p_name text, p_qty text,
                                   p_department_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i
  set name = public.clean_name(p_name, 100),
      qty = nullif(left(btrim(p_qty), 30), ''),
      department_id = (select d.id from public.departments d where d.id = p_department_id and d.code = p_code)
  where i.id = p_id and i.code = p_code and i.archive_id is null;
end $$;

create function public.set_done(p_code text, p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i set done = coalesce(p_done, false)
  where i.id = p_id and i.code = p_code and i.archive_id is null;
end $$;

create function public.remove_item(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.id = p_id and i.code = p_code;
end $$;

create function public.clear_done(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.code = p_code and i.done and i.archive_id is null;
end $$;

-- Vanhat ostoslistat -----------------------------------------------------------

create function public.archive_done(p_code text, p_store_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_store uuid; v_store_name text;
begin
  perform public.check_code(p_code);
  if not exists (select 1 from public.items i
                 where i.code = p_code and i.done and i.archive_id is null) then
    return null;
  end if;
  select s.id, s.name into v_store, v_store_name
  from public.stores s where s.id = p_store_id and s.code = p_code;
  insert into public.archives (code, store_id, store_name)
  values (p_code, v_store, v_store_name) returning id into v_id;
  update public.items i set archive_id = v_id
  where i.code = p_code and i.done and i.archive_id is null;
  return v_id;
end $$;

create function public.get_archives(p_code text)
returns table (id uuid, store_name text, created_at timestamptz, items jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select a.id, a.store_name, a.created_at,
           coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty,
                                                 'department_id', i.department_id)
                              order by i.created_at) filter (where i.id is not null), '[]'::jsonb)
    from public.archives a
    left join public.items i on i.archive_id = a.id
    where a.code = p_code
    group by a.id, a.store_name, a.created_at
    order by a.created_at desc
    limit 200;
end $$;

create function public.remove_archive(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.archives a where a.id = p_id and a.code = p_code;
end $$;

-- Aiemmat ostokset (ehdotukset) ------------------------------------------------

create function public.get_history(p_code text)
returns table (name text, qty text, department_id uuid, times bigint, last_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select (array_agg(i.name order by i.created_at desc))[1],
           (array_agg(i.qty order by i.created_at desc))[1],
           (array_agg(i.department_id order by i.created_at desc))[1],
           count(*),
           max(i.created_at)
    from public.items i
    where i.code = p_code and i.in_history
    group by lower(i.name)
    order by count(*) desc, max(i.created_at) desc
    limit 300;
end $$;

create function public.forget_history(p_code text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i set in_history = false
  where i.code = p_code and lower(i.name) = lower(btrim(p_name));
end $$;

-- Koko listan poisto -------------------------------------------------------------

create function public.delete_list(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.code = p_code;
  delete from public.archives a where a.code = p_code;
  delete from public.stores s where s.code = p_code;
  delete from public.departments d where d.code = p_code;
end $$;

-- Oikeudet: vain anon saa kutsua sovelluksen funktioita, apufunktioita ei kukaan.

revoke all on function
  public.check_code(text), public.clean_name(text, integer),
  public.get_departments(text), public.add_department(text, text),
  public.rename_department(text, uuid, text), public.remove_department(text, uuid),
  public.set_department_order(text, uuid[]),
  public.get_stores(text), public.add_store(text, text), public.rename_store(text, uuid, text),
  public.remove_store(text, uuid), public.set_store_order(text, uuid, uuid[]),
  public.get_items(text), public.add_item(text, text, text, uuid),
  public.update_item(text, uuid, text, text, uuid), public.set_done(text, uuid, boolean),
  public.remove_item(text, uuid), public.clear_done(text),
  public.archive_done(text, uuid), public.get_archives(text), public.remove_archive(text, uuid),
  public.get_history(text), public.forget_history(text, text), public.delete_list(text)
from public, anon, authenticated;

grant execute on function
  public.get_departments(text), public.add_department(text, text),
  public.rename_department(text, uuid, text), public.remove_department(text, uuid),
  public.set_department_order(text, uuid[]),
  public.get_stores(text), public.add_store(text, text), public.rename_store(text, uuid, text),
  public.remove_store(text, uuid), public.set_store_order(text, uuid, uuid[]),
  public.get_items(text), public.add_item(text, text, text, uuid),
  public.update_item(text, uuid, text, text, uuid), public.set_done(text, uuid, boolean),
  public.remove_item(text, uuid), public.clear_done(text),
  public.archive_done(text, uuid), public.get_archives(text), public.remove_archive(text, uuid),
  public.get_history(text), public.forget_history(text, text), public.delete_list(text)
to anon;
