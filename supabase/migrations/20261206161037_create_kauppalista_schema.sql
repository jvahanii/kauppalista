-- Kauppalista: ostokset osastoittain, omat osastot, kaupat osastojärjestyksineen
-- ja vanhat listat. Kaikki taulut ovat suljettuja selaimelta (RLS ilman
-- politiikkoja); ainoa pääsy on security definer -funktioiden kautta.
-- Kaiken, mitä sovellus tallentaa, voi myös poistaa funktioiden kautta.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null check (char_length(name) between 1 and 120),
  done boolean not null default false,
  dept text not null default 'other' check (char_length(dept) between 1 and 60),
  created_at timestamptz not null default now()
);
create index items_code_created_idx on public.items (code, created_at);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create index departments_code_idx on public.departments (code, created_at);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null check (char_length(name) between 1 and 60),
  dept_order text[] not null default '{}' check (cardinality(dept_order) <= 100),
  created_at timestamptz not null default now()
);
create index stores_code_idx on public.stores (code, created_at);

-- Valmiit kauppareissut: ostetut tuotteet tallessa jsonb-taulukkona [{name, dept}].
create table public.old_lists (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  store_name text check (store_name is null or char_length(store_name) <= 60),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  finished_at timestamptz not null default now()
);
create index old_lists_code_idx on public.old_lists (code, finished_at desc);

alter table public.items enable row level security;
alter table public.departments enable row level security;
alter table public.stores enable row level security;
alter table public.old_lists enable row level security;
revoke all on public.items, public.departments, public.stores, public.old_lists
  from public, anon, authenticated;

