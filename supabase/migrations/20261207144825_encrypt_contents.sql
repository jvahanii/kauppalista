-- Päästä päähän -salaus: selain salaa kaikki tekstit (ostokset, määrät, omat osastot,
-- kaupat, ruokakunnan ja jäsenten nimet) avaimella, joka johdetaan ruokakunnan
-- salaisesta linkistä. Palvelin ei näe linkkiä: listakoodi on linkin tiiviste.
-- Tietokanta tallentaa siis vain salakirjoitusta eikä voi lukea sitä.

-- Salattu teksti: ei tyhjä eikä katkaista (katkaistu salakirjoitus ei aukea).
create function public.check_secret(p_value text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or p_value = '' then
    raise exception 'name required' using errcode = '22023';
  end if;
  if length(p_value) > 4000 then
    raise exception 'value too long' using errcode = '22023';
  end if;
  return p_value;
end $$;

create function public.check_optional_secret(p_value text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or p_value = '' then
    return null;
  end if;
  return public.check_secret(p_value);
end $$;

-- Osastot ja kaupat --------------------------------------------------------------

create or replace function public.add_department(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.departments (code, name, position)
  values (p_code, public.check_secret(p_name),
          coalesce((select max(d.position) + 1 from public.departments d where d.code = p_code), 1))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.rename_department(p_code text, p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.departments d set name = public.check_secret(p_name)
  where d.id = p_id and d.code = p_code;
end $$;

-- Nimet ovat salattuja, joten selain järjestää kaupat itse.
create or replace function public.get_stores(p_code text)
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
    group by s.id, s.name, s.created_at
    order by s.created_at;
end $$;

create or replace function public.add_store(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.stores (code, name) values (p_code, public.check_secret(p_name))
  returning id into v_id;
  insert into public.store_departments (store_id, department_id, position)
  select v_id, d.id, row_number() over (order by d.position, d.created_at)
  from public.departments d where d.code = p_code;
  return v_id;
end $$;

create or replace function public.rename_store(p_code text, p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.stores s set name = public.check_secret(p_name)
  where s.id = p_id and s.code = p_code;
end $$;

-- Ostokset ---------------------------------------------------------------------

create or replace function public.add_item(p_code text, p_name text, p_qty text default null,
                                           p_department_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  insert into public.items (code, name, qty, department_id)
  values (p_code, public.check_secret(p_name), public.check_optional_secret(p_qty),
          (select d.id from public.departments d where d.id = p_department_id and d.code = p_code))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.update_item(p_code text, p_id uuid, p_name text, p_qty text,
                                              p_department_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i
  set name = public.check_secret(p_name),
      qty = public.check_optional_secret(p_qty),
      department_id = (select d.id from public.departments d where d.id = p_department_id and d.code = p_code)
  where i.id = p_id and i.code = p_code and i.archive_id is null;
end $$;

-- Aiemmat ostokset: palvelin ei voi ryhmitellä salattuja nimiä, joten se antaa
-- rivit ja selain ryhmittelee ne. Unohtaminen tapahtuu rivien tunnisteilla.
drop function public.get_history(text);
create function public.get_history(p_code text)
returns table (id uuid, name text, qty text, department_id uuid, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department_id, i.created_at
    from public.items i
    where i.code = p_code and i.in_history
    order by i.created_at desc
    limit 5000;
end $$;

drop function public.forget_history(text, text);
create function public.forget_history(p_code text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i set in_history = false
  where i.code = p_code and i.id = any (p_ids);
end $$;

-- Ruokakunta ja jäsenet ------------------------------------------------------------

create or replace function public.set_household_name(p_code text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  insert into public.households (code, name) values (p_code, public.check_secret(p_name))
  on conflict (code) do update set name = excluded.name;
end $$;

-- Jäsenen nimi on salattu; sama nimi tunnistetaan tunnisteesta, jonka selain
-- laskee nimestä ruokakunnan avaimella (palvelin ei saa siitä nimeä selville).
drop function public.create_household(text, text, text);
drop function public.join_household(text, text);
drop index public.members_code_name;
alter table public.members add column name_tag text not null;
create unique index members_code_tag on public.members (code, name_tag);

create function public.join_household(p_code text, p_name text, p_tag text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.check_code(p_code);
  if p_tag is null or length(p_tag) < 16 or length(p_tag) > 200 then
    raise exception 'invalid name tag' using errcode = '22023';
  end if;
  if not exists (select 1 from public.households h where h.code = p_code) then
    if exists (select 1 from public.departments d where d.code = p_code)
       or exists (select 1 from public.items i where i.code = p_code) then
      insert into public.households (code, name) values (p_code, null) on conflict do nothing;
    else
      raise exception 'household_not_found';
    end if;
  end if;
  select m.id into v_id from public.members m where m.code = p_code and m.name_tag = p_tag;
  if v_id is null then
    insert into public.members (code, name, name_tag)
    values (p_code, public.check_secret(p_name), p_tag) returning id into v_id;
  else
    update public.members m set name = public.check_secret(p_name) where m.id = v_id;
  end if;
  return v_id;
end $$;

create function public.create_household(p_code text, p_name text, p_member text, p_tag text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  if exists (select 1 from public.households h where h.code = p_code) then
    raise exception 'household_exists';
  end if;
  insert into public.households (code, name) values (p_code, public.check_secret(p_name));
  return public.join_household(p_code, p_member, p_tag);
end $$;

-- Ennen salausta luotujen ruokakuntien siirto -------------------------------------
--
-- Selain lukee vanhan ruokakunnan selväkieliset tekstit, salaa ne uudella salaisella
-- linkillä ja siirtää kaiken uudelle koodille. Vanhalle koodille ei jää mitään.

create function public.export_household(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  return jsonb_build_object(
    'exists', exists (select 1 from public.departments d where d.code = p_code)
              or exists (select 1 from public.items i where i.code = p_code)
              or exists (select 1 from public.households h where h.code = p_code),
    'name', (select h.name from public.households h where h.code = p_code),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name))
                             from public.departments d where d.code = p_code and d.name is not null), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name))
                        from public.stores s where s.code = p_code), '[]'::jsonb),
    'archives', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.store_name))
                          from public.archives a where a.code = p_code and a.store_name is not null), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'qty', i.qty))
                       from public.items i where i.code = p_code), '[]'::jsonb)
  );
