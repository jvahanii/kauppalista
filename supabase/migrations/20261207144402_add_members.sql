-- Ruokakunnan jäsenet: liittyminen tapahtuu kirjautumissivulla omalla nimellä
-- ja ruokakunnan salaisella linkillä (linkissä on ruokakunnan koodi).

-- Vanhoilla ruokakunnilla ei välttämättä ole vielä nimeä.
alter table public.households alter column name drop not null;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  created_at timestamptz not null default now()
);
create unique index members_code_name on public.members (code, lower(name));
alter table public.members enable row level security;
revoke all on public.members from anon, authenticated;

-- Liittyy ruokakuntaan nimellä. Ruokakunnan pitää olla jo olemassa, joten väärä
-- linkki ei luo uutta tyhjää ruokakuntaa. Sama nimi uudelleen (esim. toisella
-- laitteella) palauttaa saman jäsenen.
create function public.join_household(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := public.clean_name(p_name, 60);
  v_id uuid;
begin
  perform public.check_code(p_code);
  if not exists (select 1 from public.households h where h.code = p_code) then
    if exists (select 1 from public.departments d where d.code = p_code)
       or exists (select 1 from public.items i where i.code = p_code) then
      insert into public.households (code, name) values (p_code, null) on conflict do nothing;
    else
      raise exception 'household_not_found';
    end if;
  end if;
  select m.id into v_id from public.members m where m.code = p_code and lower(m.name) = lower(v_name);
  if v_id is null then
    insert into public.members (code, name) values (p_code, v_name) returning id into v_id;
  end if;
  return v_id;
end $$;

-- Uusi ruokakunta nimellä, ja luoja liitetään sen ensimmäiseksi jäseneksi.
create function public.create_household(p_code text, p_name text, p_member text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  if exists (select 1 from public.households h where h.code = p_code) then
    raise exception 'household_exists';
  end if;
  insert into public.households (code, name) values (p_code, public.clean_name(p_name, 60));
  return public.join_household(p_code, p_member);
end $$;

create function public.get_members(p_code text)
returns table (id uuid, name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query select m.id, m.name from public.members m where m.code = p_code order by m.created_at;
end $$;

create function public.remove_member(p_code text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.members m where m.code = p_code and m.id = p_id;
end $$;

-- Koko ruokakunnan poisto poistaa myös sen jäsenet.
create or replace function public.delete_list(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.code = p_code;
  delete from public.archives a where a.code = p_code;
  delete from public.stores s where s.code = p_code;
  delete from public.departments d where d.code = p_code;
  delete from public.members m where m.code = p_code;
  delete from public.households h where h.code = p_code;
end $$;

revoke all on function public.join_household(text, text), public.create_household(text, text, text),
  public.get_members(text), public.remove_member(text, uuid)
  from public, anon, authenticated;
grant execute on function public.join_household(text, text), public.create_household(text, text, text),
  public.get_members(text), public.remove_member(text, uuid) to anon;
