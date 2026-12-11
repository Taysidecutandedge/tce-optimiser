-- Security check, 11 Dec 2026. Already applied to Supabase (migration security_lock_customers_orders).
-- Kept here as a record. The public (anon) role can no longer read or change customers or orders.
drop policy if exists "Allow insert customers" on public.tce_customers;
drop policy if exists "Allow select own customer" on public.tce_customers;
drop policy if exists "Allow update own customer" on public.tce_customers;
drop policy if exists "Allow insert orders" on public.tce_orders;
drop policy if exists "Allow select orders" on public.tce_orders;
drop policy if exists "Allow update orders" on public.tce_orders;
create policy "signed in full orders" on public.tce_orders for all to authenticated using (true) with check (true);
revoke all on public.tce_customers, public.tce_orders from anon;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
alter function public.tce_hardware_touch() set search_path = public, pg_temp;
