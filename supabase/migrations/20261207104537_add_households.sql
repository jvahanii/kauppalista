-- Ruokakunnan nimi, jonka kaikki ruokakunnan jäsenet näkevät.
-- Ruokakunta tunnistetaan samalla koodilla kuin sen kauppalista.

create table public.households (
  code text primary key,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.households enable row level security;
revoke all on public.households from anon, authenticated;

create function public.get_household(p_code text)
returns table (name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query select h.name from public.households h where h.code = p_code;
end $$;

create function public.set_household_name(p_code text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  insert into public.households (code, name) values (p_code, public.clean_name(p_name, 60))
  on conflict (code) do update set name = excluded.name;
end $$;

-- Koko ruokakunnan poisto poistaa nyt myös sen nimen.
create or replace function public.delete_list(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.code = p_code;
  delete from public.archives a where a.code = p_code;
  delete from public.stores s where s.code = p_code;
  delete from public.departments d where d.code = p_code;
  delete from public.households h where h.code = p_code;
end $$;

revoke all on function public.get_household(text), public.set_household_name(text, text)
  from public, anon, authenticated;
grant execute on function public.get_household(text), public.set_household_name(text, text) to anon;