-- Listakoodin tarkistus (sisäinen, ei anonin kutsuttavissa).
create function public.check_code(p_code text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä' using errcode = '22023';
  end if;
end;
$$;

-- ---------- Ostokset ----------

create function public.get_items(p_code text)
returns table (id uuid, name text, done boolean, dept text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.done, i.dept, i.created_at
    from public.items i
    where i.code = p_code
    order by i.created_at, i.id;
end;
$$;

create function public.add_item(p_code text, p_name text, p_dept text default 'other')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.check_code(p_code);
  if (select count(*) from public.items where code = p_code) >= 500 then
    raise exception 'Listalla on jo liikaa ostoksia' using errcode = '22023';
  end if;
  insert into public.items (code, name, dept)
  values (p_code, btrim(p_name), coalesce(nullif(btrim(p_dept), ''), 'other'))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.set_done(p_code text, p_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  update public.items set done = coalesce(p_done, false)
  where code = p_code and id = p_id;
end;
$$;

create function public.set_item_dept(p_code text, p_id uuid, p_dept text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  update public.items set dept = coalesce(nullif(btrim(p_dept), ''), 'other')
  where code = p_code and id = p_id;
end;
$$;

create function public.remove_item(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  delete from public.items where code = p_code and id = p_id;
end;
$$;

create function public.clear_done(p_code text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.check_code(p_code);
  delete from public.items where code = p_code and done;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- Omat osastot ----------

create function public.add_department(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.check_code(p_code);
  if (select count(*) from public.departments where code = p_code) >= 50 then
    raise exception 'Omia osastoja on jo liikaa' using errcode = '22023';
  end if;
  insert into public.departments (code, name)
  values (p_code, btrim(p_name))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.remove_department(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  delete from public.departments where code = p_code and id = p_id;
  update public.items set dept = 'other' where code = p_code and dept = p_id::text;
  update public.stores set dept_order = array_remove(dept_order, p_id::text)
  where code = p_code and p_id::text = any (dept_order);
end;
$$;

-- ---------- Kaupat ja niiden osastojärjestys ----------

create function public.save_store(p_code text, p_id uuid, p_name text, p_order text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.check_code(p_code);
  if p_id is null then
    if (select count(*) from public.stores where code = p_code) >= 30 then
      raise exception 'Kauppoja on jo liikaa' using errcode = '22023';
    end if;
    insert into public.stores (code, name, dept_order)
    values (p_code, btrim(p_name), coalesce(p_order, '{}'))
    returning id into v_id;
  else
    update public.stores
    set name = btrim(p_name), dept_order = coalesce(p_order, '{}')
    where code = p_code and id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create function public.remove_store(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  delete from public.stores where code = p_code and id = p_id;
end;
$$;

-- ---------- Vanhat listat ----------

-- Kauppareissu valmis: korissa olevat tallentuvat vanhaksi listaksi ja
-- poistuvat nykyiseltä listalta. Säilytetään 100 uusinta listaa.
create function public.finish_trip(p_code text, p_store_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_id uuid;
begin
  perform public.check_code(p_code);
  select jsonb_agg(jsonb_build_object('name', i.name, 'dept', i.dept) order by i.created_at, i.id)
  into v_items
  from public.items i
  where i.code = p_code and i.done;

  if v_items is null then
    return null;
  end if;

  insert into public.old_lists (code, store_name, items)
  values (p_code, nullif(btrim(p_store_name), ''), v_items)
  returning id into v_id;

  delete from public.items where code = p_code and done;

  delete from public.old_lists
  where code = p_code and id in (
    select o.id from public.old_lists o
    where o.code = p_code
    order by o.finished_at desc
    offset 100
  );
  return v_id;
end;
$$;

create function public.get_old_lists(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.check_code(p_code);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'store_name', o.store_name,
           'finished_at', o.finished_at, 'items', o.items)
         order by o.finished_at desc), '[]'::jsonb)
  into v_result
  from public.old_lists o
  where o.code = p_code;
  return v_result;
end;
$$;

create function public.remove_old_list(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_code(p_code);
  delete from public.old_lists where code = p_code and id = p_id;
end;
$$;

-- Lisää vanhan listan tuotteet nykyiselle listalle (ei tuplia ostamattomista).
create function public.reuse_old_list(p_code text, p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room integer;
  v_count integer;
begin
  perform public.check_code(p_code);
  v_room := 500 - (select count(*) from public.items where code = p_code);
  insert into public.items (code, name, dept)
  select p_code, x.name, x.dept
  from (
    select distinct on (lower(e->>'name'))
           e->>'name' as name, coalesce(e->>'dept', 'other') as dept, ord
    from public.old_lists o, jsonb_array_elements(o.items) with ordinality as t(e, ord)
    where o.code = p_code and o.id = p_id
      and char_length(coalesce(e->>'name', '')) between 1 and 120
    order by lower(e->>'name'), ord
  ) x
  where not exists (
    select 1 from public.items i
    where i.code = p_code and not i.done and lower(i.name) = lower(x.name)
  )
  order by x.ord
  limit greatest(v_room, 0);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- Kaikki kerralla (synkronointi) ----------

-- Ostokset, omat osastot, kaupat ja aiemmin ostetut (historia vanhoista listoista).
create function public.get_state(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_depts jsonb;
  v_stores jsonb;
  v_history jsonb;
begin
  perform public.check_code(p_code);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'name', i.name, 'done', i.done, 'dept', i.dept, 'created_at', i.created_at)
         order by i.created_at, i.id), '[]'::jsonb)
  into v_items from public.items i where i.code = p_code;

  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name)
         order by d.created_at, d.id), '[]'::jsonb)
  into v_depts from public.departments d where d.code = p_code;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'dept_order', s.dept_order)
         order by s.created_at, s.id), '[]'::jsonb)
  into v_stores from public.stores s where s.code = p_code;

  with e as (
    select o.finished_at, x->>'name' as name, coalesce(x->>'dept', 'other') as dept
    from public.old_lists o, jsonb_array_elements(o.items) x
    where o.code = p_code and coalesce(x->>'name', '') <> ''
  ), g as (
    select count(*) as times,
           max(e.finished_at) as last,
           (array_agg(e.name order by e.finished_at desc))[1] as name,
           (array_agg(e.dept order by e.finished_at desc))[1] as dept
    from e
    group by lower(e.name)
    order by count(*) desc, max(e.finished_at) desc
    limit 300
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', g.name, 'dept', g.dept, 'times', g.times, 'last', g.last)
         order by g.times desc, g.last desc), '[]'::jsonb)
  into v_history from g;

  return jsonb_build_object('items', v_items, 'departments', v_depts,
                            'stores', v_stores, 'history', v_history);
end;
$$;

-- ---------- Oikeudet: vain anon, vain funktiot ----------

revoke all on function public.check_code(text) from public, anon, authenticated;
revoke all on function public.get_items(text) from public, anon, authenticated;
revoke all on function public.add_item(text, text, text) from public, anon, authenticated;
revoke all on function public.set_done(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.set_item_dept(text, uuid, text) from public, anon, authenticated;
revoke all on function public.remove_item(text, uuid) from public, anon, authenticated;
revoke all on function public.clear_done(text) from public, anon, authenticated;
revoke all on function public.add_department(text, text) from public, anon, authenticated;
revoke all on function public.remove_department(text, uuid) from public, anon, authenticated;
revoke all on function public.save_store(text, uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.remove_store(text, uuid) from public, anon, authenticated;
revoke all on function public.finish_trip(text, text) from public, anon, authenticated;
revoke all on function public.get_old_lists(text) from public, anon, authenticated;
revoke all on function public.remove_old_list(text, uuid) from public, anon, authenticated;
revoke all on function public.reuse_old_list(text, uuid) from public, anon, authenticated;
revoke all on function public.get_state(text) from public, anon, authenticated;

grant execute on function public.get_items(text) to anon;
grant execute on function public.add_item(text, text, text) to anon;
grant execute on function public.set_done(text, uuid, boolean) to anon;
grant execute on function public.set_item_dept(text, uuid, text) to anon;
grant execute on function public.remove_item(text, uuid) to anon;
grant execute on function public.clear_done(text) to anon;
grant execute on function public.add_department(text, text) to anon;
grant execute on function public.remove_department(text, uuid) to anon;
grant execute on function public.save_store(text, uuid, text, text[]) to anon;
grant execute on function public.remove_store(text, uuid) to anon;
grant execute on function public.finish_trip(text, text) to anon;
grant execute on function public.get_old_lists(text) to anon;
grant execute on function public.remove_old_list(text, uuid) to anon;
grant execute on function public.reuse_old_list(text, uuid) to anon;
grant execute on function public.get_state(text) to anon;
