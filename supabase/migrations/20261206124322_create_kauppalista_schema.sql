-- Kauppalista: taulut ovat suljettuja (RLS päällä, ei sääntöjä). Selain pääsee
-- tietoihin vain alla olevien security definer -funktioiden kautta listakoodilla.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(code) >= 16),
  name text not null check (char_length(name) between 1 and 200),
  category text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index items_code_idx on public.items (code, created_at);

-- Aiemmin ostetut tuotteet: muistetaan nimi, osasto ja ostokerrat.
create table public.products (
  code text not null check (char_length(code) >= 16),
  name_key text not null,
  name text not null check (char_length(name) between 1 and 200),
  category text,
  times_bought integer not null default 0,
  last_bought timestamptz,
  primary key (code, name_key)
);

-- Vanhat listat: jokainen kauppareissu ja sen tuotteet.
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(code) >= 16),
  finished_at timestamptz not null default now()
);
create index trips_code_idx on public.trips (code, finished_at desc);

create table public.trip_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  category text
);
create index trip_items_trip_idx on public.trip_items (trip_id);

-- Kaupat ja niiden osastojärjestys (osastotunnusten lista).
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(code) >= 16),
  name text not null check (char_length(name) between 1 and 80),
  dept_order text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index stores_code_idx on public.stores (code, created_at);

-- Listan omat osastot ja muutokset oletusosastoihin (nimi, emoji, järjestys, piilotus).
create table public.departments (
  code text not null check (char_length(code) >= 16),
  dept_id text not null check (char_length(dept_id) between 1 and 40),
  name text check (name is null or char_length(name) between 1 and 60),
  emoji text check (emoji is null or char_length(emoji) between 1 and 16),
  sort integer,
  hidden boolean not null default false,
  primary key (code, dept_id)
);

alter table public.items enable row level security;
alter table public.products enable row level security;
alter table public.trips enable row level security;
alter table public.trip_items enable row level security;
alter table public.stores enable row level security;
alter table public.departments enable row level security;

revoke all on public.items, public.products, public.trips, public.trip_items, public.stores, public.departments
  from public, anon, authenticated;

-- ---------- Ostoslista ----------

