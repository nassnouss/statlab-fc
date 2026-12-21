-- StatLab FC Duels. Paste all of this into Supabase > SQL Editor > New query, then Run. Safe to run once, after setup.sql.
-- A counter is a normal take with counter_of pointing at the take it answers.
-- RLS is unchanged: anyone reads, only the signed-in owner inserts, nothing can be updated or deleted.

alter table public.takes add column counter_of uuid references public.takes (id);
create index takes_by_counter on public.takes (counter_of) where counter_of is not null;

-- Replace the stamp trigger function (same checks as before, plus the duel rules).
create or replace function public.stamp_take() returns trigger language plpgsql security definer set search_path = '' as $$
declare parent public.takes;
begin
  new.user_id := auth.uid();
  new.created_at := now();
  select p.handle into new.handle from public.profiles p where p.id = auth.uid();
  if new.handle is null then raise exception 'Pick a handle before locking in'; end if;
  if (select count(*) from public.takes t where t.user_id = auth.uid() and t.created_at > now() - interval '1 day') >= 30 then
    raise exception 'That is 30 takes today. Come back tomorrow';
  end if;
  if new.counter_of is not null then
    select * into parent from public.takes t where t.id = new.counter_of;
    if parent.id is null then raise exception 'That take does not exist'; end if;
    if parent.counter_of is not null then raise exception 'Counter the original take, not a counter'; end if;
    if parent.user_id = auth.uid() then raise exception 'You cannot duel yourself'; end if;
    if exists (select 1 from public.takes t where t.user_id = auth.uid() and t.counter_of = new.counter_of) then
      raise exception 'You already countered this take';
    end if;
    -- Fair fight: the counter is graded on the same outcome as the take it answers, whatever the browser sent.
    new.receipt := jsonb_set(new.receipt, '{outcome}', coalesce(parent.receipt -> 'outcome', '"gc90"'::jsonb));
  end if;
  return new;
end $$;
-- The existing trigger stamp_take keeps pointing at this function; the immutability triggers are untouched.
