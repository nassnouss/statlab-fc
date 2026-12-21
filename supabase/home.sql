-- StatLab FC Home update: Undo window, Archive and Remix-free read helpers.
-- Paste all of this into Supabase > SQL Editor > New query, then Run. Run it once, after setup.sql and duels.sql.
-- Rules (SPEC 4.2):
--   * For 5 minutes after locking in, the owner can Undo (the take is removed so it can go back to a draft).
--     Sharing the Receipt ends that window at once, as does anyone having already countered it.
--   * After the window a take can only be archived. Archiving never deletes: it still counts, its link works, Duels stay.
-- RLS stays strict: nobody can update or delete takes through the site. Only the undo_take() function below can remove one,
-- and only for its owner, inside the window, before it was shared or countered.

-- 1. Archive flags (a row = archived; deleting the row un-archives).
create table public.take_archives (
  take_id uuid primary key references public.takes (id),
  user_id uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now()
);
alter table public.take_archives enable row level security;
create policy "archive flags are public" on public.take_archives for select using (true);
create policy "archive your own take after the window" on public.take_archives for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.takes t where t.id = take_id and t.user_id = auth.uid() and t.created_at < now() - interval '5 minutes'));
create policy "un-archive your own take" on public.take_archives for delete to authenticated using (user_id = auth.uid());
revoke update, truncate on public.take_archives from anon, authenticated;
grant select on public.take_archives to anon, authenticated;
grant insert, delete on public.take_archives to authenticated;

-- 2. Share marks (a row = the owner shared this take, so Undo is over). Only the owner can see or add their own.
create table public.take_shares (
  take_id uuid primary key references public.takes (id),
  user_id uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now()
);
alter table public.take_shares enable row level security;
create policy "see your own share marks" on public.take_shares for select to authenticated using (user_id = auth.uid());
create policy "mark your own take shared" on public.take_shares for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.takes t where t.id = take_id and t.user_id = auth.uid()));
revoke update, delete, truncate on public.take_shares from anon, authenticated;
grant select, insert on public.take_shares to authenticated;

-- 3. The one narrow door through the "locked forever" guard: undo_take() sets a private flag for its own delete.
create or replace function public.locked_forever() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and tg_table_name = 'takes' and current_setting('statlab.undo', true) = old.id::text then
    return old;
  end if;
  raise exception 'Locked takes and handles cannot be changed';
end $$;

create or replace function public.undo_take(tid uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.takes;
begin
  select * into t from public.takes x where x.id = tid and x.user_id = auth.uid();
  if t.id is null then raise exception 'That take is not yours'; end if;
  if t.created_at < now() - interval '5 minutes' then raise exception 'The Undo window has closed. You can archive it instead'; end if;
  if exists (select 1 from public.take_shares s where s.take_id = tid) then raise exception 'You shared it, so it is locked in for good'; end if;
  if exists (select 1 from public.takes c where c.counter_of = tid) then raise exception 'Someone already countered it'; end if;
  perform set_config('statlab.undo', tid::text, true);
  delete from public.takes where id = tid;
end $$;
revoke all on function public.undo_take(uuid) from public, anon;
grant execute on function public.undo_take(uuid) to authenticated;