create function public.get_items(p_code text)
returns table (id uuid, name text, category text, done boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select i.id, i.name, i.category, i.done, i.created_at
    from public.items i where i.code = p_code
    order by i.created_at, i.id;
end;
$$;

create function public.add_item(p_code text, p_name text, p_category text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_id uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 200 then
    raise exception 'Tuotteen nimen pituus on 1–200 merkkiä';
  end if;
  if (select count(*) from public.items i where i.code = p_code) >= 1000 then
    raise exception 'Listalla on liikaa tuotteita';
  end if;
  -- Muistettu osasto, jos sitä ei annettu.
  if v_category is null then
    select p.category into v_category from public.products p
    where p.code = p_code and p.name_key = lower(v_name);
  end if;
  insert into public.items (code, name, category) values (p_code, v_name, v_category)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.set_done(p_code text, p_id uuid, p_done boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  update public.items set done = coalesce(p_done, false) where id = p_id and code = p_code;
end;
$$;

create function public.remove_item(p_code text, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.items where id = p_id and code = p_code;
end;
$$;

-- Vaihtaa tuotteen osaston ja muistaa sen ensi kerralla.
create function public.set_category(p_code text, p_id uuid, p_category text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_name text;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  update public.items set category = v_category where id = p_id and code = p_code
  returning name into v_name;
  if v_name is not null then
    insert into public.products (code, name_key, name, category)
    values (p_code, lower(v_name), v_name, v_category)
    on conflict (code, name_key) do update set category = excluded.category;
  end if;
end;
$$;

-- Kauppareissu valmis: ostetut tallentuvat historiaan ja muistiin, ja poistuvat listalta.
create function public.clear_done(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_trip uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if not exists (select 1 from public.items i where i.code = p_code and i.done) then
    return null;
  end if;
  insert into public.trips (code) values (p_code) returning id into v_trip;
  insert into public.trip_items (trip_id, name, category)
    select v_trip, i.name, i.category from public.items i where i.code = p_code and i.done;
  insert into public.products as p (code, name_key, name, category, times_bought, last_bought)
    select p_code, lower(i.name), min(i.name), max(i.category), 1, now()
    from public.items i where i.code = p_code and i.done
    group by lower(i.name)
  on conflict (code, name_key) do update
    set name = excluded.name,
        category = coalesce(excluded.category, p.category),
        times_bought = p.times_bought + 1,
        last_bought = now();
  delete from public.items i where i.code = p_code and i.done;
  return v_trip;
end;
$$;

-- ---------- Aiemmin ostetut ----------

create function public.get_products(p_code text)
returns table (name text, category text, times_bought integer, last_bought timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select p.name, p.category, p.times_bought, p.last_bought
    from public.products p where p.code = p_code
    order by p.times_bought desc, p.last_bought desc nulls last, p.name
    limit 500;
end;
$$;

create function public.forget_product(p_code text, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.products where code = p_code and name_key = lower(btrim(coalesce(p_name, '')));
end;
$$;

-- ---------- Vanhat listat ----------

create function public.get_trips(p_code text, p_limit integer default 50)
returns table (id uuid, finished_at timestamptz, items jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select t.id, t.finished_at,
      coalesce((select jsonb_agg(jsonb_build_object('name', ti.name, 'category', ti.category) order by ti.name)
                from public.trip_items ti where ti.trip_id = t.id), '[]'::jsonb)
    from public.trips t
    where t.code = p_code
    order by t.finished_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

create function public.remove_trip(p_code text, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.trips where id = p_id and code = p_code;
end;
$$;

-- Lisää vanhan listan tuotteet listalle (paitsi ne, jotka ovat jo ostettavina).
create function public.readd_trip(p_code text, p_id uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  insert into public.items (code, name, category)
    select p_code, min(ti.name), max(ti.category)
    from public.trip_items ti
    join public.trips t on t.id = ti.trip_id
    where t.id = p_id and t.code = p_code
      and not exists (select 1 from public.items i
                      where i.code = p_code and not i.done and lower(i.name) = lower(ti.name))
    group by lower(ti.name);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- Kaupat ----------

create function public.get_stores(p_code text)
returns table (id uuid, name text, dept_order text[])
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select s.id, s.name, s.dept_order from public.stores s
    where s.code = p_code order by s.created_at, s.name;
end;
$$;

create function public.save_store(p_code text, p_id uuid, p_name text, p_dept_order text[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_order text[] := coalesce(p_dept_order, '{}');
  v_id uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Kaupan nimen pituus on 1–80 merkkiä';
  end if;
  if coalesce(array_length(v_order, 1), 0) > 100 then
    raise exception 'Liikaa osastoja';
  end if;
  if p_id is null then
    if (select count(*) from public.stores s where s.code = p_code) >= 50 then
      raise exception 'Liikaa kauppoja';
    end if;
    insert into public.stores (code, name, dept_order) values (p_code, v_name, v_order) returning id into v_id;
  else
    update public.stores set name = v_name, dept_order = v_order
    where id = p_id and code = p_code returning id into v_id;
  end if;
  return v_id;
end;
$$;

create function public.remove_store(p_code text, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.stores where id = p_id and code = p_code;
end;
$$;

-- ---------- Osastot ----------

create function public.get_departments(p_code text)
returns table (dept_id text, name text, emoji text, sort integer, hidden boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select d.dept_id, d.name, d.emoji, d.sort, d.hidden from public.departments d
    where d.code = p_code order by d.sort nulls last, d.dept_id;
end;
$$;

-- Luo uuden osaston (p_dept_id null) tai muuttaa osaston nimeä ja emojia.
create function public.save_department(p_code text, p_dept_id text, p_name text, p_emoji text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_id text := nullif(btrim(coalesce(p_dept_id, '')), '');
  v_name text := btrim(coalesce(p_name, ''));
  v_emoji text := nullif(btrim(coalesce(p_emoji, '')), '');
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'Osaston nimen pituus on 1–60 merkkiä';
  end if;
  if v_emoji is not null and char_length(v_emoji) > 16 then
    raise exception 'Emoji on liian pitkä';
  end if;
  if v_id is null then
    if (select count(*) from public.departments d where d.code = p_code) >= 100 then
      raise exception 'Liikaa osastoja';
    end if;
    v_id := 'oma-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
  end if;
  insert into public.departments (code, dept_id, name, emoji, hidden)
  values (p_code, v_id, v_name, v_emoji, false)
  on conflict (code, dept_id) do update
    set name = excluded.name, emoji = coalesce(excluded.emoji, public.departments.emoji), hidden = false;
  return v_id;
end;
$$;

-- Tallentaa osastojen oletusjärjestyksen.
create function public.set_department_order(p_code text, p_ids text[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if coalesce(array_length(p_ids, 1), 0) > 100 then
    raise exception 'Liikaa osastoja';
  end if;
  insert into public.departments (code, dept_id, sort)
    select p_code, x.id, x.n::integer
    from unnest(p_ids) with ordinality as x(id, n)
    where char_length(x.id) between 1 and 40
  on conflict (code, dept_id) do update set sort = excluded.sort;
end;
$$;

-- Poistaa osaston: sen tuotteet siirtyvät Muut-osastoon.
create function public.remove_department(p_code text, p_dept_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if p_dept_id is null or p_dept_id = 'muut' then
    raise exception 'Muut-osastoa ei voi poistaa';
  end if;
  insert into public.departments (code, dept_id, hidden) values (p_code, p_dept_id, true)
  on conflict (code, dept_id) do update set hidden = true;
  update public.items set category = 'muut' where code = p_code and category = p_dept_id;
  update public.products set category = 'muut' where code = p_code and category = p_dept_id;
  update public.stores set dept_order = array_remove(dept_order, p_dept_id) where code = p_code;
end;
$$;

-- Funktiot vain anon-roolille (julkaistava avain).
revoke all on function
  public.get_items(text), public.add_item(text, text, text), public.set_done(text, uuid, boolean),
  public.remove_item(text, uuid), public.set_category(text, uuid, text), public.clear_done(text),
  public.get_products(text), public.forget_product(text, text),
  public.get_trips(text, integer), public.remove_trip(text, uuid), public.readd_trip(text, uuid),
  public.get_stores(text), public.save_store(text, uuid, text, text[]), public.remove_store(text, uuid),
  public.get_departments(text), public.save_department(text, text, text, text),
  public.set_department_order(text, text[]), public.remove_department(text, text)
  from public, anon, authenticated;

grant execute on function
  public.get_items(text), public.add_item(text, text, text), public.set_done(text, uuid, boolean),
  public.remove_item(text, uuid), public.set_category(text, uuid, text), public.clear_done(text),
  public.get_products(text), public.forget_product(text, text),
  public.get_trips(text, integer), public.remove_trip(text, uuid), public.readd_trip(text, uuid),
  public.get_stores(text), public.save_store(text, uuid, text, text[]), public.remove_store(text, uuid),
  public.get_departments(text), public.save_department(text, text, text, text),
  public.set_department_order(text, text[]), public.remove_department(text, text)
  to anon;
