-- =====================================================================
-- SSK Price List & Quotation — Supabase High-Speed Schema (20,000+ Rows)
-- Copy and run this entire script in Supabase Dashboard -> SQL Editor
-- =====================================================================

-- 1. Enable trigram extension for instant partial-text search (< 0.3s)
create extension if not exists pg_trgm;

-- 2. Create products table matching Google Sheets "Price list" (Columns A-I)
create table if not exists public.products (
  id text primary key,
  code text not null default '',
  name text not null default '',
  pkg text not null default '-',
  unit text not null default 'ชิ้น',
  price numeric(12, 2) not null default 0,
  discount text not null default '0%',
  cash_percent text not null default '3%',
  note text not null default '-',
  category text not null default 'อื่นๆ',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

-- 3. Create GIN Trigram & B-Tree indexes for 20,000+ rows
create index if not exists idx_products_name_trgm
  on public.products using gin (name gin_trgm_ops);

create index if not exists idx_products_code_trgm
  on public.products using gin (code gin_trgm_ops);

create index if not exists idx_products_category
  on public.products (category);

create index if not exists idx_products_updated_at_desc
  on public.products (updated_at desc);

-- 4. Auto-update updated_at timestamp on upsert/update
create or replace function public.set_products_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before insert or update on public.products
  for each row
  execute function public.set_products_updated_at();

-- 5. Enable Row Level Security (RLS) & policies for Vercel (anon) + GAS (service_role)
alter table public.products enable row level security;

drop policy if exists "Allow anon read products" on public.products;
create policy "Allow anon read products"
  on public.products for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon insert products" on public.products;
create policy "Allow anon insert products"
  on public.products for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon update products" on public.products;
create policy "Allow anon update products"
  on public.products for update
  to anon, authenticated
  using (true)
  with check (true);

-- 6. RPC Function: Remove only rows deleted from Google Sheets (no table truncate)
create or replace function public.cleanup_deleted_products(active_ids text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer := 0;
begin
  if active_ids is null or coalesce(array_length(active_ids, 1), 0) = 0 then
    return 0;
  end if;

  delete from public.products
  where not (id = any(active_ids));

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.cleanup_deleted_products(text[]) from public;
grant execute on function public.cleanup_deleted_products(text[]) to service_role;

-- 7. Enable Supabase Realtime for public.products
alter table public.products replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
end
$$;
