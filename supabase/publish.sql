-- StatLab FC Publishing: publish a metric under your handle, fork with credit, adopt, leaderboards.
-- Paste all of this into Supabase > SQL Editor > New query, then Run. Run it once, after setup.sql, duels.sql and home.sql.
-- Rules (SPEC sections 3, 5 and 6):
--   * A published metric can never be edited or deleted, by anyone, through the site or the API. "Edit" means publish a new one.
--   * The publish time and the author's handle are stamped by the server, so neither can be faked from the browser.
--   * The test target is chosen once, at publish, and is locked with the rest of the row.
--   * A fork must point at a real metric and must change something. Re-publishing someone else's exact formula
--     without forking it is refused, so credit can't be skipped.

-- 1. The metrics themselves.
create table public.metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users,
  handle text not null default '',
  name text not null check (char_length(name) between 1 and 40),
  claim text not null check (char_length(claim) between 1 and 120),
  formula text not null check (char_length(formula) between 1 and 400),
  formula_norm text not null default '',
  pos smallint[] not null check (cardinality(pos) between 1 and 4 and pos <@ array[1,2,3,4]::smallint[]),
  target text not null check (target in ('pts90', 'gc90', 'xgi90', 'cs90', 'minutes')),
  thr integer not null default 450 check (thr between 0 and 3420),
  season text not null check (season ~ '^[0-9]{4}-[0-9]{2}$'),
  data_gw integer not null check (data_gw between 1 and 38),
  fork_of uuid references public.metrics (id),
  fork_house text check (fork_house ~ '^[a-z0-9-]{1,30}$'),   -- a fork of one of StatLab's own built-in metrics (they live in the site code, not this table)
  check (fork_of is null or fork_house is null),
  created_at timestamptz not null default now()
);
create unique index metrics_one_name_per_author on public.metrics (user_id, lower(name));
create index metrics_by_time on public.metrics (created_at desc);
create index metrics_by_author on public.metrics (lower(handle));
create index metrics_by_parent on public.metrics (fork_of) where fork_of is not null;
create index metrics_by_formula on public.metrics (formula_norm);

-- 2. Adoption: one row per account per metric. You can un-adopt, you can't adopt your own.
create table public.metric_adopts (
  metric_id uuid not null references public.metrics (id),
  user_id uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now(),
  primary key (metric_id, user_id)
);

-- 3. Row-level security: everyone reads, signed-in users add their own, and metrics have no update or delete policy at all.
alter table public.metrics enable row level security;
alter table public.metric_adopts enable row level security;
create policy "metrics are public" on public.metrics for select using (true);
create policy "publish as yourself" on public.metrics for insert to authenticated with check (user_id = auth.uid());
create policy "adoptions are public" on public.metric_adopts for select using (true);
create policy "adopt as yourself" on public.metric_adopts for insert to authenticated with check (
  user_id = auth.uid() and not exists (select 1 from public.metrics m where m.id = metric_id and m.user_id = auth.uid()));
create policy "un-adopt your own" on public.metric_adopts for delete to authenticated using (user_id = auth.uid());
revoke update, delete, truncate on public.metrics from anon, authenticated;
revoke update, truncate on public.metric_adopts from anon, authenticated;
grant select on public.metrics, public.metric_adopts to anon, authenticated;
grant insert on public.metrics to authenticated;
grant insert, delete on public.metric_adopts to authenticated;

-- 4. Adoption counts for the "Most adopted" board.
create view public.metric_adoptions as select metric_id, count(*)::int as n from public.metric_adopts group by metric_id;
grant select on public.metric_adoptions to anon, authenticated;

-- 5. Server stamps and publishing rules.
create function public.stamp_metric() returns trigger language plpgsql security definer set search_path = '' as $$
declare parent public.metrics; twin public.metrics;
begin
  new.user_id := auth.uid();
  new.created_at := now();
  select p.handle into new.handle from public.profiles p where p.id = auth.uid();
  if new.handle is null then raise exception 'Pick a handle before publishing'; end if;
  new.formula := btrim(new.formula);
  new.name := btrim(new.name);
  new.claim := btrim(new.claim);
  if new.claim = '' or new.name = '' then raise exception 'A metric needs a name and a one-line claim'; end if;
  new.pos := (select array_agg(distinct x order by x) from unnest(new.pos) x);
  new.formula_norm := lower(regexp_replace(new.formula, '\s+', '', 'g'));
  if (select count(*) from public.metrics m where m.user_id = auth.uid() and m.created_at > now() - interval '1 day') >= 10 then
    raise exception 'That is 10 metrics today. Come back tomorrow';
  end if;
  if new.fork_of is not null then
    select * into parent from public.metrics m where m.id = new.fork_of;
    if parent.id is null then raise exception 'The metric you forked does not exist'; end if;
    if parent.formula_norm = new.formula_norm and parent.pos = new.pos and parent.target = new.target then
      raise exception 'A fork has to change something: the formula, the positions or the target';
    end if;
  elsif new.fork_house is null then
    select * into twin from public.metrics m
      where m.formula_norm = new.formula_norm and m.pos = new.pos and m.target = new.target and m.user_id <> auth.uid()
      order by m.created_at limit 1;
    if twin.id is not null then raise exception 'That exact metric is already published by @%. Fork it to credit them', twin.handle; end if;
  end if;
  return new;
end $$;
create trigger stamp_metric before insert on public.metrics for each row execute function public.stamp_metric();

-- Belt and braces: even admin tools can't quietly rewrite a published metric.
create function public.metrics_locked() returns trigger language plpgsql as $$
begin raise exception 'Published metrics cannot be changed'; end $$;
create trigger metrics_locked before update or delete on public.metrics for each row execute function public.metrics_locked();
