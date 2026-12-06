-- Muokattavat osastot. Sovelluksessa on valmiit oletusosastot; tähän tauluun
-- tallennetaan listakohtaiset muutokset: uudet osastot, nimen ja emojin vaihdot,
-- järjestys ja poistetut (hidden) oletusosastot. Tyhjä kenttä = oletusarvo.
create table public.departments (
  code text not null,
  dept_id text not null check (char_length(dept_id) between 1 and 40),
  name text check (name is null or char_length(name) between 1 and 60),
  emoji text check (emoji is null or char_length(emoji) between 1 and 16),
  sort integer,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (code, dept_id)
);

alter table public.departments enable row level security;
revoke all on table public.departments from anon, authenticated;

create function public.get_departments(p_code text)
returns table (dept_id text, name text, emoji text, sort integer, hidden boolean)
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
    select d.dept_id, d.name, d.emoji, d.sort, d.hidden
    from public.departments d
    where d.code = p_code
    order by d.created_at;
end;
$$;

-- Tallentaa osaston nimen ja emojin. Ilman p_dept_id:tä luo uuden osaston.
-- Palauttaa osaston tunnisteen.
create function public.save_department(p_code text, p_dept_id text, p_name text, p_emoji text)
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
  if v_id is null then
    v_id := 'oma-' || substr(md5(gen_random_uuid()::text), 1, 10);
  end if;
  if char_length(v_id) > 40 then
    raise exception 'Virheellinen osasto';
  end if;
  insert into public.departments (code, dept_id, name, emoji, hidden)
  values (p_code, v_id, v_name, v_emoji, false)
  on conflict (code, dept_id) do update
    set name = excluded.name, emoji = excluded.emoji, hidden = false;
  return v_id;
end;
$$;

-- Tallentaa osastojen oletusjärjestyksen (tunnisteet järjestyksessä).
create function public.set_department_order(p_code text, p_ids text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  insert into public.departments (code, dept_id, sort)
  select p_code, x.id, x.n::integer
  from unnest(coalesce(p_ids[1:100], '{}')) with ordinality as x(id, n)
  where char_length(x.id) between 1 and 40
  on conflict (code, dept_id) do update set sort = excluded.sort;
end;
$$;

-- Poistaa osaston. Sen tuotteet siirtyvät Muut-osastoon. Muut-osastoa ei voi poistaa.
create function public.remove_department(p_code text, p_dept_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  if p_dept_id is null or p_dept_id = 'muut' or char_length(p_dept_id) > 40 then
    raise exception 'Tätä osastoa ei voi poistaa';
  end if;
  insert into public.departments (code, dept_id, hidden)
  values (p_code, p_dept_id, true)
  on conflict (code, dept_id) do update set hidden = true;
  update public.items set category = 'muut' where code = p_code and category = p_dept_id;
  update public.products set category = 'muut' where code = p_code and category = p_dept_id;
end;
$$;

revoke all on function public.get_departments(text) from public, anon, authenticated;
revoke all on function public.save_department(text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_department_order(text, text[]) from public, anon, authenticated;
revoke all on function public.remove_department(text, text) from public, anon, authenticated;

grant execute on function public.get_departments(text) to anon;
grant execute on function public.save_department(text, text, text, text) to anon;
grant execute on function public.set_department_order(text, text[]) to anon;
grant execute on function public.remove_department(text, text) to anon;
