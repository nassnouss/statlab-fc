-- StatLab FC fan votes for Guess First. Paste all of this into Supabase > SQL Editor > New query, then Run. Run it once, after setup.sql.
-- One vote per account per hunch, and the first guess is the one that counts: no updates, no deletes.
-- Nobody can read who voted for what. The site only ever gets totals, from hunch_counts().
create table public.hunch_votes (
  hunch text not null check (hunch ~ '^[a-z0-9-]{1,30}$'),
  user_id uuid not null default auth.uid() references auth.users,
  guess text not null check (guess in ('t', 'f')),
  created_at timestamptz not null default now(),
  primary key (hunch, user_id)
);
alter table public.hunch_votes enable row level security;
create policy "vote as yourself" on public.hunch_votes for insert to authenticated with check (user_id = auth.uid());
revoke all on public.hunch_votes from anon, authenticated;
grant insert (hunch, guess) on public.hunch_votes to authenticated;

-- The server stamps who and when, and caps how many hunches one account can vote on.
create function public.stamp_hunch_vote() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.created_at := now();
  if (select count(*) from public.hunch_votes v where v.user_id = auth.uid()) >= 200 then raise exception 'That is a lot of votes'; end if;
  return new;
end $$;
create trigger stamp_hunch_vote before insert on public.hunch_votes for each row execute function public.stamp_hunch_vote();

-- Totals only.
create function public.hunch_counts() returns table (hunch text, yes int, n int) language sql stable security definer set search_path = '' as $$
  select v.hunch, (count(*) filter (where v.guess = 't'))::int, count(*)::int from public.hunch_votes v group by v.hunch
$$;
revoke all on function public.hunch_counts() from public;
grant execute on function public.hunch_counts() to anon, authenticated;
