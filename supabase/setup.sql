-- MAVORA: run once in Supabase > SQL Editor
-- Remembers which orders already got a confirmation email (one email per order).
create table if not exists public.order_emails (
  order_number text primary key,
  sent_at timestamptz not null default now()
);
-- RLS on with no policies = only the Edge Function (service role) can use it.
alter table public.order_emails enable row level security;
