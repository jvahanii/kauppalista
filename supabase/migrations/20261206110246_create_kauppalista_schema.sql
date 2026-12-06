-- Kauppalistan tietokanta.
-- Taulu on suljettu suoralta käytöltä (RLS päällä, ei käytäntöjä).
-- Selain pääsee tietoihin vain alla olevien security definer -funktioiden kautta,
-- ja jokainen funktio vaatii vähintään 16 merkin pituisen listakoodin.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null check (char_length(name) between 1 and 200),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index items_code_created_at_idx on public.items (code, created_at);

alter table public.items enable row level security;
revoke all on table public.items from anon, authenticated;

-- Listan tuotteet: ostamattomat ensin, vanhimmat ensin.
create function public.get_items(p_code text)
returns table (id uuid, name text, done boolean, created_at timestamptz)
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
    select i.id, i.name, i.done, i.created_at
    from public.items i
    where i.code = p_code
    order by i.done, i.created_at;
end;
$$;

create function public.add_item(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if char_length(v_name) = 0 then
    raise exception 'Tuotteen nimi puuttuu';
  end if;
  insert into public.items (code, name)
  values (p_code, left(v_name, 200))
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
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  update public.items
  set done = coalesce(p_done, false)
  where id = p_id and code = p_code;
end;
$$;

create function public.remove_item(p_code text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  delete from public.items
  where id = p_id and code = p_code;
end;
$$;

-- Poistaa listalta kaikki ostetuiksi merkityt tuotteet ja palauttaa niiden määrän.
create function public.clear_done(p_code text)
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
  delete from public.items
  where code = p_code and done;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.get_items(text) from public, anon, authenticated;
revoke all on function public.add_item(text, text) from public, anon, authenticated;
revoke all on function public.set_done(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.remove_item(text, uuid) from public, anon, authenticated;
revoke all on function public.clear_done(text) from public, anon, authenticated;

grant execute on function public.get_items(text) to anon;
grant execute on function public.add_item(text, text) to anon;
grant execute on function public.set_done(text, uuid, boolean) to anon;
grant execute on function public.remove_item(text, uuid) to anon;
grant execute on function public.clear_done(text) to anon;
