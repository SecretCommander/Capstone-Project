-- =====================================================================
-- Batch Open PO  (dipakai oleh /api/v1/batches)
-- Jalankan SEKALI di Supabase -> SQL Editor. Aman diulang (IF NOT EXISTS).
-- =====================================================================

create table if not exists public.batches (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  title       text not null,
  description text,
  deadline    date,                              -- tenggat pemesanan (YYYY-MM-DD)
  status      text not null default 'draft',     -- disarankan: draft | open | closed
  products    jsonb not null default '[]'::jsonb, -- [{ id, name, price, sizes[], colors[], ... }]
  fields      jsonb not null default '[]'::jsonb, -- [{ id, label, type, required, options, ... }]
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists batches_status_idx     on public.batches (status);
create index if not exists batches_created_at_idx on public.batches (created_at desc);

-- Kunci akses: hanya backend (service-role key) yang boleh membaca/menulis.
-- RLS aktif TANPA kebijakan -> kunci anon/publik tidak bisa menyentuh tabel ini.
alter table public.batches enable row level security;

-- Hak akses untuk backend (service_role). Tanpa ini backend mendapat
-- "permission denied for table batches" pada proyek yang tidak memberi hak otomatis.
grant usage on schema public to service_role;
grant all on table public.batches to service_role;
