alter table public.trips add column name text check (name is null or char_length(name) between 1 and 80);

drop function public.get_trips(text, integer);

create function public.get_trips(p_code text, p_limit integer default 50)
returns table(id uuid, finished_at timestamptz, name text, items jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  return query
    select t.id, t.finished_at, t.name,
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

-- Nimeää kauppareissun. Tyhjä nimi palauttaa päivämäärän näkyviin.
create function public.rename_trip(p_code text, p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 80), '');
begin
  if p_code is null or char_length(p_code) < 16 then
    raise exception 'Listakoodin pitää olla vähintään 16 merkkiä';
  end if;
  update public.trips set name = v_name where id = p_id and code = p_code;
end;
$$;

revoke all on function public.get_trips(text, integer) from public, anon, authenticated;
revoke all on function public.rename_trip(text, uuid, text) from public, anon, authenticated;
grant execute on function public.get_trips(text, integer) to anon;
grant execute on function public.rename_trip(text, uuid, text) to anon;
