-- Run this once in Supabase Dashboard > SQL Editor.
-- The app uses Google Auth, so all data is restricted to authenticated users.

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_currency text not null default 'TWD' check (display_currency in ('TWD', 'USD')),
  state jsonb not null default '{"holdings": [], "cash": {"TWD": 0, "USD": 0}}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  side text not null check (side in ('buy', 'sell')),
  market text not null check (market in ('TW', 'US')),
  symbol text not null check (char_length(trim(symbol)) > 0),
  quantity numeric(20, 4) not null check (quantity > 0),
  price numeric(20, 4) not null check (price > 0),
  currency text not null check (currency in ('TWD', 'USD')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists trades_portfolio_occurred_at_idx
  on public.trades (portfolio_id, occurred_at desc);

alter table public.portfolios
  add column if not exists initial_state jsonb;

create index if not exists trades_portfolio_occurred_at_id_idx
  on public.trades (portfolio_id, occurred_at desc, id desc);

alter table public.portfolios enable row level security;
alter table public.trades enable row level security;

grant select, insert, update on public.portfolios to authenticated;
grant select, insert on public.trades to authenticated;

drop policy if exists "Users can read their own portfolio" on public.portfolios;
create policy "Users can read their own portfolio"
  on public.portfolios for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own portfolio" on public.portfolios;
create policy "Users can create their own portfolio"
  on public.portfolios for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own portfolio" on public.portfolios;
create policy "Users can update their own portfolio"
  on public.portfolios for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own trades" on public.trades;
create policy "Users can read their own trades"
  on public.trades for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.portfolios
      where portfolios.id = trades.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can create their own trades" on public.trades;
create policy "Users can create their own trades"
  on public.trades for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.portfolios
      where portfolios.id = trades.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

create or replace function public.save_trade(
  p_portfolio_id uuid,
  p_side text,
  p_market text,
  p_symbol text,
  p_quantity numeric,
  p_price numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_state jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  saved_trade public.trades;
begin
  if not exists (
    select 1 from public.portfolios
    where id = p_portfolio_id
      and user_id = (select auth.uid())
  ) then
    raise exception 'Portfolio not found';
  end if;

  insert into public.trades (
    portfolio_id, user_id, side, market, symbol, quantity, price, currency, occurred_at
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_side,
    p_market,
    upper(trim(p_symbol)),
    p_quantity,
    p_price,
    p_currency,
    coalesce(p_occurred_at, now())
  )
  returning * into saved_trade;

  update public.portfolios
  set state = p_state, updated_at = now()
  where id = p_portfolio_id
    and user_id = (select auth.uid());

  if not found then
    raise exception 'Portfolio update failed';
  end if;

  return jsonb_build_object(
    'id', saved_trade.id,
    'occurred_at', saved_trade.occurred_at,
    'created_at', saved_trade.created_at
  );
end;
$$;

grant execute on function public.save_trade(uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb)
  to authenticated;

create or replace function public.set_initial_portfolio(
  p_portfolio_id uuid,
  p_initial_state jsonb,
  p_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_initial_state jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  select initial_state into saved_initial_state
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Portfolio not found';
  end if;
  if saved_initial_state is not null then
    raise exception 'Initial portfolio is already set';
  end if;

  update public.portfolios
  set initial_state = p_initial_state,
      state = p_state,
      updated_at = now()
  where id = p_portfolio_id
    and user_id = (select auth.uid());
end;
$$;

create or replace function public.replace_trade(
  p_portfolio_id uuid,
  p_trade_id uuid,
  p_side text,
  p_market text,
  p_symbol text,
  p_quantity numeric,
  p_price numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_trade public.trades;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  perform 1
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
    and initial_state is not null
  for update;

  if not found then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;

  update public.trades
  set side = p_side,
      market = p_market,
      symbol = upper(trim(p_symbol)),
      quantity = p_quantity,
      price = p_price,
      currency = p_currency,
      occurred_at = p_occurred_at
  where id = p_trade_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  returning * into saved_trade;

  if not found then
    raise exception 'Trade not found';
  end if;

  update public.portfolios
  set state = p_state, updated_at = now()
  where id = p_portfolio_id
    and user_id = (select auth.uid());

  return jsonb_build_object(
    'id', saved_trade.id,
    'occurred_at', saved_trade.occurred_at,
    'created_at', saved_trade.created_at
  );
end;
$$;

create or replace function public.delete_trade(
  p_portfolio_id uuid,
  p_trade_id uuid,
  p_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  perform 1
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
    and initial_state is not null
  for update;

  if not found then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;

  delete from public.trades
  where id = p_trade_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid());

  if not found then
    raise exception 'Trade not found';
  end if;

  update public.portfolios
  set state = p_state, updated_at = now()
  where id = p_portfolio_id
    and user_id = (select auth.uid());
end;
$$;

revoke all on function public.set_initial_portfolio(uuid, jsonb, jsonb) from public;
revoke all on function public.replace_trade(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb) from public;
revoke all on function public.delete_trade(uuid, uuid, jsonb) from public;
grant execute on function public.set_initial_portfolio(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.replace_trade(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb) to authenticated;
grant execute on function public.delete_trade(uuid, uuid, jsonb) to authenticated;

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  target_amount numeric(20, 2) not null check (target_amount > 0),
  current_amount numeric(20, 2) not null default 0 check (current_amount >= 0),
  target_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists goals_user_target_date_idx
  on public.goals (user_id, target_date asc, created_at asc);

alter table public.goals enable row level security;

revoke all on table public.goals from anon;
grant select, insert, update, delete on table public.goals to authenticated;

drop policy if exists "Users can read their own goals" on public.goals;
create policy "Users can read their own goals"
  on public.goals for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own goals" on public.goals;
create policy "Users can create their own goals"
  on public.goals for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own goals" on public.goals;
create policy "Users can update their own goals"
  on public.goals for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own goals" on public.goals;
create policy "Users can delete their own goals"
  on public.goals for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.watch_conditions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  market text not null check (market in ('TW', 'US')),
  symbol text not null check (char_length(trim(symbol)) between 1 and 20),
  target_type text not null default 'holding' check (target_type in ('holding', 'watching')),
  condition_type text not null check (condition_type in ('price_above', 'price_below')),
  threshold numeric(20, 4) not null check (threshold > 0),
  enabled boolean not null default true,
  evaluation_state text not null default 'normal' check (evaluation_state in ('normal', 'attention')),
  lifecycle_state text not null default 'active' check (lifecycle_state in ('active', 'ended')),
  last_value numeric(20, 4) check (last_value is null or last_value > 0),
  last_data_date date,
  triggered_at timestamptz,
  ended_at timestamptz,
  viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists watch_conditions_user_state_idx
  on public.watch_conditions (user_id, enabled, lifecycle_state, last_data_date desc);

alter table public.watch_conditions enable row level security;

revoke all on table public.watch_conditions from anon;
grant select, insert, update, delete on table public.watch_conditions to authenticated;

drop policy if exists "Users can read their own watch conditions" on public.watch_conditions;
create policy "Users can read their own watch conditions"
  on public.watch_conditions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own watch conditions" on public.watch_conditions;
create policy "Users can create their own watch conditions"
  on public.watch_conditions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own watch conditions" on public.watch_conditions;
create policy "Users can update their own watch conditions"
  on public.watch_conditions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete ended watch conditions" on public.watch_conditions;
create policy "Users can delete ended watch conditions"
  on public.watch_conditions for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and lifecycle_state = 'ended'
  );

create table if not exists public.daily_asset_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  total_value numeric(20, 2) not null check (total_value >= 0),
  total_unrealized_pnl numeric(20, 2),
  stock_value numeric(20, 2) not null check (stock_value >= 0),
  cash_value numeric(20, 2) not null check (cash_value >= 0),
  source text,
  created_at timestamptz not null default now(),
  unique (user_id, snapshot_date)
);

alter table public.daily_asset_snapshots
  add column if not exists total_unrealized_pnl numeric(20, 2);

alter table public.daily_asset_snapshots
  add column if not exists source text;

alter table public.daily_asset_snapshots enable row level security;

revoke all on table public.daily_asset_snapshots from anon;
grant select, insert on table public.daily_asset_snapshots to authenticated;

drop policy if exists "Users can read their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can read their own daily asset snapshots"
  on public.daily_asset_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can create their own daily asset snapshots"
  on public.daily_asset_snapshots for insert to authenticated
  with check ((select auth.uid()) = user_id);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null default current_date,
  content text not null check (char_length(trim(content)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.journal_entries
  add column if not exists updated_at timestamptz not null default now();

create index if not exists journal_entries_user_date_idx
  on public.journal_entries (user_id, entry_date desc, created_at desc);

alter table public.journal_entries enable row level security;

grant select, insert, update, delete on public.journal_entries to authenticated;

drop policy if exists "Users can read their own journal entries" on public.journal_entries;
create policy "Users can read their own journal entries"
  on public.journal_entries for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own journal entries" on public.journal_entries;
create policy "Users can create their own journal entries"
  on public.journal_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own journal entries" on public.journal_entries;
create policy "Users can update their own journal entries"
  on public.journal_entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own journal entries" on public.journal_entries;
create policy "Users can delete their own journal entries"
  on public.journal_entries for delete to authenticated
  using ((select auth.uid()) = user_id);
