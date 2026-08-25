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
    'occurred_at', saved_trade.occurred_at
  );
end;
$$;

grant execute on function public.save_trade(uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb)
  to authenticated;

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
