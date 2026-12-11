-- Past purchases also tell when they were bought: the time the shopping trip that
-- held them as bought was finished. Items never bought have no date.
drop function public.get_history(text);
create function public.get_history(p_code text)
returns table (id uuid, name text, qty text, department text, created_at timestamptz, bought_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department, i.created_at,
           case when i.done then a.created_at end
    from public.items i
    left join public.archives a on a.id = i.archive_id
    where i.code = p_code and i.in_history
    order by i.created_at desc
    limit 5000;
end $$;

revoke all on function public.get_history(text) from public, anon, authenticated;
grant execute on function public.get_history(text) to anon;
