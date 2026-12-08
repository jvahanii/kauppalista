-- Valmiit osastot luodaan vain ruokakunnalle, joka on olemassa. Laite, jolla oli yhä poistettu
-- ruokakunta tai ruokakunta, jonka salainen linkki oli vaihdettu, loi sille valmiit osastot
-- uudelleen ennen kuin huomasi ruokakunnan kadonneen. Ne jäivät tietokantaan ilman
-- ruokakuntaa, eikä kukaan voinut enää poistaa niitä.

create or replace function public.seed_departments(p_code text, p_presets text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_code(p_code);
  perform pg_advisory_xact_lock(hashtext('departments:' || p_code));
  -- Lukko pitää ruokakunnan paikallaan (ei poistoa eikä linkin vaihtoa), kunnes osastot on luotu.
  perform 1 from public.households h where h.code = p_code for key share;
  if not found or exists (select 1 from public.departments d where d.code = p_code) then
    return;
  end if;
  insert into public.departments (code, preset, position)
  select p_code, public.check_secret(x.p), x.o
  from unnest(p_presets) with ordinality as x (p, o);
end $$;
