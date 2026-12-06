-- Osastot, ostohistoria, muistetut tuotteet ja kauppakohtaiset osastojärjestykset.
-- Kaikki uudet taulut ovat suljettuja (RLS päällä, ei käytäntöjä); niihin pääsee
-- vain alla olevien security definer -funktioiden kautta listakoodilla.

-- Tuotteen osasto, esim. 'hevi' tai 'maito'. Osastojen nimet ja emojit ovat sovelluksessa.
alter table public.items
  add column category text not null default 'muut'
  check (char_length(category) between 1 and 40);

-- Valmiit kauppareissut ja niillä ostetut tuotteet.
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  finished_at timestamptz not null default now()
);
create index trips_code_finished_at_idx on public.trips (code, finished_at desc);

create table public.trip_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  category text not null
);
create index trip_items_trip_id_idx on public.trip_items (trip_id);

-- Muistetut tuotteet: montako kertaa ostettu ja mihin osastoon tuote kuuluu.
create table public.products (
  code text not null,
  name_key text not null,
  name text not null,
  category text not null,
  times_bought integer not null default 0,
  last_bought timestamptz,
  primary key (code, name_key)
);

-- Kaupat ja niiden osastojärjestys (osastojen tunnisteet kulkujärjestyksessä).
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null check (char_length(name) between 1 and 80),
  dept_order text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index stores_code_idx on public.stores (code);

alter table public.trips enable row level security;
alter table public.trip_items enable row level security;
alter table public.products enable row level security;
alter table public.stores enable row level security;
revoke all on table public.trips, public.trip_items, public.products, public.stores from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Listan tuotteet nyt osaston kanssa.

drop function public.get_items(text);
create function public.get_items(p_code text)
returns table (id uuid, name text, done boolean, category text, created_at timestamptz)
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
    select i.id, i.name, i.done, i.category, i.created_at
    from public.items i
    where i.code = p_code
    order by i.done, i.created_at;
end;
$$;

-- Lisää tuotteen. Jos osastoa ei anneta, käytetään muistettua osastoa.
drop function public.add_item(text, text);
create function public.add_item(p_code text, p_name text, p_category text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 200);
  v_category text;
  v_id uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) = 0 then
    raise exception 'Tuotteen nimi puuttuu';
  end if;
  v_category := coalesce(
    nullif(left(btrim(coalesce(p_category, '')), 40), ''),
    (select p.category from public.products p where p.code = p_code and p.name_key = lower(v_name)),
    'muut'
  );
  insert into public.items (code, name, category)
  values (p_code, v_name, v_category)
  returning id into v_id;
  return v_id;
end;
$$;

-- Vaihtaa tuotteen osaston ja muistaa sen seuraavaa kertaa varten.
create function public.set_category(p_code text, p_id uuid, p_category text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text := left(btrim(coalesce(p_category, '')), 40);
  v_name text;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_category) = 0 then
    raise exception 'Osasto puuttuu';
  end if;
  update public.items
  set category = v_category
  where id = p_id and code = p_code
  returning name into v_name;
  if v_name is not null then
    insert into public.products (code, name_key, name, category)
    values (p_code, lower(v_name), v_name, v_category)
    on conflict (code, name_key) do update set category = excluded.category;
  end if;
end;
$$;

-- Kauppareissu valmis: ostetut siirtyvät historiaan ja muistettuihin tuotteisiin.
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
    returning name, category
  )
  insert into public.trip_items (trip_id, name, category)
  select v_trip, name, category from moved;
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

-- ---------------------------------------------------------------------------
-- Muistetut tuotteet.

create function public.get_products(p_code text)
returns table (name text, category text, times_bought integer, last_bought timestamptz)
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
    select p.name, p.category, p.times_bought, p.last_bought
    from public.products p
    where p.code = p_code
    order by p.times_bought desc, p.last_bought desc nulls last, p.name
    limit 1000;
end;
$$;

create function public.forget_product(p_code text, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.products
  where code = p_code and name_key = lower(btrim(coalesce(p_name, '')));
end;
$$;

-- ---------------------------------------------------------------------------
-- Kauppareissujen historia.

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
        (select jsonb_agg(jsonb_build_object('name', ti.name, 'category', ti.category) order by ti.name)
         from public.trip_items ti where ti.trip_id = t.id),
        '[]'::jsonb
      )
    from public.trips t
    where t.code = p_code
    order by t.finished_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

create function public.remove_trip(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.trips where id = p_id and code = p_code;
end;
$$;

-- Lisää aiemman reissun tuotteet takaisin listalle. Listalla jo olevia ei lisätä
-- uudelleen; ostetuksi merkityt palautetaan ostettaviksi. Palauttaa lisättyjen määrän.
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

  insert into public.items (code, name, category)
  select p_code, min(ti.name), min(ti.category)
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
-- Kaupat ja osastojärjestykset.

create function public.get_stores(p_code text)
returns table (id uuid, name text, dept_order text[])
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
    select s.id, s.name, s.dept_order
    from public.stores s
    where s.code = p_code
    order by lower(s.name), s.created_at;
end;
$$;

-- Tallentaa kaupan. Ilman p_id:tä luo uuden; palauttaa kaupan id:n.
create function public.save_store(p_code text, p_id uuid, p_name text, p_dept_order text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_order text[] := coalesce(p_dept_order[1:50], '{}');
  v_id uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) = 0 then
    raise exception 'Kaupan nimi puuttuu';
  end if;
  if p_id is null then
    insert into public.stores (code, name, dept_order)
    values (p_code, v_name, v_order)
    returning id into v_id;
  else
    update public.stores
    set name = v_name, dept_order = v_order
    where id = p_id and code = p_code
    returning id into v_id;
    if v_id is null then
      raise exception 'Kauppaa ei löytynyt';
    end if;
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
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.stores where id = p_id and code = p_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Oikeudet: vain anon saa kutsua funktioita.

revoke all on function public.get_items(text) from public, anon, authenticated;
revoke all on function public.add_item(text, text, text) from public, anon, authenticated;
revoke all on function public.set_category(text, uuid, text) from public, anon, authenticated;
revoke all on function public.clear_done(text) from public, anon, authenticated;
revoke all on function public.get_products(text) from public, anon, authenticated;
revoke all on function public.forget_product(text, text) from public, anon, authenticated;
revoke all on function public.get_trips(text, integer) from public, anon, authenticated;
revoke all on function public.remove_trip(text, uuid) from public, anon, authenticated;
revoke all on function public.readd_trip(text, uuid) from public, anon, authenticated;
revoke all on function public.get_stores(text) from public, anon, authenticated;
revoke all on function public.save_store(text, uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.remove_store(text, uuid) from public, anon, authenticated;

grant execute on function public.get_items(text) to anon;
grant execute on function public.add_item(text, text, text) to anon;
grant execute on function public.set_category(text, uuid, text) to anon;
grant execute on function public.clear_done(text) to anon;
grant execute on function public.get_products(text) to anon;
grant execute on function public.forget_product(text, text) to anon;
grant execute on function public.get_trips(text, integer) to anon;
grant execute on function public.remove_trip(text, uuid) to anon;
grant execute on function public.readd_trip(text, uuid) to anon;
grant execute on function public.get_stores(text) to anon;
grant execute on function public.save_store(text, uuid, text, text[]) to anon;
grant execute on function public.remove_store(text, uuid) to anon;
