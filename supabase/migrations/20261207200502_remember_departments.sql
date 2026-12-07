-- Osasto, jonka joku on valinnut tuotteelle itse, muistetaan tuotteen nimen mukaan,
-- vaikka ostos poistettaisiin listalta ostamatta. Nimi on salattu, joten tuote
-- tunnistetaan nimen HMAC-tunnisteesta (name_tag), kuten jäsenetkin.
create table public.product_departments (
  code text not null,
  name_tag text not null,
  name text not null,
  department text,
  updated_at timestamptz not null default now(),
  primary key (code, name_tag)
);
alter table public.product_departments enable row level security;
revoke all on public.product_departments from anon, authenticated;

create function public.get_product_departments(p_code text)
returns table (name_tag text, name text, department text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select p.name_tag, p.name, p.department
    from public.product_departments p
    where p.code = p_code;
end $$;

create function public.remember_department(p_code text, p_tag text, p_name text,
                                           p_department text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  if p_tag is null or length(p_tag) < 16 or length(p_tag) > 200 then
    raise exception 'invalid name tag' using errcode = '22023';
  end if;
  insert into public.product_departments (code, name_tag, name, department)
  values (p_code, p_tag, public.check_secret(p_name), public.check_optional_secret(p_department))
  on conflict (code, name_tag) do update
    set name = excluded.name, department = excluded.department, updated_at = now();
end $$;

create function public.forget_department(p_code text, p_tag text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.product_departments p where p.code = p_code and p.name_tag = p_tag;
end $$;

create or replace function public.delete_list(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  delete from public.items i where i.code = p_code;
  delete from public.archives a where a.code = p_code;
  delete from public.stores s where s.code = p_code;
  delete from public.departments d where d.code = p_code;
  delete from public.members m where m.code = p_code;
  delete from public.product_departments p where p.code = p_code;
  delete from public.households h where h.code = p_code;
end $$;

revoke all on function public.get_product_departments(text),
  public.remember_department(text, text, text, text), public.forget_department(text, text)
  from public, anon, authenticated;
grant execute on function public.get_product_departments(text),
  public.remember_department(text, text, text, text), public.forget_department(text, text)
  to anon;