end $$;

create function public.import_encrypted(p_code text, p_new_code text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  perform public.check_code(p_new_code);
  perform pg_advisory_xact_lock(hashtext('migrate:' || p_code));
  if p_code = p_new_code
     or exists (select 1 from public.households h where h.code = p_new_code)
     or exists (select 1 from public.departments d where d.code = p_new_code) then
    raise exception 'household_exists';
  end if;
  if not (exists (select 1 from public.departments d where d.code = p_code)
          or exists (select 1 from public.items i where i.code = p_code)
          or exists (select 1 from public.households h where h.code = p_code)) then
    raise exception 'household_not_found';
  end if;

  update public.departments d set code = p_new_code where d.code = p_code;
  update public.stores s set code = p_new_code where s.code = p_code;
  update public.archives a set code = p_new_code where a.code = p_code;
  update public.items i set code = p_new_code where i.code = p_code;
  delete from public.members m where m.code = p_code;
  delete from public.households h where h.code = p_code;
  insert into public.households (code, name)
  values (p_new_code, public.check_optional_secret(p_data ->> 'name'));

  update public.departments d set name = public.check_secret(x.name)
  from jsonb_to_recordset(coalesce(p_data -> 'departments', '[]'::jsonb)) as x (id uuid, name text)
  where d.id = x.id and d.code = p_new_code;
  update public.stores s set name = public.check_secret(x.name)
  from jsonb_to_recordset(coalesce(p_data -> 'stores', '[]'::jsonb)) as x (id uuid, name text)
  where s.id = x.id and s.code = p_new_code;
  update public.archives a set store_name = public.check_secret(x.name)
  from jsonb_to_recordset(coalesce(p_data -> 'archives', '[]'::jsonb)) as x (id uuid, name text)
  where a.id = x.id and a.code = p_new_code;
  update public.items i set name = public.check_secret(x.name), qty = public.check_optional_secret(x.qty)
  from jsonb_to_recordset(coalesce(p_data -> 'items', '[]'::jsonb)) as x (id uuid, name text, qty text)
  where i.id = x.id and i.code = p_new_code;
end $$;

revoke all on function
  public.check_secret(text), public.check_optional_secret(text),
  public.get_history(text), public.forget_history(text, uuid[]),
  public.join_household(text, text, text), public.create_household(text, text, text, text),
  public.export_household(text), public.import_encrypted(text, text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.get_history(text), public.forget_history(text, uuid[]),
  public.join_household(text, text, text), public.create_household(text, text, text, text),
  public.export_household(text), public.import_encrypted(text, text, jsonb)
to anon;
