-- Items can be put in order within their department by dragging. The order is shared by the
-- household: a lower sort_order comes first, and items without one (new ones) come after the
-- ordered ones, oldest first. The numbers only matter between items of the same department.
alter table public.items add column sort_order integer;

drop function public.get_items(text);
create function public.get_items(p_code text)
returns table (id uuid, name text, qty text, department text, done boolean, created_at timestamptz, sort_order integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.check_code(p_code);
  return query
    select i.id, i.name, i.qty, i.department, i.done, i.created_at, i.sort_order
    from public.items i
    where i.code = p_code and i.archive_id is null
    order by i.created_at;
end $$;

revoke all on function public.get_items(text) from public, anon, authenticated;
grant execute on function public.get_items(text) to anon;

-- Gives the listed items the order 1, 2, 3… as given.
create function public.set_item_order(p_code text, p_ids uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  update public.items i set sort_order = x.o
  from unnest(p_ids) with ordinality as x (id, o)
  where i.id = x.id and i.code = p_code and i.archive_id is null;
end $$;

revoke all on function public.set_item_order(text, uuid[]) from public, anon, authenticated;
grant execute on function public.set_item_order(text, uuid[]) to anon;
