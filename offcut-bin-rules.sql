-- Offcut bin rules: how long an offcut may sit in the rack before the Offcut Stock page
-- flags it to bin. Same pattern as tce_fixing_rules: newest row = current rules, older rows
-- are history. Additive only; nothing else reads it. Applied 2026-12-09.
create table if not exists public.tce_offcut_rules (
  id bigserial primary key,
  user_id uuid not null default auth.uid(),
  rules jsonb not null,
  note text,
  saved_at timestamptz not null default now()
);
alter table public.tce_offcut_rules enable row level security;
drop policy if exists "Users manage own offcut rules" on public.tce_offcut_rules;
create policy "Users manage own offcut rules" on public.tce_offcut_rules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
