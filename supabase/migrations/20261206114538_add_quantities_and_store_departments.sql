-- Kappalemäärät tuotteille ja kauppakohtaiset osastot.

alter table public.items
  add column quantity integer not null default 1 check (quantity between 1 and 999);
alter table public.trip_items
  add column quantity integer not null default 1 check (quantity between 1 and 999);

-- Osasto voi kuulua vain yhteen kauppaan. Kun kauppa poistetaan, sen osastot poistuvat.
alter table public.departments
  add column store_id uuid references public.stores (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Listan tuotteet nyt kappalemäärän kanssa.

drop function public.get_items(text);
create function public.get_items(p_code text)
returns table (id uuid, name text, done boolean, category text, quantity integer, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select i.id, i.name, i.done, i.category, i.quantity, i.created_at
    from public.items i
    where i.code = p_code
    order by i.done, i.created_at;
end;
$$;

create function public.set_quantity(p_code text, p_id uuid, p_quantity integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  update public.items
  set quantity = greatest(1, least(coalesce(p_quantity, 1), 999))
  where id = p_id and code = p_code;
end;
$$;

-- Kauppareissu valmis: kappalemäärät tallentuvat historiaan.
drop function public.clear_done(text);
create function public.clear_done(p_code text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
  v_count integer;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;

  insert into public.trips (code) values (p_code) returning id into v_trip;

  with moved as (
    delete from public.items
    where code = p_code and done
    returning name, category, quantity
  )
  insert into public.trip_items (trip_id, name, category, quantity)
  select v_trip, name, category, quantity from moved;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    delete from public.trips where id = v_trip;
    return 0;
  end if;

  insert into public.products (code, name_key, name, category, times_bought, last_bought)
  select p_code, lower(ti.name), max(ti.name), max(ti.category), count(*), now()
  from public.trip_items ti
  where ti.trip_id = v_trip
  group by lower(ti.name)
  on conflict (code, name_key) do update
    set name = excluded.name,
        category = excluded.category,
        times_bought = public.products.times_bought + excluded.times_bought,
        last_bought = excluded.last_bought;

  return v_count;
end;
$$;

drop function public.get_trips(text, integer);
create function public.get_trips(p_code text, p_limit integer default 50)
returns table (id uuid, finished_at timestamptz, items jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select t.id, t.finished_at,
      coalesce(
        (select jsonb_agg(jsonb_build_object('name', ti.name, 'category', ti.category, 'quantity', ti.quantity) order by ti.name)
         from public.trip_items ti where ti.trip_id = t.id),
        '[]'::jsonb
      )
    from public.trips t
    where t.code = p_code
    order by t.finished_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

-- Aiemman reissun tuotteet takaisin listalle kappalemäärineen.
drop function public.readd_trip(text, uuid);
create function public.readd_trip(p_code text, p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;

  update public.items i
  set done = false
  where i.code = p_code and i.done
    and lower(i.name) in (
      select lower(ti.name) from public.trip_items ti
      join public.trips t on t.id = ti.trip_id
      where t.id = p_id and t.code = p_code
    );

  insert into public.items (code, name, category, quantity)
  select p_code, min(ti.name), min(ti.category), max(ti.quantity)
  from public.trip_items ti
  join public.trips t on t.id = ti.trip_id
  where t.id = p_id and t.code = p_code
    and not exists (
      select 1 from public.items i
      where i.code = p_code and lower(i.name) = lower(ti.name)
    )
  group by lower(ti.name);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Osastot nyt kaupan kanssa (store_id tyhjä = kaikkien kauppojen osasto).

drop function public.get_departments(text);
create function public.get_departments(p_code text)
returns table (dept_id text, name text, emoji text, sort integer, hidden boolean, store_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select d.dept_id, d.name, d.emoji, d.sort, d.hidden, d.store_id
    from public.departments d
    where d.code = p_code
    order by d.created_at;
end;
$$;

-- Uusi osasto voi kuulua yhteen kauppaan (p_store_id). Olemassa olevan osaston
-- kauppaa ei vaihdeta, vain nimi ja emoji.
drop function public.save_department(text, text, text, text);
create function public.save_department(p_code text, p_dept_id text, p_name text, p_emoji text, p_store_id uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(coalesce(p_dept_id, '')), '');
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 60), '');
  v_emoji text := nullif(left(btrim(coalesce(p_emoji, '')), 16), '');
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if v_name is null then
    raise exception 'Osaston nimi puuttuu';
  end if;
  if p_store_id is not null and not exists (
    select 1 from public.stores s where s.id = p_store_id and s.code = p_code
  ) then
    raise exception 'Kauppaa ei löytynyt';
  end if;
  if v_id is null then
    v_id := 'oma-' || substr(md5(gen_random_uuid()::text), 1, 10);
  end if;
  if char_length(v_id) > 40 then
    raise exception 'Virheellinen osasto';
  end if;
  insert into public.departments (code, dept_id, name, emoji, hidden, store_id)
  values (p_code, v_id, v_name, v_emoji, false, p_store_id)
  on conflict (code, dept_id) do update
    set name = excluded.name, emoji = excluded.emoji, hidden = false;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Oikeudet.

revoke all on function public.get_items(text) from public, anon, authenticated;
revoke all on function public.set_quantity(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.clear_done(text) from public, anon, authenticated;
revoke all on function public.get_trips(text, integer) from public, anon, authenticated;
revoke all on function public.readd_trip(text, uuid) from public, anon, authenticated;
revoke all on function public.get_departments(text) from public, anon, authenticated;
revoke all on function public.save_department(text, text, text, text, uuid) from public, anon, authenticated;

grant execute on function public.get_items(text) to anon;
grant execute on function public.set_quantity(text, uuid, integer) to anon;
grant execute on function public.clear_done(text) to anon;
grant execute on function public.get_trips(text, integer) to anon;
grant execute on function public.readd_trip(text, uuid) to anon;
grant execute on function public.get_departments(text) to anon;
grant execute on function public.save_department(text, text, text, text, uuid) to anon;
