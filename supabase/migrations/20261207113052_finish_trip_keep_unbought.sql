-- Kauppareissun päätös: ostetut tallentuvat vanhaksi listaksi. Ostamatta jääneet
-- pysyvät oletuksena listalla; halutessa ne siirtyvät samaan vanhaan listaan
-- merkinnällä "ei ostettu".

create function public.finish_trip(p_code text, p_store_id uuid default null,
                                   p_keep_unbought boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_store uuid; v_store_name text; v_keep boolean := coalesce(p_keep_unbought, true);
begin
  perform public.check_code(p_code);
  if not exists (select 1 from public.items i
                 where i.code = p_code and i.archive_id is null and (i.done or not v_keep)) then
    return null;
  end if;
  select s.id, s.name into v_store, v_store_name
  from public.stores s where s.id = p_store_id and s.code = p_code;
  insert into public.archives (code, store_id, store_name)
  values (p_code, v_store, v_store_name) returning id into v_id;
  update public.items i set archive_id = v_id
  where i.code = p_code and i.archive_id is null and (i.done or not v_keep);
  return v_id;
end $$;

-- Vanhan listan tuotteille myös tieto, ostettiinko ne.
create or replace function public.get_archives(p_code text)
returns table (id uuid, store_name text, created_at timestamptz, items jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select a.id, a.store_name, a.created_at,
           coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty,
                                                 'department_id', i.department_id, 'done', i.done)
                              order by i.done desc, i.created_at) filter (where i.id is not null), '[]'::jsonb)
    from public.archives a
    left join public.items i on i.archive_id = a.id
    where a.code = p_code
    group by a.id, a.store_name, a.created_at
    order by a.created_at desc
    limit 200;
end $$;

revoke all on function public.finish_trip(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.finish_trip(text, uuid, boolean) to anon;
