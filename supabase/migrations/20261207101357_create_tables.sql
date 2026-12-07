-- Kauppalistan taulut. Kaikki on suljettu selaimelta (RLS ilman politiikkoja);
-- sovellus käyttää vain security definer -funktioita.

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  preset text,
  name text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index departments_code_idx on public.departments (code, position);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  created_at timestamptz not null default now()
);
create index stores_code_idx on public.stores (code);

create table public.store_departments (
  store_id uuid not null references public.stores (id) on delete cascade,
  department_id uuid not null references public.departments (id) on delete cascade,
  position integer not null,
  primary key (store_id, department_id)
);
create index store_departments_department_idx on public.store_departments (department_id);

create table public.archives (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  store_id uuid references public.stores (id) on delete set null,
  store_name text,
  created_at timestamptz not null default now()
);
create index archives_code_idx on public.archives (code, created_at desc);
create index archives_store_idx on public.archives (store_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  qty text,
  department_id uuid references public.departments (id) on delete set null,
  done boolean not null default false,
  archive_id uuid references public.archives (id) on delete cascade,
  in_history boolean not null default true,
  created_at timestamptz not null default now()
);
create index items_code_idx on public.items (code, archive_id);
create index items_department_idx on public.items (department_id);
create index items_archive_idx on public.items (archive_id);

alter table public.departments enable row level security;
alter table public.stores enable row level security;
alter table public.store_departments enable row level security;
alter table public.archives enable row level security;
alter table public.items enable row level security;

revoke all on public.departments, public.stores, public.store_departments,
  public.archives, public.items from anon, authenticated;
