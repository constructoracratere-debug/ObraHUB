-- ======================================================================
-- ObraHub — quote_approvals (enlaces de firma de cotizaciones)
-- Run this in: Supabase Dashboard → SQL Editor → New query → paste → Run
--
-- Cada fila es una cotización que un contratista le mandó a un cliente con
-- enlace corto (/approve/{id}). Cuando el cliente firma, se guardan aquí su
-- nombre, cédula, fecha y firma. Mientras esta tabla no exista, la app guarda
-- lo mismo como archivo en el bucket project-files/quote-links (respaldo).
-- ======================================================================

create table if not exists public.quote_approvals (
  id                text primary key,
  owner_id          uuid not null references auth.users (id) on delete cascade,
  number            text not null default '',
  title             text not null default '',
  brand             text not null default '',
  phone             text,
  total             numeric not null default 0,
  items             jsonb not null default '[]',
  signed_name       text,
  signed_id_number  text,
  signed_at         timestamptz,
  signature         text,
  created_at        timestamptz not null default now()
);

comment on table public.quote_approvals is
  'Cotizaciones enviadas con enlace de aprobación y la firma digital del cliente.';

create index if not exists quote_approvals_owner_idx on public.quote_approvals (owner_id, created_at desc);
create index if not exists quote_approvals_signed_idx  on public.quote_approvals (owner_id, signed_at desc);

alter table public.quote_approvals enable row level security;

-- El contratista solo ve las suyas; nadie firma ni edita desde el navegador
-- (la firma la guarda el servidor con su llave, validando nombre, cédula y firma).
drop policy if exists "quote_approvals_select_own" on public.quote_approvals;
create policy "quote_approvals_select_own" on public.quote_approvals for select
  using (owner_id = auth.uid());

drop policy if exists "quote_approvals_insert_own" on public.quote_approvals;
create policy "quote_approvals_insert_own" on public.quote_approvals for insert
  with check (owner_id = auth.uid());
