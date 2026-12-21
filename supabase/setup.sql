-- StatLab FC database. Paste all of this into Supabase > SQL Editor > New query, then Run. Safe to run once.
-- Anyone can read takes (that's how Receipt links work). Only the signed-in owner can add one.
-- Nobody, owner included, can edit or delete a locked take through the site.

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users,
  handle text not null check (handle ~ '^[A-Za-z0-9_.]{1,20}$'),
  created_at timestamptz not null default now()
);
create unique index profiles_handle_unique on public.profiles (lower(handle));

create table public.takes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users,
  handle text not null default '',
  receipt jsonb not null check (pg_column_size(receipt) < 8000),
  created_at timestamptz not null default now()
);
create index takes_by_user on public.takes (user_id, created_at desc);

-- Row-level security: read for everyone, insert only as yourself, no update or delete policies at all.
alter table public.profiles enable row level security;
alter table public.takes enable row level security;
create policy "profiles are public" on public.profiles for select using (true);
create policy "claim your own handle" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "takes are public" on public.takes for select using (true);
create policy "lock your own take" on public.takes for insert to authenticated with check (user_id = auth.uid());
revoke update, delete, truncate on public.profiles, public.takes from anon, authenticated;
-- Explicit grants, so this works whether or not the project exposes new tables automatically.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.takes to anon, authenticated;
grant insert on public.profiles, public.takes to authenticated;

-- The server stamps who and when, so a take's lock-in time can't be faked from the browser.
create function public.stamp_take() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.created_at := now();
  select p.handle into new.handle from public.profiles p where p.id = auth.uid();
  if new.handle is null then raise exception 'Pick a handle before locking in'; end if;
  if (select count(*) from public.takes t where t.user_id = auth.uid() and t.created_at > now() - interval '1 day') >= 30 then
    raise exception 'That is 30 takes today. Come back tomorrow';
  end if;
  return new;
end $$;
create trigger stamp_take before insert on public.takes for each row execute function public.stamp_take();

-- Belt and braces: even admin tools can't quietly rewrite history.
create function public.locked_forever() returns trigger language plpgsql as $$
begin raise exception 'Locked takes and handles cannot be changed'; end $$;
create trigger takes_locked before update or delete on public.takes for each row execute function public.locked_forever();
create trigger profiles_locked before update on public.profiles for each row execute function public.locked_forever();
