-- Run this once in Supabase Dashboard > SQL Editor.
-- Personal data is restricted to authenticated users; shared market history is public read-only.

create table if not exists public.account_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'disabled')),
  disabled_reason text,
  disabled_at timestamptz,
  disabled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.account_profiles enable row level security;

revoke all on table public.account_profiles from anon, authenticated;
grant select on table public.account_profiles to authenticated;
grant all on table public.account_profiles to service_role;

drop policy if exists "Users can read their own account profile" on public.account_profiles;
create policy "Users can read their own account profile"
  on public.account_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;
grant execute on function public.handle_new_user() to service_role, postgres;

drop trigger if exists on_auth_user_created_account_profile on auth.users;
create trigger on_auth_user_created_account_profile
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

insert into public.account_profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create or replace function public.is_active_account()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.account_profiles
    where user_id = (select auth.uid())
      and status = 'active'
  );
$$;

revoke all on function public.is_active_account() from public, anon, authenticated, service_role;
grant execute on function public.is_active_account() to authenticated;

create or replace function public.prevent_last_active_admin_change()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'admin'
      and old.status = 'active'
      and not exists (
        select 1
        from public.account_profiles
        where user_id <> old.user_id
          and role = 'admin'
          and status = 'active'
      ) then
      raise exception 'Cannot remove the last active admin';
    end if;
    return old;
  end if;

  if old.role = 'admin'
    and old.status = 'active'
    and (new.role <> 'admin' or new.status <> 'active')
    and not exists (
      select 1
      from public.account_profiles
      where user_id <> old.user_id
        and role = 'admin'
        and status = 'active'
    ) then
    raise exception 'Cannot remove the last active admin';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_last_active_admin_change() from public, anon, authenticated, service_role;
grant execute on function public.prevent_last_active_admin_change() to service_role, postgres;

drop trigger if exists account_profiles_last_admin_guard on public.account_profiles;
create constraint trigger account_profiles_last_admin_guard
  after update or delete on public.account_profiles
  deferrable initially immediate
  for each row execute procedure public.prevent_last_active_admin_change();

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  target_user_id uuid,
  action text not null check (action in ('disable', 'enable', 'delete', 'role_change', 'settings_change')),
  reason text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_at_idx
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;

revoke all on table public.admin_audit_logs from anon, authenticated;
grant all on table public.admin_audit_logs to service_role;

create table if not exists public.system_settings (
  id boolean primary key default true check (id = true),
  maintenance_mode boolean not null default false,
  maintenance_message text not null default '系統正在整理資料，稍後再回來看看。',
  daily_batch_enabled boolean not null default true,
  display_name text not null default '投資日誌',
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.system_settings enable row level security;

revoke all on table public.system_settings from anon, authenticated;
grant all on table public.system_settings to service_role;

insert into public.system_settings (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.user_layouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  layout jsonb not null check (jsonb_typeof(layout) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists user_layouts_user_updated_idx
  on public.user_layouts (user_id, updated_at desc);

alter table public.user_layouts enable row level security;

revoke all on table public.user_layouts from anon, authenticated;
grant select, insert, update, delete on table public.user_layouts to authenticated;

drop policy if exists "Users can read their own layouts" on public.user_layouts;
create policy "Users can read their own layouts"
  on public.user_layouts for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own layouts" on public.user_layouts;
create policy "Users can create their own layouts"
  on public.user_layouts for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own layouts" on public.user_layouts;
create policy "Users can update their own layouts"
  on public.user_layouts for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can delete their own layouts" on public.user_layouts;
create policy "Users can delete their own layouts"
  on public.user_layouts for delete to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

create table if not exists public.user_quote_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tw_source_order jsonb not null default '["fugle", "finmind", "yahoo", "twse"]'::jsonb,
  us_source_order jsonb not null default '["yahoo", "alphaVantage", "fred"]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    jsonb_typeof(tw_source_order) = 'array'
    and jsonb_array_length(tw_source_order) = 4
    and tw_source_order @> '["fugle", "finmind", "yahoo", "twse"]'::jsonb
  ),
  check (
    jsonb_typeof(us_source_order) = 'array'
    and jsonb_array_length(us_source_order) = 3
    and us_source_order @> '["yahoo", "alphaVantage", "fred"]'::jsonb
  )
);

alter table public.user_quote_preferences enable row level security;

revoke all on table public.user_quote_preferences from anon, authenticated;
grant select, insert, update on table public.user_quote_preferences to authenticated;
grant all on table public.user_quote_preferences to service_role;

drop policy if exists "Users can read their own quote preferences" on public.user_quote_preferences;
create policy "Users can read their own quote preferences"
  on public.user_quote_preferences for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own quote preferences" on public.user_quote_preferences;
create policy "Users can create their own quote preferences"
  on public.user_quote_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own quote preferences" on public.user_quote_preferences;
create policy "Users can update their own quote preferences"
  on public.user_quote_preferences for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

create table if not exists public.user_ai_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_summary_level text not null default 'short' check (account_summary_level in ('off', 'one_line', 'short', 'full')),
  account_summary_format text not null default 'paragraph' check (account_summary_format in ('paragraph', 'bullets')),
  portfolio_summary_level text not null default 'account' check (portfolio_summary_level in ('account', 'off', 'one_line', 'short', 'full')),
  portfolio_summary_format text not null default 'account' check (portfolio_summary_format in ('account', 'paragraph', 'bullets')),
  include_journal_notes boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_ai_preferences enable row level security;

revoke all on table public.user_ai_preferences from anon, authenticated;
grant select, insert, update on table public.user_ai_preferences to authenticated;
grant all on table public.user_ai_preferences to service_role;

drop policy if exists "Users can read their own AI preferences" on public.user_ai_preferences;
create policy "Users can read their own AI preferences"
  on public.user_ai_preferences for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own AI preferences" on public.user_ai_preferences;
create policy "Users can create their own AI preferences"
  on public.user_ai_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own AI preferences" on public.user_ai_preferences;
create policy "Users can update their own AI preferences"
  on public.user_ai_preferences for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

create table if not exists public.user_display_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme_preference text not null default 'system' check (theme_preference in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_display_preferences enable row level security;

revoke all on table public.user_display_preferences from anon, authenticated;
grant select, insert, update on table public.user_display_preferences to authenticated;
grant all on table public.user_display_preferences to service_role;

drop policy if exists "Users can read their own display preferences" on public.user_display_preferences;
create policy "Users can read their own display preferences"
  on public.user_display_preferences for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own display preferences" on public.user_display_preferences;
create policy "Users can create their own display preferences"
  on public.user_display_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own display preferences" on public.user_display_preferences;
create policy "Users can update their own display preferences"
  on public.user_display_preferences for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_currency text not null default 'TWD' check (display_currency in ('TWD', 'USD')),
  state jsonb not null default '{"holdings": [], "cash": {"TWD": 0, "USD": 0}}'::jsonb,
  initial_state jsonb,
  initial_date date,
  ledger_version bigint not null default 0 check (ledger_version >= 0),
  initial_version bigint not null default 0 check (initial_version >= 0),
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
  fee numeric(20, 2) not null default 0 check (fee >= 0),
  tax numeric(20, 2) not null default 0 check (tax >= 0),
  currency text not null check (currency in ('TWD', 'USD')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  transaction_group_id uuid not null default gen_random_uuid(),
  version integer not null default 1 check (version > 0),
  status text not null default 'active' check (status in ('active', 'superseded', 'voided')),
  previous_version_id uuid references public.trades(id) on delete set null,
  voided_at timestamptz,
  void_reason text
);

create table if not exists public.cash_dividends (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  market text not null check (market in ('TW', 'US')),
  symbol text not null check (char_length(trim(symbol)) > 0),
  amount numeric(20, 2) not null check (amount > 0),
  currency text not null check (currency in ('TWD', 'USD')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  transaction_group_id uuid not null default gen_random_uuid(),
  version integer not null default 1 check (version > 0),
  status text not null default 'active' check (status in ('active', 'superseded', 'voided')),
  previous_version_id uuid references public.cash_dividends(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  check ((market = 'TW' and currency = 'TWD') or (market = 'US' and currency = 'USD'))
);

create table if not exists public.corporate_events (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('stock_dividend', 'split', 'reverse_split', 'ex_right_ex_dividend')),
  market text not null check (market in ('TW', 'US')),
  symbol text not null check (char_length(trim(symbol)) > 0),
  share_ratio numeric(20, 10) not null default 0 check (share_ratio >= 0),
  cash_amount numeric(20, 2) not null default 0 check (cash_amount >= 0),
  currency text not null check (currency in ('TWD', 'USD')),
  effective_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  transaction_group_id uuid not null default gen_random_uuid(),
  version integer not null default 1 check (version > 0),
  status text not null default 'active' check (status in ('active', 'superseded', 'voided')),
  previous_version_id uuid references public.corporate_events(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  check ((market = 'TW' and currency = 'TWD') or (market = 'US' and currency = 'USD')),
  check (
    (event_type = 'stock_dividend' and share_ratio > 0 and cash_amount = 0)
    or (event_type = 'split' and share_ratio > 1 and cash_amount = 0)
    or (event_type = 'reverse_split' and share_ratio > 0 and share_ratio < 1 and cash_amount = 0)
    or (event_type = 'ex_right_ex_dividend' and (share_ratio > 0 or cash_amount > 0))
  )
);

create index if not exists trades_portfolio_occurred_at_idx
  on public.trades (portfolio_id, occurred_at desc);

alter table public.portfolios
  add column if not exists initial_state jsonb;

alter table public.portfolios
  add column if not exists initial_date date;

alter table public.portfolios
  add column if not exists ledger_version bigint not null default 0;

alter table public.portfolios
  add column if not exists initial_version bigint not null default 0;

alter table public.trades
  add column if not exists transaction_group_id uuid;

alter table public.trades
  add column if not exists version integer not null default 1;

alter table public.trades
  add column if not exists status text not null default 'active';

alter table public.trades
  add column if not exists previous_version_id uuid;

alter table public.trades
  add column if not exists voided_at timestamptz;

alter table public.trades
  add column if not exists void_reason text;

alter table public.trades
  add column if not exists fee numeric(20, 2) not null default 0;

alter table public.trades
  add column if not exists tax numeric(20, 2) not null default 0;

update public.trades
set fee = 0
where fee is null;

update public.trades
set tax = 0
where tax is null;

alter table public.trades
  alter column fee set default 0,
  alter column fee set not null,
  alter column tax set default 0,
  alter column tax set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trades_version_positive_check'
      and conrelid = 'public.trades'::regclass
  ) then
    alter table public.trades
      add constraint trades_version_positive_check check (version > 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'trades_status_valid_check'
      and conrelid = 'public.trades'::regclass
  ) then
    alter table public.trades
      add constraint trades_status_valid_check check (status in ('active', 'superseded', 'voided'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'trades_fee_non_negative_check'
      and conrelid = 'public.trades'::regclass
  ) then
    alter table public.trades
      add constraint trades_fee_non_negative_check check (fee >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'trades_tax_non_negative_check'
      and conrelid = 'public.trades'::regclass
  ) then
    alter table public.trades
      add constraint trades_tax_non_negative_check check (tax >= 0);
  end if;
end $$;

update public.trades
set transaction_group_id = id
where transaction_group_id is null;

alter table public.trades
  alter column transaction_group_id set default gen_random_uuid();

alter table public.trades
  alter column transaction_group_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trades_previous_version_id_fkey'
      and conrelid = 'public.trades'::regclass
  ) then
    alter table public.trades
      add constraint trades_previous_version_id_fkey
      foreign key (previous_version_id) references public.trades(id) on delete set null;
  end if;
end $$;

update public.portfolios
set initial_version = 1
where initial_state is not null
  and initial_version = 0;

update public.portfolios as portfolio
set ledger_version = greatest(
  portfolio.initial_version,
  coalesce((select max(trade.version) from public.trades as trade where trade.portfolio_id = portfolio.id), 0),
  coalesce((select max(dividend.version) from public.cash_dividends as dividend where dividend.portfolio_id = portfolio.id), 0),
  coalesce((select max(event.version) from public.corporate_events as event where event.portfolio_id = portfolio.id), 0)
)
where portfolio.ledger_version = 0;

create index if not exists trades_portfolio_occurred_at_id_idx
  on public.trades (portfolio_id, occurred_at desc, id desc);

create unique index if not exists trades_group_version_idx
  on public.trades (transaction_group_id, version);

create unique index if not exists trades_one_active_version_idx
  on public.trades (transaction_group_id)
  where status = 'active';

create index if not exists trades_portfolio_status_occurred_at_idx
  on public.trades (portfolio_id, status, occurred_at desc, created_at desc);

create index if not exists cash_dividends_portfolio_occurred_at_id_idx
  on public.cash_dividends (portfolio_id, occurred_at desc, id desc);

create unique index if not exists cash_dividends_group_version_idx
  on public.cash_dividends (transaction_group_id, version);

create unique index if not exists cash_dividends_one_active_version_idx
  on public.cash_dividends (transaction_group_id)
  where status = 'active';

create index if not exists cash_dividends_portfolio_status_occurred_at_idx
  on public.cash_dividends (portfolio_id, status, occurred_at desc, created_at desc);

alter table public.corporate_events
  add column if not exists event_type text,
  add column if not exists share_ratio numeric(20, 10) not null default 0,
  add column if not exists cash_amount numeric(20, 2) not null default 0,
  add column if not exists effective_at timestamptz not null default now(),
  add column if not exists transaction_group_id uuid,
  add column if not exists version integer not null default 1,
  add column if not exists status text not null default 'active',
  add column if not exists previous_version_id uuid,
  add column if not exists voided_at timestamptz,
  add column if not exists void_reason text;

update public.corporate_events
set share_ratio = 0
where share_ratio is null;

update public.corporate_events
set cash_amount = 0
where cash_amount is null;

update public.corporate_events
set transaction_group_id = id
where transaction_group_id is null;

alter table public.corporate_events
  alter column event_type set not null,
  alter column share_ratio set default 0,
  alter column share_ratio set not null,
  alter column cash_amount set default 0,
  alter column cash_amount set not null,
  alter column effective_at set default now(),
  alter column effective_at set not null,
  alter column transaction_group_id set default gen_random_uuid(),
  alter column transaction_group_id set not null,
  alter column version set default 1,
  alter column version set not null,
  alter column status set default 'active',
  alter column status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_event_type_valid_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_event_type_valid_check
      check (event_type in ('stock_dividend', 'split', 'reverse_split', 'ex_right_ex_dividend'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_share_ratio_non_negative_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_share_ratio_non_negative_check check (share_ratio >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_cash_amount_non_negative_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_cash_amount_non_negative_check check (cash_amount >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_values_valid_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_values_valid_check
      check (
        (event_type = 'stock_dividend' and share_ratio > 0 and cash_amount = 0)
        or (event_type = 'split' and share_ratio > 1 and cash_amount = 0)
        or (event_type = 'reverse_split' and share_ratio > 0 and share_ratio < 1 and cash_amount = 0)
        or (event_type = 'ex_right_ex_dividend' and (share_ratio > 0 or cash_amount > 0))
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_status_valid_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_status_valid_check check (status in ('active', 'superseded', 'voided'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_version_positive_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_version_positive_check check (version > 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_market_currency_check'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_market_currency_check
      check ((market = 'TW' and currency = 'TWD') or (market = 'US' and currency = 'USD'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'corporate_events_previous_version_id_fkey'
      and conrelid = 'public.corporate_events'::regclass
  ) then
    alter table public.corporate_events
      add constraint corporate_events_previous_version_id_fkey
      foreign key (previous_version_id) references public.corporate_events(id) on delete set null;
  end if;
end $$;

create index if not exists corporate_events_portfolio_effective_at_id_idx
  on public.corporate_events (portfolio_id, effective_at desc, id desc);

create unique index if not exists corporate_events_group_version_idx
  on public.corporate_events (transaction_group_id, version);

create unique index if not exists corporate_events_one_active_version_idx
  on public.corporate_events (transaction_group_id)
  where status = 'active';

create index if not exists corporate_events_portfolio_status_effective_at_idx
  on public.corporate_events (portfolio_id, status, effective_at desc, created_at desc);

create table if not exists public.portfolio_baseline_versions (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version bigint not null check (version > 0),
  state jsonb not null,
  initial_date date,
  created_at timestamptz not null default now(),
  unique (portfolio_id, version)
);

create index if not exists portfolio_baseline_versions_portfolio_idx
  on public.portfolio_baseline_versions (portfolio_id, version desc);

alter table public.portfolio_baseline_versions
  add column if not exists initial_date date;

update public.portfolio_baseline_versions
set initial_date = (created_at at time zone 'Asia/Taipei')::date
where initial_date is null;

alter table public.portfolio_baseline_versions
  alter column initial_date set not null;

insert into public.portfolio_baseline_versions (portfolio_id, user_id, version, state, initial_date, created_at)
select id, user_id, 1, initial_state,
  coalesce(initial_date, (created_at at time zone 'Asia/Taipei')::date),
  created_at
from public.portfolios
where initial_state is not null
on conflict (portfolio_id, version) do nothing;

update public.portfolios as portfolio
set initial_date = baseline.initial_date
from (
  select distinct on (portfolio_id) portfolio_id, initial_date
  from public.portfolio_baseline_versions
  order by portfolio_id, version desc
) as baseline
where portfolio.id = baseline.portfolio_id
  and portfolio.initial_state is not null
  and portfolio.initial_date is null;

create table if not exists public.portfolio_ledger_snapshots (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ledger_version bigint not null check (ledger_version > 0),
  baseline_version bigint not null check (baseline_version > 0),
  event_type text not null check (event_type in ('baseline_set', 'baseline_corrected', 'trade_created', 'trade_edited', 'trade_voided', 'trade_restored', 'cash_dividend_created', 'cash_dividend_edited', 'cash_dividend_voided', 'cash_dividend_restored', 'corporate_event_created', 'corporate_event_edited', 'corporate_event_voided', 'corporate_event_restored')),
  trade_id uuid references public.trades(id) on delete set null,
  cash_dividend_id uuid references public.cash_dividends(id) on delete set null,
  corporate_event_id uuid references public.corporate_events(id) on delete set null,
  state jsonb not null,
  created_at timestamptz not null default now(),
  unique (portfolio_id, ledger_version)
);

alter table public.portfolio_ledger_snapshots
  add column if not exists cash_dividend_id uuid;

alter table public.portfolio_ledger_snapshots
  add column if not exists corporate_event_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'portfolio_ledger_snapshots_cash_dividend_id_fkey'
      and conrelid = 'public.portfolio_ledger_snapshots'::regclass
  ) then
    alter table public.portfolio_ledger_snapshots
      add constraint portfolio_ledger_snapshots_cash_dividend_id_fkey
      foreign key (cash_dividend_id) references public.cash_dividends(id) on delete set null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'portfolio_ledger_snapshots_corporate_event_id_fkey'
      and conrelid = 'public.portfolio_ledger_snapshots'::regclass
  ) then
    alter table public.portfolio_ledger_snapshots
      add constraint portfolio_ledger_snapshots_corporate_event_id_fkey
      foreign key (corporate_event_id) references public.corporate_events(id) on delete set null;
  end if;
end $$;

alter table public.portfolio_ledger_snapshots
  drop constraint if exists portfolio_ledger_snapshots_event_type_check;

alter table public.portfolio_ledger_snapshots
  add constraint portfolio_ledger_snapshots_event_type_check
  check (event_type in ('baseline_set', 'baseline_corrected', 'trade_created', 'trade_edited', 'trade_voided', 'trade_restored', 'cash_dividend_created', 'cash_dividend_edited', 'cash_dividend_voided', 'cash_dividend_restored', 'corporate_event_created', 'corporate_event_edited', 'corporate_event_voided', 'corporate_event_restored'));

create index if not exists portfolio_ledger_snapshots_portfolio_created_idx
  on public.portfolio_ledger_snapshots (portfolio_id, created_at desc);

create index if not exists portfolio_ledger_snapshots_trade_idx
  on public.portfolio_ledger_snapshots (trade_id);

create index if not exists portfolio_ledger_snapshots_cash_dividend_idx
  on public.portfolio_ledger_snapshots (cash_dividend_id);

create index if not exists portfolio_ledger_snapshots_corporate_event_idx
  on public.portfolio_ledger_snapshots (corporate_event_id);

alter table public.portfolios enable row level security;
alter table public.trades enable row level security;
alter table public.cash_dividends enable row level security;
alter table public.corporate_events enable row level security;
alter table public.portfolio_baseline_versions enable row level security;
alter table public.portfolio_ledger_snapshots enable row level security;

revoke all on table public.portfolios from anon, authenticated;
grant select on public.portfolios to authenticated;
grant insert (user_id, display_currency) on public.portfolios to authenticated;
grant update (display_currency) on public.portfolios to authenticated;

revoke all on table public.trades from anon, authenticated;
grant select on public.trades to authenticated;

revoke all on table public.cash_dividends from anon, authenticated;
grant select on public.cash_dividends to authenticated;

revoke all on table public.corporate_events from anon, authenticated;
grant select on public.corporate_events to authenticated;

revoke all on table public.portfolio_baseline_versions from anon, authenticated;
grant select on public.portfolio_baseline_versions to authenticated;

revoke all on table public.portfolio_ledger_snapshots from anon, authenticated;
grant select on public.portfolio_ledger_snapshots to authenticated;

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

drop policy if exists "Users can read their own cash dividends" on public.cash_dividends;
create policy "Users can read their own cash dividends"
  on public.cash_dividends for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.portfolios
      where portfolios.id = cash_dividends.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own corporate events" on public.corporate_events;
create policy "Users can read their own corporate events"
  on public.corporate_events for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.portfolios
      where portfolios.id = corporate_events.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own baseline versions" on public.portfolio_baseline_versions;
create policy "Users can read their own baseline versions"
  on public.portfolio_baseline_versions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own ledger snapshots" on public.portfolio_ledger_snapshots;
create policy "Users can read their own ledger snapshots"
  on public.portfolio_ledger_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

create schema if not exists private;
revoke all on schema private from public;

create or replace function private.validate_portfolio_state(p_state jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  holding jsonb;
  currency_code text;
  cash_value numeric;
begin
  if p_state is null
    or jsonb_typeof(p_state) <> 'object'
    or jsonb_typeof(p_state->'holdings') <> 'array'
    or jsonb_typeof(p_state->'cash') <> 'object' then
    raise exception '資產狀態格式無效';
  end if;

  for currency_code in select unnest(array['TWD', 'USD']) loop
    if coalesce(jsonb_typeof(p_state->'cash'->currency_code), '') <> 'number' then
      raise exception '現金資料格式無效';
    end if;
    cash_value := (p_state->'cash'->>currency_code)::numeric;
    if cash_value < 0 then
      raise exception '現金不可小於 0';
    end if;
  end loop;

  for holding in select value from jsonb_array_elements(p_state->'holdings') loop
    if coalesce(holding->>'market', '') not in ('TW', 'US')
      or coalesce(char_length(trim(holding->>'symbol')), 0) = 0
      or coalesce(holding->>'currency', '') not in ('TWD', 'USD')
      or ((holding->>'market') = 'TW' and (holding->>'currency') <> 'TWD')
      or ((holding->>'market') = 'US' and (holding->>'currency') <> 'USD')
      or coalesce(jsonb_typeof(holding->'quantity'), '') <> 'number'
      or coalesce(jsonb_typeof(holding->'averageCost'), '') <> 'number'
      or (holding->>'quantity')::numeric <= 0
      or (holding->>'averageCost')::numeric <= 0 then
      raise exception '持股資料格式無效';
    end if;
  end loop;
end;
$$;

create or replace function private.apply_cash_dividend_to_state(
  p_state jsonb,
  p_market text,
  p_symbol text,
  p_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cash_value numeric;
  symbol_key text := upper(trim(coalesce(p_symbol, '')));
begin
  perform private.validate_portfolio_state(p_state);

  if p_market not in ('TW', 'US') then
    raise exception '市場無效';
  end if;
  if p_currency not in ('TWD', 'USD') then
    raise exception '股利幣別無效';
  end if;
  if (p_market = 'TW' and p_currency <> 'TWD') or (p_market = 'US' and p_currency <> 'USD') then
    raise exception '市場與股利幣別不一致';
  end if;
  if symbol_key = '' or p_amount is null or p_amount <= 0 or p_amount = 'NaN'::numeric then
    raise exception '現金股利資料無效';
  end if;

  cash_value := (p_state->'cash'->>p_currency)::numeric;
  return jsonb_set(
    p_state,
    array['cash', p_currency],
    to_jsonb(cash_value + p_amount),
    false
  );
end;
$$;

create or replace function private.apply_corporate_event_to_state(
  p_state jsonb,
  p_event_type text,
  p_market text,
  p_symbol text,
  p_share_ratio numeric,
  p_cash_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_state jsonb;
  holdings jsonb;
  holding jsonb;
  symbol_key text := upper(trim(coalesce(p_symbol, '')));
  holding_index integer := null;
  index_value integer;
  share_multiplier numeric;
  old_quantity numeric;
  old_average_cost numeric;
begin
  perform private.validate_portfolio_state(p_state);

  if coalesce(p_event_type, '') not in ('stock_dividend', 'split', 'reverse_split', 'ex_right_ex_dividend') then
    raise exception '企業事件類型無效';
  end if;
  if coalesce(p_market, '') not in ('TW', 'US') then
    raise exception '市場無效';
  end if;
  if coalesce(p_currency, '') not in ('TWD', 'USD')
    or (p_market = 'TW' and p_currency <> 'TWD')
    or (p_market = 'US' and p_currency <> 'USD') then
    raise exception '市場與企業事件幣別不一致';
  end if;
  if symbol_key = '' then
    raise exception '股票代號不可為空白';
  end if;
  if p_share_ratio is null or p_share_ratio < 0 or p_share_ratio = 'NaN'::numeric then
    raise exception '企業事件股數比例不可小於 0';
  end if;
  if p_cash_amount is null or p_cash_amount < 0 or p_cash_amount = 'NaN'::numeric then
    raise exception '企業事件現金金額不可小於 0';
  end if;
  if p_event_type = 'stock_dividend' and p_share_ratio <= 0 then
    raise exception '股票股利比例必須大於 0';
  end if;
  if p_event_type = 'split' and p_share_ratio <= 1 then
    raise exception '拆股比例必須大於 1';
  end if;
  if p_event_type = 'reverse_split' and (p_share_ratio <= 0 or p_share_ratio >= 1) then
    raise exception '合併比例必須介於 0 和 1 之間';
  end if;
  if p_event_type <> 'ex_right_ex_dividend' and p_cash_amount <> 0 then
    raise exception '只有除權息可以記錄現金金額';
  end if;
  if p_event_type = 'ex_right_ex_dividend' and p_share_ratio = 0 and p_cash_amount = 0 then
    raise exception '除權息至少要有股數比例或現金金額';
  end if;

  holdings := p_state->'holdings';
  if jsonb_array_length(holdings) > 0 then
    for index_value in 0 .. jsonb_array_length(holdings) - 1 loop
      holding := holdings->index_value;
      if holding->>'market' = p_market and upper(trim(holding->>'symbol')) = symbol_key then
        holding_index := index_value;
        exit;
      end if;
    end loop;
  end if;

  if holding_index is null then
    return p_state;
  end if;

  holding := holdings->holding_index;
  if holding->>'currency' <> p_currency then
    raise exception '企業事件幣別與目前持股不一致';
  end if;

  share_multiplier := case
    when p_event_type in ('split', 'reverse_split') then p_share_ratio
    else 1 + p_share_ratio
  end;
  old_quantity := (holding->>'quantity')::numeric;
  old_average_cost := (holding->>'averageCost')::numeric;
  next_state := jsonb_set(
    p_state,
    array['holdings', holding_index::text],
    holding || jsonb_build_object(
      'quantity', old_quantity * share_multiplier,
      'averageCost', old_average_cost / share_multiplier
    ),
    false
  );

  if p_cash_amount > 0 then
    next_state := jsonb_set(
      next_state,
      array['cash', p_currency],
      to_jsonb((next_state->'cash'->>p_currency)::numeric + p_cash_amount),
      false
    );
  end if;
  return next_state;
end;
$$;

drop function if exists private.apply_trade_to_state(jsonb, text, text, text, numeric, numeric, text);

create or replace function private.apply_trade_to_state(
  p_state jsonb,
  p_side text,
  p_market text,
  p_symbol text,
  p_quantity numeric,
  p_price numeric,
  p_fee numeric,
  p_tax numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_state jsonb;
  holdings jsonb;
  holding jsonb;
  symbol_key text := upper(trim(coalesce(p_symbol, '')));
  holding_index integer := null;
  index_value integer;
  cash_value numeric;
  amount numeric;
  total_cost numeric;
  net_proceeds numeric;
  old_quantity numeric;
  old_average_cost numeric;
  new_quantity numeric;
  new_average_cost numeric;
begin
  perform private.validate_portfolio_state(p_state);

  if p_side not in ('buy', 'sell') then
    raise exception '交易方向無效';
  end if;
  if p_market not in ('TW', 'US') then
    raise exception '市場無效';
  end if;
  if (p_market = 'TW' and p_currency <> 'TWD') or (p_market = 'US' and p_currency <> 'USD') then
    raise exception '市場與交易幣別不一致';
  end if;
  if symbol_key = '' or p_quantity is null or p_quantity <= 0 or p_price is null or p_price <= 0 then
    raise exception '交易資料無效';
  end if;
  if p_fee is null or p_fee < 0 or p_fee = 'NaN'::numeric then
    raise exception '手續費不可小於 0';
  end if;
  if p_tax is null or p_tax < 0 or p_tax = 'NaN'::numeric then
    raise exception '交易稅不可小於 0';
  end if;

  holdings := p_state->'holdings';
  if jsonb_array_length(holdings) > 0 then
    for index_value in 0 .. jsonb_array_length(holdings) - 1 loop
      holding := holdings->index_value;
      if holding->>'market' = p_market and upper(trim(holding->>'symbol')) = symbol_key then
        holding_index := index_value;
        exit;
      end if;
    end loop;
  end if;

  amount := p_quantity * p_price;
  total_cost := amount + p_fee + p_tax;
  cash_value := (p_state->'cash'->>p_currency)::numeric;

  if p_side = 'buy' then
    if cash_value < total_cost then
      raise exception '買入所需現金不足';
    end if;

    if holding_index is not null then
      holding := holdings->holding_index;
      if holding->>'currency' <> p_currency then
        raise exception '交易幣別與目前持股不一致';
      end if;
      old_quantity := (holding->>'quantity')::numeric;
      old_average_cost := (holding->>'averageCost')::numeric;
      new_quantity := old_quantity + p_quantity;
      new_average_cost := ((old_quantity * old_average_cost) + total_cost) / new_quantity;
      next_state := jsonb_set(
        p_state,
        array['holdings', holding_index::text],
        holding || jsonb_build_object('quantity', new_quantity, 'averageCost', new_average_cost),
        false
      );
    else
      next_state := jsonb_set(
        p_state,
        '{holdings}',
        holdings || jsonb_build_array(jsonb_build_object(
          'market', p_market,
          'symbol', symbol_key,
          'quantity', p_quantity,
          'averageCost', total_cost / p_quantity,
          'currency', p_currency
        )),
        false
      );
    end if;

    return jsonb_set(
      next_state,
      array['cash', p_currency],
      to_jsonb(cash_value - total_cost),
      false
    );
  end if;

  if holding_index is null then
    raise exception '找不到要賣出的持股';
  end if;

  holding := holdings->holding_index;
  if holding->>'currency' <> p_currency then
    raise exception '交易幣別與目前持股不一致';
  end if;
  old_quantity := (holding->>'quantity')::numeric;
  if p_quantity > old_quantity then
    raise exception '賣出股數不可超過目前持股';
  end if;
  if p_fee + p_tax > amount then
    raise exception '手續費與交易稅不可超過成交金額';
  end if;

  new_quantity := old_quantity - p_quantity;
  net_proceeds := amount - p_fee - p_tax;
  next_state := jsonb_set(
    p_state,
    array['cash', p_currency],
    to_jsonb(cash_value + net_proceeds),
    false
  );

  if new_quantity = 0 then
    return jsonb_set(next_state, '{holdings}', holdings - holding_index, false);
  end if;

  return jsonb_set(
    next_state,
    array['holdings', holding_index::text],
    holding || jsonb_build_object('quantity', new_quantity),
    false
  );
end;
$$;

drop function if exists private.rebuild_portfolio_state(uuid, jsonb);

create or replace function private.rebuild_portfolio_state(
  p_portfolio_id uuid,
  p_initial_state jsonb,
  p_initial_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  rebuilt_state jsonb := p_initial_state;
  event_row record;
begin
  perform private.validate_portfolio_state(p_initial_state);

  -- ponytail: JSONB holdings keep this MVP small; normalize holdings into rows if portfolios become large.
  for event_row in
    select *
    from (
      select
        'trade'::text as event_kind,
        trade_row.occurred_at,
        trade_row.created_at,
        trade_row.id,
        trade_row.side,
        trade_row.market,
        trade_row.symbol,
        trade_row.quantity,
        trade_row.price,
        trade_row.fee,
        trade_row.tax,
        trade_row.currency,
        null::numeric as dividend_amount,
        null::text as corporate_event_type,
        null::numeric as share_ratio,
        null::numeric as cash_amount
      from public.trades as trade_row
      where trade_row.portfolio_id = p_portfolio_id
        and trade_row.status = 'active'
        and (p_initial_date is null or (trade_row.occurred_at at time zone 'Asia/Taipei')::date >= p_initial_date)
      union all
      select
        'cash_dividend'::text as event_kind,
        dividend_row.occurred_at,
        dividend_row.created_at,
        dividend_row.id,
        null::text as side,
        dividend_row.market,
        dividend_row.symbol,
        null::numeric as quantity,
        null::numeric as price,
        null::numeric as fee,
        null::numeric as tax,
        dividend_row.currency,
        dividend_row.amount as dividend_amount,
        null::text as corporate_event_type,
        null::numeric as share_ratio,
        null::numeric as cash_amount
      from public.cash_dividends as dividend_row
      where dividend_row.portfolio_id = p_portfolio_id
        and dividend_row.status = 'active'
        and (p_initial_date is null or (dividend_row.occurred_at at time zone 'Asia/Taipei')::date >= p_initial_date)
      union all
      select
        'corporate_event'::text as event_kind,
        event_row.effective_at,
        event_row.created_at,
        event_row.id,
        null::text as side,
        event_row.market,
        event_row.symbol,
        null::numeric as quantity,
        null::numeric as price,
        null::numeric as fee,
        null::numeric as tax,
        event_row.currency,
        null::numeric as dividend_amount,
        event_row.event_type as corporate_event_type,
        event_row.share_ratio,
        event_row.cash_amount
      from public.corporate_events as event_row
      where event_row.portfolio_id = p_portfolio_id
        and event_row.status = 'active'
        and (p_initial_date is null or (event_row.effective_at at time zone 'Asia/Taipei')::date >= p_initial_date)
    ) as events
    order by occurred_at asc, created_at asc, id asc
  loop
    if event_row.event_kind = 'trade' then
      rebuilt_state := private.apply_trade_to_state(
        rebuilt_state,
        event_row.side,
        event_row.market,
        event_row.symbol,
        event_row.quantity,
        event_row.price,
        event_row.fee,
        event_row.tax,
        event_row.currency
      );
    elsif event_row.event_kind = 'cash_dividend' then
      rebuilt_state := private.apply_cash_dividend_to_state(
        rebuilt_state,
        event_row.market,
        event_row.symbol,
        event_row.dividend_amount,
        event_row.currency
      );
    else
      rebuilt_state := private.apply_corporate_event_to_state(
        rebuilt_state,
        event_row.corporate_event_type,
        event_row.market,
        event_row.symbol,
        event_row.share_ratio,
        event_row.cash_amount,
        event_row.currency
      );
    end if;
  end loop;

  return rebuilt_state;
end;
$$;

revoke all on function private.validate_portfolio_state(jsonb) from public, anon, authenticated;
revoke all on function private.apply_trade_to_state(jsonb, text, text, text, numeric, numeric, numeric, numeric, text) from public, anon, authenticated;
revoke all on function private.apply_cash_dividend_to_state(jsonb, text, text, numeric, text) from public, anon, authenticated;
revoke all on function private.apply_corporate_event_to_state(jsonb, text, text, text, numeric, numeric, text) from public, anon, authenticated;
revoke all on function private.rebuild_portfolio_state(uuid, jsonb, date) from public, anon, authenticated;

drop function if exists public.save_trade(uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb);
drop function if exists public.set_initial_portfolio(uuid, jsonb, jsonb);
drop function if exists public.replace_trade(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, jsonb);
drop function if exists public.delete_trade(uuid, uuid, jsonb);
drop function if exists public.set_portfolio_baseline(uuid, jsonb, bigint);
drop function if exists public.create_trade_version(uuid, text, text, text, numeric, numeric, text, timestamptz, bigint);
drop function if exists public.edit_trade_version(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, bigint);
drop function if exists public.create_cash_dividend_version(uuid, text, text, numeric, text, timestamptz, bigint);
drop function if exists public.edit_cash_dividend_version(uuid, uuid, text, text, numeric, text, timestamptz, bigint);
drop function if exists public.void_cash_dividend_version(uuid, uuid, bigint);
drop function if exists public.restore_cash_dividend_version(uuid, uuid, bigint);
drop function if exists public.create_corporate_event_version(uuid, text, text, text, numeric, numeric, text, timestamptz, bigint);
drop function if exists public.edit_corporate_event_version(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, bigint);
drop function if exists public.void_corporate_event_version(uuid, uuid, bigint);
drop function if exists public.restore_corporate_event_version(uuid, uuid, bigint);

create or replace function public.set_portfolio_baseline(
  p_portfolio_id uuid,
  p_initial_state jsonb,
  p_initial_date date,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  next_state jsonb;
  next_initial_version bigint;
  next_ledger_version bigint;
  event_name text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;
  if p_initial_date is null then
    raise exception '缺少起算日期';
  end if;
  if p_initial_date > (now() at time zone 'Asia/Taipei')::date then
    raise exception '起算日期不能晚於今天';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Portfolio not found';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  perform private.validate_portfolio_state(p_initial_state);
  next_state := private.rebuild_portfolio_state(p_portfolio_id, p_initial_state, p_initial_date);
  next_initial_version := case
    when current_portfolio.initial_state is null then 1
    else greatest(current_portfolio.initial_version + 1, 1)
  end;
  next_ledger_version := current_portfolio.ledger_version + 1;
  event_name := case
    when current_portfolio.initial_state is null then 'baseline_set'
    else 'baseline_corrected'
  end;

  update public.portfolios
  set initial_state = p_initial_state,
      initial_date = p_initial_date,
      initial_version = next_initial_version,
      state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_baseline_versions (portfolio_id, user_id, version, state, initial_date)
  values (p_portfolio_id, (select auth.uid()), next_initial_version, p_initial_state, p_initial_date);

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    next_initial_version,
    event_name,
    next_state
  );

  return jsonb_build_object(
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', next_initial_version
  );
end;
$$;

create or replace function public.create_trade_version(
  p_portfolio_id uuid,
  p_side text,
  p_market text,
  p_symbol text,
  p_quantity numeric,
  p_price numeric,
  p_fee numeric,
  p_tax numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_trade public.trades;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if coalesce(p_occurred_at, now()) > now() then
    raise exception '交易日期不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (coalesce(p_occurred_at, now()) at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '交易日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  insert into public.trades (
    portfolio_id, user_id, side, market, symbol, quantity, price, fee, tax, currency, occurred_at
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_side,
    p_market,
    upper(trim(p_symbol)),
    p_quantity,
    p_price,
    p_fee,
    p_tax,
    p_currency,
    coalesce(p_occurred_at, now())
  )
  returning * into saved_trade;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, trade_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'trade_created',
    saved_trade.id,
    next_state
  );

  return jsonb_build_object(
    'trade', to_jsonb(saved_trade),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.edit_trade_version(
  p_portfolio_id uuid,
  p_trade_id uuid,
  p_side text,
  p_market text,
  p_symbol text,
  p_quantity numeric,
  p_price numeric,
  p_fee numeric,
  p_tax numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_trade public.trades;
  saved_trade public.trades;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if coalesce(p_occurred_at, now()) > now() then
    raise exception '交易日期不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (coalesce(p_occurred_at, now()) at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '交易日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  select * into previous_trade
  from public.trades
  where id = p_trade_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Trade not found';
  end if;
  if previous_trade.status <> 'active' then
    raise exception '只有有效交易可以編輯';
  end if;

  update public.trades
  set status = 'superseded'
  where id = previous_trade.id;

  insert into public.trades (
    portfolio_id, user_id, side, market, symbol, quantity, price, fee, tax, currency,
    occurred_at, transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_side,
    p_market,
    upper(trim(p_symbol)),
    p_quantity,
    p_price,
    p_fee,
    p_tax,
    p_currency,
    coalesce(p_occurred_at, now()),
    previous_trade.transaction_group_id,
    previous_trade.version + 1,
    'active',
    previous_trade.id
  )
  returning * into saved_trade;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, trade_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'trade_edited',
    saved_trade.id,
    next_state
  );

  return jsonb_build_object(
    'trade', to_jsonb(saved_trade),
    'previous_trade_id', previous_trade.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.void_trade_version(
  p_portfolio_id uuid,
  p_trade_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_trade public.trades;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  update public.trades
  set status = 'voided',
      voided_at = now()
  where id = p_trade_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
    and status = 'active'
  returning * into saved_trade;

  if not found then
    raise exception '找不到有效交易';
  end if;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, trade_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'trade_voided',
    saved_trade.id,
    next_state
  );

  return jsonb_build_object(
    'trade', to_jsonb(saved_trade),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.restore_trade_version(
  p_portfolio_id uuid,
  p_trade_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_trade public.trades;
  saved_trade public.trades;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  select * into previous_trade
  from public.trades
  where id = p_trade_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or previous_trade.status <> 'voided' then
    raise exception '只有已作廢交易可以恢復';
  end if;
  if current_portfolio.initial_date is not null
    and (previous_trade.occurred_at at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '交易日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  update public.trades
  set status = 'superseded'
  where id = previous_trade.id;

  insert into public.trades (
    portfolio_id, user_id, side, market, symbol, quantity, price, fee, tax, currency,
    occurred_at, transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    previous_trade.side,
    previous_trade.market,
    previous_trade.symbol,
    previous_trade.quantity,
    previous_trade.price,
    previous_trade.fee,
    previous_trade.tax,
    previous_trade.currency,
    previous_trade.occurred_at,
    previous_trade.transaction_group_id,
    previous_trade.version + 1,
    'active',
    previous_trade.id
  )
  returning * into saved_trade;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, trade_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'trade_restored',
    saved_trade.id,
    next_state
  );

  return jsonb_build_object(
    'trade', to_jsonb(saved_trade),
    'previous_trade_id', previous_trade.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.create_cash_dividend_version(
  p_portfolio_id uuid,
  p_market text,
  p_symbol text,
  p_amount numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_dividend public.cash_dividends;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if coalesce(p_market, '') not in ('TW', 'US') then
    raise exception '市場無效';
  end if;
  if coalesce(p_currency, '') not in ('TWD', 'USD')
    or (p_market = 'TW' and p_currency <> 'TWD')
    or (p_market = 'US' and p_currency <> 'USD') then
    raise exception '市場與股利幣別不一致';
  end if;
  if coalesce(char_length(trim(p_symbol)), 0) = 0
    or p_amount is null or p_amount <= 0 or p_amount = 'NaN'::numeric then
    raise exception '現金股利資料無效';
  end if;
  if coalesce(p_occurred_at, now()) > now() then
    raise exception '股利入帳日期不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (coalesce(p_occurred_at, now()) at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '股利入帳日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  insert into public.cash_dividends (
    portfolio_id, user_id, market, symbol, amount, currency, occurred_at
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_market,
    upper(trim(p_symbol)),
    p_amount,
    p_currency,
    coalesce(p_occurred_at, now())
  )
  returning * into saved_dividend;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, cash_dividend_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'cash_dividend_created',
    saved_dividend.id,
    next_state
  );

  return jsonb_build_object(
    'cash_dividend', to_jsonb(saved_dividend),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.edit_cash_dividend_version(
  p_portfolio_id uuid,
  p_cash_dividend_id uuid,
  p_market text,
  p_symbol text,
  p_amount numeric,
  p_currency text,
  p_occurred_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_dividend public.cash_dividends;
  saved_dividend public.cash_dividends;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if coalesce(p_market, '') not in ('TW', 'US') then
    raise exception '市場無效';
  end if;
  if coalesce(p_currency, '') not in ('TWD', 'USD')
    or (p_market = 'TW' and p_currency <> 'TWD')
    or (p_market = 'US' and p_currency <> 'USD') then
    raise exception '市場與股利幣別不一致';
  end if;
  if coalesce(char_length(trim(p_symbol)), 0) = 0
    or p_amount is null or p_amount <= 0 or p_amount = 'NaN'::numeric then
    raise exception '現金股利資料無效';
  end if;
  if coalesce(p_occurred_at, now()) > now() then
    raise exception '股利入帳日期不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (coalesce(p_occurred_at, now()) at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '股利入帳日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  select * into previous_dividend
  from public.cash_dividends
  where id = p_cash_dividend_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Cash dividend not found';
  end if;
  if previous_dividend.status <> 'active' then
    raise exception '只有有效的現金股利可以編輯';
  end if;

  update public.cash_dividends
  set status = 'superseded'
  where id = previous_dividend.id;

  insert into public.cash_dividends (
    portfolio_id, user_id, market, symbol, amount, currency, occurred_at,
    transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_market,
    upper(trim(p_symbol)),
    p_amount,
    p_currency,
    coalesce(p_occurred_at, now()),
    previous_dividend.transaction_group_id,
    previous_dividend.version + 1,
    'active',
    previous_dividend.id
  )
  returning * into saved_dividend;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, cash_dividend_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'cash_dividend_edited',
    saved_dividend.id,
    next_state
  );

  return jsonb_build_object(
    'cash_dividend', to_jsonb(saved_dividend),
    'previous_cash_dividend_id', previous_dividend.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.void_cash_dividend_version(
  p_portfolio_id uuid,
  p_cash_dividend_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_dividend public.cash_dividends;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  update public.cash_dividends
  set status = 'voided',
      voided_at = now()
  where id = p_cash_dividend_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
    and status = 'active'
  returning * into saved_dividend;

  if not found then
    raise exception '找不到有效現金股利';
  end if;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, cash_dividend_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'cash_dividend_voided',
    saved_dividend.id,
    next_state
  );

  return jsonb_build_object(
    'cash_dividend', to_jsonb(saved_dividend),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.restore_cash_dividend_version(
  p_portfolio_id uuid,
  p_cash_dividend_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_dividend public.cash_dividends;
  saved_dividend public.cash_dividends;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  select * into previous_dividend
  from public.cash_dividends
  where id = p_cash_dividend_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or previous_dividend.status <> 'voided' then
    raise exception '只有已作廢現金股利可以恢復';
  end if;
  if current_portfolio.initial_date is not null
    and (previous_dividend.occurred_at at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '股利入帳日期早於投資組合起算時間，請改用觀察筆記。';
  end if;

  update public.cash_dividends
  set status = 'superseded'
  where id = previous_dividend.id;

  insert into public.cash_dividends (
    portfolio_id, user_id, market, symbol, amount, currency, occurred_at,
    transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    previous_dividend.market,
    previous_dividend.symbol,
    previous_dividend.amount,
    previous_dividend.currency,
    previous_dividend.occurred_at,
    previous_dividend.transaction_group_id,
    previous_dividend.version + 1,
    'active',
    previous_dividend.id
  )
  returning * into saved_dividend;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, cash_dividend_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'cash_dividend_restored',
    saved_dividend.id,
    next_state
  );

  return jsonb_build_object(
    'cash_dividend', to_jsonb(saved_dividend),
    'previous_cash_dividend_id', previous_dividend.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.create_corporate_event_version(
  p_portfolio_id uuid,
  p_event_type text,
  p_market text,
  p_symbol text,
  p_share_ratio numeric,
  p_cash_amount numeric,
  p_currency text,
  p_effective_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_event public.corporate_events;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if p_effective_at is null or p_effective_at > now() then
    raise exception '企業事件生效日不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (p_effective_at at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '企業事件生效日早於投資組合起算時間，請改用觀察筆記。';
  end if;

  perform private.apply_corporate_event_to_state(
    current_portfolio.initial_state,
    p_event_type,
    p_market,
    p_symbol,
    p_share_ratio,
    p_cash_amount,
    p_currency
  );

  insert into public.corporate_events (
    portfolio_id, user_id, event_type, market, symbol, share_ratio, cash_amount,
    currency, effective_at
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_event_type,
    p_market,
    upper(trim(p_symbol)),
    p_share_ratio,
    p_cash_amount,
    p_currency,
    p_effective_at
  )
  returning * into saved_event;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, corporate_event_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'corporate_event_created',
    saved_event.id,
    next_state
  );

  return jsonb_build_object(
    'corporate_event', to_jsonb(saved_event),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.edit_corporate_event_version(
  p_portfolio_id uuid,
  p_corporate_event_id uuid,
  p_event_type text,
  p_market text,
  p_symbol text,
  p_share_ratio numeric,
  p_cash_amount numeric,
  p_currency text,
  p_effective_at timestamptz,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_event public.corporate_events;
  saved_event public.corporate_events;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;
  if p_effective_at is null or p_effective_at > now() then
    raise exception '企業事件生效日不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (p_effective_at at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '企業事件生效日早於投資組合起算時間，請改用觀察筆記。';
  end if;

  select * into previous_event
  from public.corporate_events
  where id = p_corporate_event_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Corporate event not found';
  end if;
  if previous_event.status <> 'active' then
    raise exception '只有有效的企業事件可以編輯';
  end if;

  perform private.apply_corporate_event_to_state(
    current_portfolio.initial_state,
    p_event_type,
    p_market,
    p_symbol,
    p_share_ratio,
    p_cash_amount,
    p_currency
  );

  update public.corporate_events
  set status = 'superseded'
  where id = previous_event.id;

  insert into public.corporate_events (
    portfolio_id, user_id, event_type, market, symbol, share_ratio, cash_amount,
    currency, effective_at, transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    p_event_type,
    p_market,
    upper(trim(p_symbol)),
    p_share_ratio,
    p_cash_amount,
    p_currency,
    p_effective_at,
    previous_event.transaction_group_id,
    previous_event.version + 1,
    'active',
    previous_event.id
  )
  returning * into saved_event;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, corporate_event_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'corporate_event_edited',
    saved_event.id,
    next_state
  );

  return jsonb_build_object(
    'corporate_event', to_jsonb(saved_event),
    'previous_corporate_event_id', previous_event.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.void_corporate_event_version(
  p_portfolio_id uuid,
  p_corporate_event_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  saved_event public.corporate_events;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  update public.corporate_events
  set status = 'voided',
      voided_at = now()
  where id = p_corporate_event_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
    and status = 'active'
  returning * into saved_event;

  if not found then
    raise exception '找不到有效企業事件';
  end if;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, corporate_event_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'corporate_event_voided',
    saved_event.id,
    next_state
  );

  return jsonb_build_object(
    'corporate_event', to_jsonb(saved_event),
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

create or replace function public.restore_corporate_event_version(
  p_portfolio_id uuid,
  p_corporate_event_id uuid,
  p_expected_ledger_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_portfolio public.portfolios;
  previous_event public.corporate_events;
  saved_event public.corporate_events;
  next_state jsonb;
  next_ledger_version bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_expected_ledger_version is null then
    raise exception '缺少資料版本';
  end if;

  select * into current_portfolio
  from public.portfolios
  where id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or current_portfolio.initial_state is null then
    raise exception 'Portfolio not found or starting assets are not set';
  end if;
  if current_portfolio.ledger_version <> p_expected_ledger_version then
    raise exception '資料已在其他裝置更新，請重新載入後再試' using errcode = '40001';
  end if;

  select * into previous_event
  from public.corporate_events
  where id = p_corporate_event_id
    and portfolio_id = p_portfolio_id
    and user_id = (select auth.uid())
  for update;

  if not found or previous_event.status <> 'voided' then
    raise exception '只有已作廢企業事件可以恢復';
  end if;
  if previous_event.effective_at > now() then
    raise exception '企業事件生效日不能晚於現在';
  end if;
  if current_portfolio.initial_date is not null
    and (previous_event.effective_at at time zone 'Asia/Taipei')::date < current_portfolio.initial_date then
    raise exception '企業事件生效日早於投資組合起算時間，請改用觀察筆記。';
  end if;

  update public.corporate_events
  set status = 'superseded'
  where id = previous_event.id;

  insert into public.corporate_events (
    portfolio_id, user_id, event_type, market, symbol, share_ratio, cash_amount,
    currency, effective_at, transaction_group_id, version, status, previous_version_id
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    previous_event.event_type,
    previous_event.market,
    previous_event.symbol,
    previous_event.share_ratio,
    previous_event.cash_amount,
    previous_event.currency,
    previous_event.effective_at,
    previous_event.transaction_group_id,
    previous_event.version + 1,
    'active',
    previous_event.id
  )
  returning * into saved_event;

  next_state := private.rebuild_portfolio_state(p_portfolio_id, current_portfolio.initial_state, current_portfolio.initial_date);
  next_ledger_version := current_portfolio.ledger_version + 1;

  update public.portfolios
  set state = next_state,
      ledger_version = next_ledger_version,
      updated_at = now()
  where id = p_portfolio_id;

  insert into public.portfolio_ledger_snapshots (
    portfolio_id, user_id, ledger_version, baseline_version, event_type, corporate_event_id, state
  )
  values (
    p_portfolio_id,
    (select auth.uid()),
    next_ledger_version,
    current_portfolio.initial_version,
    'corporate_event_restored',
    saved_event.id,
    next_state
  );

  return jsonb_build_object(
    'corporate_event', to_jsonb(saved_event),
    'previous_corporate_event_id', previous_event.id,
    'state', next_state,
    'ledger_version', next_ledger_version,
    'initial_version', current_portfolio.initial_version
  );
end;
$$;

revoke all on function public.set_portfolio_baseline(uuid, jsonb, date, bigint) from public, anon, authenticated;
revoke all on function public.create_trade_version(uuid, text, text, text, numeric, numeric, numeric, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.edit_trade_version(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.void_trade_version(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.restore_trade_version(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.create_cash_dividend_version(uuid, text, text, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.edit_cash_dividend_version(uuid, uuid, text, text, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.void_cash_dividend_version(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.restore_cash_dividend_version(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.create_corporate_event_version(uuid, text, text, text, numeric, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.edit_corporate_event_version(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.void_corporate_event_version(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.restore_corporate_event_version(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.set_portfolio_baseline(uuid, jsonb, date, bigint) to authenticated;
grant execute on function public.create_trade_version(uuid, text, text, text, numeric, numeric, numeric, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.edit_trade_version(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.void_trade_version(uuid, uuid, bigint) to authenticated;
grant execute on function public.restore_trade_version(uuid, uuid, bigint) to authenticated;
grant execute on function public.create_cash_dividend_version(uuid, text, text, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.edit_cash_dividend_version(uuid, uuid, text, text, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.void_cash_dividend_version(uuid, uuid, bigint) to authenticated;
grant execute on function public.restore_cash_dividend_version(uuid, uuid, bigint) to authenticated;
grant execute on function public.create_corporate_event_version(uuid, text, text, text, numeric, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.edit_corporate_event_version(uuid, uuid, text, text, text, numeric, numeric, text, timestamptz, bigint) to authenticated;
grant execute on function public.void_corporate_event_version(uuid, uuid, bigint) to authenticated;
grant execute on function public.restore_corporate_event_version(uuid, uuid, bigint) to authenticated;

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
  condition_type text not null check (condition_type in ('price_above', 'price_below', 'compound')),
  threshold numeric(20, 4) not null,
  definition jsonb,
  trigger_mode text not null default 'crossing' check (trigger_mode in ('crossing', 'currently_met')),
  frequency text not null default 'periodic' check (frequency in ('once', 'periodic')),
  enabled boolean not null default true,
  evaluation_state text not null default 'normal' check (evaluation_state in ('normal', 'attention', 'undetermined')),
  lifecycle_state text not null default 'active' check (lifecycle_state in ('active', 'ended')),
  last_value numeric(20, 4),
  last_observation jsonb,
  last_data_date date,
  triggered_at timestamptz,
  ended_at timestamptz,
  viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.watch_conditions
  add column if not exists definition jsonb,
  add column if not exists trigger_mode text not null default 'crossing',
  add column if not exists frequency text not null default 'periodic',
  add column if not exists last_observation jsonb;

alter table public.watch_conditions drop constraint if exists watch_conditions_threshold_check;
alter table public.watch_conditions drop constraint if exists watch_conditions_last_value_check;
alter table public.watch_conditions
  add constraint watch_conditions_threshold_check
  check (condition_type = 'compound' or threshold > 0);

alter table public.watch_conditions drop constraint if exists watch_conditions_condition_type_check;
alter table public.watch_conditions
  add constraint watch_conditions_condition_type_check
  check (condition_type in ('price_above', 'price_below', 'compound'));
alter table public.watch_conditions drop constraint if exists watch_conditions_trigger_mode_check;
alter table public.watch_conditions
  add constraint watch_conditions_trigger_mode_check
  check (trigger_mode in ('crossing', 'currently_met'));
alter table public.watch_conditions drop constraint if exists watch_conditions_frequency_check;
alter table public.watch_conditions
  add constraint watch_conditions_frequency_check
  check (frequency in ('once', 'periodic'));
alter table public.watch_conditions drop constraint if exists watch_conditions_evaluation_state_check;
alter table public.watch_conditions
  add constraint watch_conditions_evaluation_state_check
  check (evaluation_state in ('normal', 'attention', 'undetermined'));
alter table public.watch_conditions drop constraint if exists watch_conditions_definition_check;
alter table public.watch_conditions
  add constraint watch_conditions_definition_check
  check (
    definition is null
    or (
      jsonb_typeof(definition) = 'object'
      and (
        definition->'rules' is null
        or (
          jsonb_typeof(definition->'rules') = 'array'
          and jsonb_array_length(definition->'rules') between 1 and 3
        )
      )
    )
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
  base_currency text not null default 'TWD' check (base_currency = 'TWD'),
  usd_to_twd numeric(20, 8) check (usd_to_twd is null or usd_to_twd > 0),
  exchange_rate_date date,
  exchange_rate_source text,
  total_value numeric(20, 2) not null check (total_value >= 0),
  total_unrealized_pnl numeric(20, 2),
  stock_value numeric(20, 2) not null check (stock_value >= 0),
  cash_value numeric(20, 2) not null check (cash_value >= 0),
  change_breakdown jsonb check (change_breakdown is null or jsonb_typeof(change_breakdown) = 'object'),
  source text,
  created_at timestamptz not null default now(),
  unique (user_id, snapshot_date)
);

alter table public.daily_asset_snapshots
  add column if not exists total_unrealized_pnl numeric(20, 2);

alter table public.daily_asset_snapshots
  add column if not exists source text;

alter table public.daily_asset_snapshots
  add column if not exists base_currency text not null default 'TWD' check (base_currency = 'TWD');

alter table public.daily_asset_snapshots
  add column if not exists usd_to_twd numeric(20, 8) check (usd_to_twd is null or usd_to_twd > 0);

alter table public.daily_asset_snapshots
  add column if not exists exchange_rate_date date;

alter table public.daily_asset_snapshots
  add column if not exists exchange_rate_source text;

alter table public.daily_asset_snapshots
  add column if not exists change_breakdown jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'daily_asset_snapshots_change_breakdown_object_check'
      and conrelid = 'public.daily_asset_snapshots'::regclass
  ) then
    alter table public.daily_asset_snapshots
      add constraint daily_asset_snapshots_change_breakdown_object_check
      check (change_breakdown is null or jsonb_typeof(change_breakdown) = 'object');
  end if;
end $$;

alter table public.daily_asset_snapshots enable row level security;

revoke all on table public.daily_asset_snapshots from anon;
grant select, insert on table public.daily_asset_snapshots to authenticated;
grant select, insert, update on table public.daily_asset_snapshots to service_role;

drop policy if exists "Users can read their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can read their own daily asset snapshots"
  on public.daily_asset_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can create their own daily asset snapshots"
  on public.daily_asset_snapshots for insert to authenticated
  with check ((select auth.uid()) = user_id);

create table if not exists public.exchange_rate_daily_snapshots (
  snapshot_date date primary key,
  usd_to_twd numeric(20, 8) not null check (usd_to_twd > 0),
  rate_date date not null,
  source text not null check (char_length(trim(source)) > 0),
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.exchange_rate_daily_snapshots enable row level security;

revoke all on table public.exchange_rate_daily_snapshots from anon, authenticated;
grant select on table public.exchange_rate_daily_snapshots to anon, authenticated;
grant select, insert, update on table public.exchange_rate_daily_snapshots to service_role;

drop policy if exists "Anyone can read shared exchange rate snapshots" on public.exchange_rate_daily_snapshots;
create policy "Anyone can read shared exchange rate snapshots"
  on public.exchange_rate_daily_snapshots for select to anon, authenticated
  using (true);

create table if not exists public.market_daily_snapshots (
  snapshot_date date primary key,
  fetched_at timestamptz,
  taiwan_value numeric(20, 4) check (taiwan_value is null or taiwan_value > 0),
  taiwan_data_date date,
  taiwan_source text,
  taiwan_status text not null default 'unavailable' check (taiwan_status in ('ok', 'unavailable')),
  check (taiwan_status = 'unavailable' or (taiwan_value is not null and taiwan_data_date is not null and taiwan_source is not null)),
  sp500_value numeric(20, 4) check (sp500_value is null or sp500_value > 0),
  sp500_data_date date,
  sp500_source text,
  sp500_status text not null default 'unavailable' check (sp500_status in ('ok', 'unavailable')),
  check (sp500_status = 'unavailable' or (sp500_value is not null and sp500_data_date is not null and sp500_source is not null)),
  nasdaq100_value numeric(20, 4),
  nasdaq100_data_date date,
  nasdaq100_source text,
  nasdaq100_status text not null default 'unavailable',
  vix_value numeric(20, 4) check (vix_value is null or vix_value > 0),
  vix_data_date date,
  vix_source text,
  vix_status text not null default 'unavailable' check (vix_status in ('ok', 'unavailable')),
  check (vix_status = 'unavailable' or (vix_value is not null and vix_data_date is not null and vix_source is not null)),
  breadth_net numeric(20, 4),
  breadth_advancing integer,
  breadth_declining integer,
  breadth_unchanged integer,
  breadth_data_date date,
  breadth_source text,
  breadth_status text not null default 'unavailable',
  sp500_breadth_net numeric(20, 4),
  sp500_breadth_advancing integer,
  sp500_breadth_declining integer,
  sp500_breadth_unchanged integer,
  sp500_breadth_data_date date,
  sp500_breadth_source text,
  sp500_breadth_status text not null default 'unavailable',
  constraint market_daily_snapshots_nasdaq100_value_check
    check (nasdaq100_value is null or nasdaq100_value > 0),
  constraint market_daily_snapshots_nasdaq100_status_check
    check (nasdaq100_status in ('ok', 'unavailable')),
  constraint market_daily_snapshots_nasdaq100_complete_check
    check (nasdaq100_status = 'unavailable' or (nasdaq100_value is not null and nasdaq100_data_date is not null and nasdaq100_source is not null and char_length(trim(nasdaq100_source)) > 0)),
  constraint market_daily_snapshots_breadth_counts_check
    check (
      (breadth_advancing is null or breadth_advancing >= 0)
      and (breadth_declining is null or breadth_declining >= 0)
      and (breadth_unchanged is null or breadth_unchanged >= 0)
    ),
  constraint market_daily_snapshots_breadth_status_check
    check (breadth_status in ('ok', 'unavailable')),
  constraint market_daily_snapshots_breadth_complete_check
    check (
      breadth_status = 'unavailable'
      or (
        breadth_net is not null
        and breadth_advancing is not null
        and breadth_declining is not null
        and breadth_unchanged is not null
        and breadth_net = breadth_advancing - breadth_declining
        and breadth_data_date is not null
        and breadth_source is not null
        and char_length(trim(breadth_source)) > 0
      )
    ),
  constraint market_daily_snapshots_sp500_breadth_counts_check
    check (
      (sp500_breadth_advancing is null or sp500_breadth_advancing >= 0)
      and (sp500_breadth_declining is null or sp500_breadth_declining >= 0)
      and (sp500_breadth_unchanged is null or sp500_breadth_unchanged >= 0)
    ),
  constraint market_daily_snapshots_sp500_breadth_status_check
    check (sp500_breadth_status in ('ok', 'unavailable')),
  constraint market_daily_snapshots_sp500_breadth_complete_check
    check (
      sp500_breadth_status = 'unavailable'
      or (
        sp500_breadth_net is not null
        and sp500_breadth_advancing is not null
        and sp500_breadth_declining is not null
        and sp500_breadth_unchanged is not null
        and sp500_breadth_net = sp500_breadth_advancing - sp500_breadth_declining
        and sp500_breadth_data_date is not null
        and sp500_breadth_source is not null
        and char_length(trim(sp500_breadth_source)) > 0
      )
    )
);

alter table public.market_daily_snapshots
  add column if not exists nasdaq100_value numeric(20, 4);

alter table public.market_daily_snapshots
  add column if not exists nasdaq100_data_date date;

alter table public.market_daily_snapshots
  add column if not exists nasdaq100_source text;

alter table public.market_daily_snapshots
  add column if not exists nasdaq100_status text not null default 'unavailable';

alter table public.market_daily_snapshots
  add column if not exists breadth_net numeric(20, 4);

alter table public.market_daily_snapshots
  add column if not exists breadth_advancing integer;

alter table public.market_daily_snapshots
  add column if not exists breadth_declining integer;

alter table public.market_daily_snapshots
  add column if not exists breadth_unchanged integer;

alter table public.market_daily_snapshots
  add column if not exists breadth_data_date date;

alter table public.market_daily_snapshots
  add column if not exists breadth_source text;

alter table public.market_daily_snapshots
  add column if not exists breadth_status text not null default 'unavailable';

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_net numeric(20, 4);

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_advancing integer;

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_declining integer;

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_unchanged integer;

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_data_date date;

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_source text;

alter table public.market_daily_snapshots
  add column if not exists sp500_breadth_status text not null default 'unavailable';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_nasdaq100_value_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_nasdaq100_value_check
      check (nasdaq100_value is null or nasdaq100_value > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_nasdaq100_status_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_nasdaq100_status_check
      check (nasdaq100_status in ('ok', 'unavailable'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_nasdaq100_complete_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_nasdaq100_complete_check
      check (nasdaq100_status = 'unavailable' or (nasdaq100_value is not null and nasdaq100_data_date is not null and nasdaq100_source is not null and char_length(trim(nasdaq100_source)) > 0));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_breadth_counts_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_breadth_counts_check
      check (
        (breadth_advancing is null or breadth_advancing >= 0)
        and (breadth_declining is null or breadth_declining >= 0)
        and (breadth_unchanged is null or breadth_unchanged >= 0)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_breadth_status_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_breadth_status_check
      check (breadth_status in ('ok', 'unavailable'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_breadth_complete_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_breadth_complete_check
      check (
        breadth_status = 'unavailable'
        or (
          breadth_net is not null
          and breadth_advancing is not null
          and breadth_declining is not null
          and breadth_unchanged is not null
          and breadth_net = breadth_advancing - breadth_declining
          and breadth_data_date is not null
          and breadth_source is not null
          and char_length(trim(breadth_source)) > 0
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_sp500_breadth_counts_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_sp500_breadth_counts_check
      check (
        (sp500_breadth_advancing is null or sp500_breadth_advancing >= 0)
        and (sp500_breadth_declining is null or sp500_breadth_declining >= 0)
        and (sp500_breadth_unchanged is null or sp500_breadth_unchanged >= 0)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_sp500_breadth_status_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_sp500_breadth_status_check
      check (sp500_breadth_status in ('ok', 'unavailable'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_daily_snapshots_sp500_breadth_complete_check'
      and conrelid = 'public.market_daily_snapshots'::regclass
  ) then
    alter table public.market_daily_snapshots
      add constraint market_daily_snapshots_sp500_breadth_complete_check
      check (
        sp500_breadth_status = 'unavailable'
        or (
          sp500_breadth_net is not null
          and sp500_breadth_advancing is not null
          and sp500_breadth_declining is not null
          and sp500_breadth_unchanged is not null
          and sp500_breadth_net = sp500_breadth_advancing - sp500_breadth_declining
          and sp500_breadth_data_date is not null
          and sp500_breadth_source is not null
          and char_length(trim(sp500_breadth_source)) > 0
        )
      );
  end if;
end $$;

alter table public.market_daily_snapshots enable row level security;

revoke all on table public.market_daily_snapshots from anon, authenticated;
grant select on table public.market_daily_snapshots to anon, authenticated;
grant select, insert, update on table public.market_daily_snapshots to service_role;

drop policy if exists "Anyone can read shared market snapshots" on public.market_daily_snapshots;
create policy "Anyone can read shared market snapshots"
  on public.market_daily_snapshots for select to anon, authenticated
  using (true);

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null check (char_length(trim(job_name)) between 1 and 80),
  run_date date not null,
  status text not null check (status in ('running', 'success', 'partial', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  processed_count integer not null default 0 check (processed_count >= 0),
  success_count integer not null default 0 check (success_count >= 0),
  partial_count integer not null default 0 check (partial_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  error_message text,
  created_at timestamptz not null default now(),
  unique (job_name, run_date)
);

create index if not exists job_runs_name_started_at_idx
  on public.job_runs (job_name, started_at desc);

alter table public.job_runs enable row level security;

revoke all on table public.job_runs from anon, authenticated;
grant select, insert, update on table public.job_runs to service_role;

create or replace function public.claim_daily_job_run(
  p_job_name text,
  p_run_date date
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  current_job public.job_runs;
begin
  insert into public.job_runs (job_name, run_date, status)
  values (p_job_name, p_run_date, 'running')
  on conflict (job_name, run_date) do nothing
  returning * into current_job;

  if found then
    return jsonb_build_object('state', 'started', 'job_run', to_jsonb(current_job));
  end if;

  select * into current_job
  from public.job_runs
  where job_name = p_job_name and run_date = p_run_date
  for update;

  if current_job.status = 'success' then
    return jsonb_build_object('state', 'success', 'job_run', to_jsonb(current_job));
  end if;

  -- ponytail: 30-minute lease recovers crashed MVP runs; add a worker heartbeat before allowing longer jobs.
  if current_job.status = 'running'
    and current_job.started_at > now() - interval '30 minutes' then
    return jsonb_build_object('state', 'running', 'job_run', to_jsonb(current_job));
  end if;

  update public.job_runs
  set status = 'running',
      started_at = now(),
      finished_at = null,
      processed_count = 0,
      success_count = 0,
      partial_count = 0,
      failed_count = 0,
      error_message = null
  where id = current_job.id
  returning * into current_job;

  return jsonb_build_object('state', 'started', 'job_run', to_jsonb(current_job));
end;
$$;

revoke all on function public.claim_daily_job_run(text, date) from public;
grant execute on function public.claim_daily_job_run(text, date) to service_role;

create table if not exists public.daily_data_status (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status_date date not null,
  job_run_id uuid references public.job_runs(id) on delete set null,
  overall_status text not null check (overall_status in ('pending', 'success', 'partial', 'failed')),
  quote_status text not null check (quote_status in ('pending', 'success', 'partial', 'failed', 'skipped')),
  snapshot_status text not null check (snapshot_status in ('pending', 'success', 'partial', 'failed', 'skipped')),
  conclusion_status text not null check (conclusion_status in ('pending', 'success', 'partial', 'failed', 'skipped')),
  missing_symbols jsonb not null default '[]'::jsonb check (jsonb_typeof(missing_symbols) = 'array'),
  quote_data_dates jsonb not null default '{}'::jsonb check (jsonb_typeof(quote_data_dates) = 'object'),
  quote_sources jsonb not null default '{}'::jsonb check (jsonb_typeof(quote_sources) = 'object'),
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, status_date)
);

create index if not exists daily_data_status_job_run_idx
  on public.daily_data_status (job_run_id);

create index if not exists daily_data_status_user_date_idx
  on public.daily_data_status (user_id, status_date desc);

alter table public.daily_data_status enable row level security;

revoke all on table public.daily_data_status from anon, authenticated;
grant select on table public.daily_data_status to authenticated;
grant select, insert, update on table public.daily_data_status to service_role;

drop policy if exists "Users can read their own daily data status" on public.daily_data_status;
create policy "Users can read their own daily data status"
  on public.daily_data_status for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.daily_ai_conclusions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conclusion_date date not null,
  job_run_id uuid references public.job_runs(id) on delete set null,
  conclusion text not null check (char_length(trim(conclusion)) between 1 and 2_000),
  details jsonb not null default '[]'::jsonb check (jsonb_typeof(details) = 'array'),
  summary_format text not null default 'paragraph' check (summary_format in ('paragraph', 'bullets')),
  journal_entry_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(journal_entry_ids) = 'array'),
  source text not null default 'daily_batch' check (source in ('daily_batch', 'manual')),
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, conclusion_date)
);

alter table public.daily_ai_conclusions
  add column if not exists summary_format text not null default 'paragraph';

alter table public.daily_ai_conclusions
  add column if not exists journal_entry_ids jsonb not null default '[]'::jsonb;

alter table public.daily_ai_conclusions
  drop constraint if exists daily_ai_conclusions_summary_format_check;

alter table public.daily_ai_conclusions
  add constraint daily_ai_conclusions_summary_format_check
  check (summary_format in ('paragraph', 'bullets'));

alter table public.daily_ai_conclusions
  drop constraint if exists daily_ai_conclusions_journal_entry_ids_check;

alter table public.daily_ai_conclusions
  add constraint daily_ai_conclusions_journal_entry_ids_check
  check (jsonb_typeof(journal_entry_ids) = 'array');

create index if not exists daily_ai_conclusions_user_date_idx
  on public.daily_ai_conclusions (user_id, conclusion_date desc);

create index if not exists daily_ai_conclusions_job_run_idx
  on public.daily_ai_conclusions (job_run_id);

alter table public.daily_ai_conclusions enable row level security;

revoke all on table public.daily_ai_conclusions from anon, authenticated;
grant select on table public.daily_ai_conclusions to authenticated;
grant select, insert, update on table public.daily_ai_conclusions to service_role;

drop policy if exists "Users can read their own daily AI conclusions" on public.daily_ai_conclusions;
create policy "Users can read their own daily AI conclusions"
  on public.daily_ai_conclusions for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null default current_date,
  content text not null check (char_length(trim(content)) > 0),
  ai_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.journal_entries
  add column if not exists updated_at timestamptz not null default now();

alter table public.journal_entries
  add column if not exists ai_summary text;

alter table public.journal_entries
  add column if not exists market text;

alter table public.journal_entries
  add column if not exists symbol text;

alter table public.journal_entries
  drop constraint if exists journal_entries_ai_summary_check;

alter table public.journal_entries
  add constraint journal_entries_ai_summary_check
  check (ai_summary is null or char_length(trim(ai_summary)) between 1 and 240);

alter table public.journal_entries
  drop constraint if exists journal_entries_target_check;

alter table public.journal_entries
  add constraint journal_entries_target_check
  check (
    (market is null and symbol is null)
    or (
      market in ('TW', 'US')
      and symbol is not null
      and char_length(trim(symbol)) between 1 and 20
      and trim(symbol) ~ '^[A-Za-z0-9.-]+$'
    )
  );

create index if not exists journal_entries_user_date_idx
  on public.journal_entries (user_id, entry_date desc, created_at desc);

create index if not exists journal_entries_user_target_date_idx
  on public.journal_entries (user_id, market, symbol, entry_date desc, created_at desc);

alter table public.journal_entries enable row level security;

revoke all on table public.journal_entries from anon;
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

-- Account status is part of every personal-data policy. This also blocks an
-- already-issued JWT from using the Data API after an account is disabled.
drop policy if exists "Users can read their own portfolio" on public.portfolios;
create policy "Users can read their own portfolio"
  on public.portfolios for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own portfolio" on public.portfolios;
create policy "Users can create their own portfolio"
  on public.portfolios for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own baseline versions" on public.portfolio_baseline_versions;
create policy "Users can read their own baseline versions"
  on public.portfolio_baseline_versions for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own ledger snapshots" on public.portfolio_ledger_snapshots;
create policy "Users can read their own ledger snapshots"
  on public.portfolio_ledger_snapshots for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own portfolio" on public.portfolios;
create policy "Users can update their own portfolio"
  on public.portfolios for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own trades" on public.trades;
create policy "Users can read their own trades"
  on public.trades for select to authenticated
  using (
    (select auth.uid()) = user_id
    and public.is_active_account()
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
    and public.is_active_account()
    and exists (
      select 1 from public.portfolios
      where portfolios.id = trades.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own cash dividends" on public.cash_dividends;
create policy "Users can read their own cash dividends"
  on public.cash_dividends for select to authenticated
  using (
    (select auth.uid()) = user_id
    and public.is_active_account()
    and exists (
      select 1 from public.portfolios
      where portfolios.id = cash_dividends.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own corporate events" on public.corporate_events;
create policy "Users can read their own corporate events"
  on public.corporate_events for select to authenticated
  using (
    (select auth.uid()) = user_id
    and public.is_active_account()
    and exists (
      select 1 from public.portfolios
      where portfolios.id = corporate_events.portfolio_id
        and portfolios.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can read their own goals" on public.goals;
create policy "Users can read their own goals"
  on public.goals for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own goals" on public.goals;
create policy "Users can create their own goals"
  on public.goals for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own goals" on public.goals;
create policy "Users can update their own goals"
  on public.goals for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can delete their own goals" on public.goals;
create policy "Users can delete their own goals"
  on public.goals for delete to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own watch conditions" on public.watch_conditions;
create policy "Users can read their own watch conditions"
  on public.watch_conditions for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own watch conditions" on public.watch_conditions;
create policy "Users can create their own watch conditions"
  on public.watch_conditions for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own watch conditions" on public.watch_conditions;
create policy "Users can update their own watch conditions"
  on public.watch_conditions for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can delete ended watch conditions" on public.watch_conditions;
create policy "Users can delete ended watch conditions"
  on public.watch_conditions for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and public.is_active_account()
    and lifecycle_state = 'ended'
  );

drop policy if exists "Users can read their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can read their own daily asset snapshots"
  on public.daily_asset_snapshots for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own daily asset snapshots" on public.daily_asset_snapshots;
create policy "Users can create their own daily asset snapshots"
  on public.daily_asset_snapshots for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own daily data status" on public.daily_data_status;
create policy "Users can read their own daily data status"
  on public.daily_data_status for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own daily AI conclusions" on public.daily_ai_conclusions;
create policy "Users can read their own daily AI conclusions"
  on public.daily_ai_conclusions for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can read their own journal entries" on public.journal_entries;
create policy "Users can read their own journal entries"
  on public.journal_entries for select to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can create their own journal entries" on public.journal_entries;
create policy "Users can create their own journal entries"
  on public.journal_entries for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can update their own journal entries" on public.journal_entries;
create policy "Users can update their own journal entries"
  on public.journal_entries for update to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account())
  with check ((select auth.uid()) = user_id and public.is_active_account());

drop policy if exists "Users can delete their own journal entries" on public.journal_entries;
create policy "Users can delete their own journal entries"
  on public.journal_entries for delete to authenticated
  using ((select auth.uid()) = user_id and public.is_active_account());

-- Import is intentionally one atomic operation. The client validates the file
-- for a useful preview; this function repeats the ownership and empty-account
-- checks at the database boundary and rolls back everything on any error.
drop function if exists public.import_portfolio_backup(jsonb);

create or replace function public.import_portfolio_backup(p_backup jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_portfolio public.portfolios;
  imported_portfolio_id uuid;
  backup_portfolio jsonb;
  imported_initial_state jsonb;
  imported_initial_date date;
  imported_state jsonb;
  imported_display_currency text := 'TWD';
  imported_initial_version bigint := 0;
  imported_ledger_version bigint := 0;
  max_baseline_version bigint := 0;
  max_ledger_version bigint := 0;
  cash_dividend_rows jsonb := coalesce(p_backup->'data'->'cashDividends', '[]'::jsonb);
  corporate_event_rows jsonb := coalesce(p_backup->'data'->'corporateEvents', '[]'::jsonb);
  row_data record;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_active_account() then
    raise exception 'Account is disabled';
  end if;
  if p_backup is null or jsonb_typeof(p_backup) <> 'object' then
    raise exception '備份格式無效';
  end if;
  if p_backup->>'format' <> 'investment-journal-backup'
    or p_backup->>'version' <> '1'
    or p_backup->>'userId' <> current_user_id::text then
    raise exception '備份格式或帳號不符合';
  end if;
  if coalesce(jsonb_typeof(p_backup->'data'), '') <> 'object' then
    raise exception '備份資料格式無效';
  end if;
  if p_backup->'data' ? 'cashDividends'
    and coalesce(jsonb_typeof(p_backup->'data'->'cashDividends'), '') <> 'array' then
    raise exception '現金股利資料清單格式無效';
  end if;
  if p_backup->'data' ? 'corporateEvents'
    and coalesce(jsonb_typeof(p_backup->'data'->'corporateEvents'), '') <> 'array' then
    raise exception '企業事件資料清單格式無效';
  end if;
  if coalesce(jsonb_typeof(p_backup->'data'->'trades'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'portfolioBaselineVersions'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'portfolioLedgerSnapshots'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'goals'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'watchConditions'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'dailyAssetSnapshots'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'dailyDataStatus'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'dailyAiConclusions'), '') <> 'array'
    or coalesce(jsonb_typeof(p_backup->'data'->'journalEntries'), '') <> 'array' then
    raise exception '備份資料清單格式無效';
  end if;

  backup_portfolio := p_backup->'data'->'portfolio';
  if backup_portfolio is not null and jsonb_typeof(backup_portfolio) = 'null' then
    backup_portfolio := null;
  end if;
  if backup_portfolio is not null and jsonb_typeof(backup_portfolio) <> 'object' then
    raise exception '投資組合資料格式無效';
  end if;

  -- Serialize imports for this account and lock the optional blank portfolio.
  perform 1
  from public.account_profiles
  where user_id = current_user_id
  for update;

  select * into current_portfolio
  from public.portfolios
  where user_id = current_user_id
  for update;

  if found then
    if current_portfolio.initial_state is not null
      or current_portfolio.initial_version <> 0
      or current_portfolio.ledger_version <> 0
      or exists (select 1 from public.trades where portfolio_id = current_portfolio.id)
      or exists (select 1 from public.cash_dividends where portfolio_id = current_portfolio.id)
      or exists (select 1 from public.corporate_events where portfolio_id = current_portfolio.id)
      or exists (select 1 from public.portfolio_baseline_versions where portfolio_id = current_portfolio.id)
      or exists (select 1 from public.portfolio_ledger_snapshots where portfolio_id = current_portfolio.id) then
      raise exception '目前投資組合不是空白，匯入不會合併或覆蓋';
    end if;
    imported_portfolio_id := current_portfolio.id;
  end if;

  if exists (select 1 from public.goals where user_id = current_user_id)
    or exists (select 1 from public.watch_conditions where user_id = current_user_id)
    or exists (select 1 from public.daily_asset_snapshots where user_id = current_user_id)
    or exists (select 1 from public.daily_data_status where user_id = current_user_id)
    or exists (select 1 from public.daily_ai_conclusions where user_id = current_user_id)
    or exists (select 1 from public.journal_entries where user_id = current_user_id)
    or exists (select 1 from public.trades where user_id = current_user_id)
    or exists (select 1 from public.cash_dividends where user_id = current_user_id)
    or exists (select 1 from public.corporate_events where user_id = current_user_id)
    or exists (select 1 from public.portfolio_baseline_versions where user_id = current_user_id)
    or exists (select 1 from public.portfolio_ledger_snapshots where user_id = current_user_id) then
    raise exception '帳號已有個人資料，匯入不會合併或覆蓋';
  end if;

  if backup_portfolio is null
    and (jsonb_array_length(p_backup->'data'->'trades') > 0
      or jsonb_array_length(cash_dividend_rows) > 0
      or jsonb_array_length(corporate_event_rows) > 0
      or jsonb_array_length(p_backup->'data'->'portfolioBaselineVersions') > 0
      or jsonb_array_length(p_backup->'data'->'portfolioLedgerSnapshots') > 0) then
    raise exception '沒有投資組合時不能匯入投組資料';
  end if;

  if backup_portfolio is not null then
    imported_display_currency := coalesce(backup_portfolio->>'display_currency', 'TWD');
    if imported_display_currency not in ('TWD', 'USD') then
      raise exception '投資組合顯示幣別無效';
    end if;
    if backup_portfolio ? 'initial_state'
      and jsonb_typeof(backup_portfolio->'initial_state') = 'object' then
      imported_initial_state := backup_portfolio->'initial_state';
      perform private.validate_portfolio_state(imported_initial_state);
    end if;
    if backup_portfolio ? 'state'
      and jsonb_typeof(backup_portfolio->'state') = 'object' then
      imported_state := backup_portfolio->'state';
      perform private.validate_portfolio_state(imported_state);
    else
      imported_state := jsonb_build_object(
        'holdings', '[]'::jsonb,
        'cash', jsonb_build_object('TWD', 0, 'USD', 0)
      );
    end if;
    if imported_initial_state is null
      and (jsonb_array_length(p_backup->'data'->'trades') > 0
        or jsonb_array_length(cash_dividend_rows) > 0
        or jsonb_array_length(corporate_event_rows) > 0
        or jsonb_array_length(p_backup->'data'->'portfolioBaselineVersions') > 0
        or jsonb_array_length(p_backup->'data'->'portfolioLedgerSnapshots') > 0) then
      raise exception '沒有起算資產時不能匯入投組歷史';
    end if;
    if backup_portfolio->>'initial_version' is not null then
      imported_initial_version := (backup_portfolio->>'initial_version')::bigint;
    end if;
    if backup_portfolio->>'ledger_version' is not null then
      imported_ledger_version := (backup_portfolio->>'ledger_version')::bigint;
    end if;
    if backup_portfolio ? 'initial_date' and backup_portfolio->>'initial_date' is not null then
      begin
        imported_initial_date := (backup_portfolio->>'initial_date')::date;
      exception when others then
        raise exception '投資組合起算日期格式無效';
      end;
    end if;
    if imported_initial_version < 0 or imported_ledger_version < 0 then
      raise exception '投組資料版本無效';
    end if;
    if imported_initial_state is not null then
      imported_state := imported_initial_state;
    end if;
    if imported_initial_state is not null and imported_initial_date is null then
      select coalesce(source.initial_date, (coalesce(source.created_at, now()) at time zone 'Asia/Taipei')::date)
      into imported_initial_date
      from jsonb_to_recordset(p_backup->'data'->'portfolioBaselineVersions') as source(
        version bigint, initial_date date, created_at timestamptz
      )
      order by source.version desc
      limit 1;
      imported_initial_date := coalesce(imported_initial_date, (now() at time zone 'Asia/Taipei')::date);
    end if;
    if imported_initial_date is not null
      and imported_initial_date > (now() at time zone 'Asia/Taipei')::date then
      raise exception '起算日期不能晚於今天';
    end if;

    if imported_portfolio_id is null then
      insert into public.portfolios (user_id, display_currency, state, initial_state, initial_date)
      values (current_user_id, imported_display_currency, imported_state, imported_initial_state, imported_initial_date)
      returning id into imported_portfolio_id;
    else
      update public.portfolios
      set display_currency = imported_display_currency,
          state = imported_state,
          initial_state = imported_initial_state,
          initial_date = imported_initial_date,
          initial_version = 0,
          ledger_version = 0,
          updated_at = now()
      where id = imported_portfolio_id;
    end if;
  end if;

  if jsonb_array_length(p_backup->'data'->'portfolioBaselineVersions') > 0 then
    if imported_portfolio_id is null then
      raise exception '缺少投資組合';
    end if;
    for row_data in
      select source.*
      from jsonb_to_recordset(p_backup->'data'->'portfolioBaselineVersions') as source(
        id uuid, version bigint, state jsonb, initial_date date, created_at timestamptz
      )
    loop
      perform private.validate_portfolio_state(row_data.state);
      insert into public.portfolio_baseline_versions (id, portfolio_id, user_id, version, state, initial_date, created_at)
      values (
        row_data.id,
        imported_portfolio_id,
        current_user_id,
        row_data.version,
        row_data.state,
        coalesce(row_data.initial_date, (coalesce(row_data.created_at, now()) at time zone 'Asia/Taipei')::date),
        coalesce(row_data.created_at, now())
      );
    end loop;
  end if;

  if jsonb_array_length(p_backup->'data'->'trades') > 0 then
    if imported_portfolio_id is null or imported_initial_state is null then
      raise exception '交易缺少投資組合起算資產';
    end if;
    if exists (
      select 1
      from jsonb_to_recordset(p_backup->'data'->'trades') as source(
        occurred_at timestamptz
      )
      where source.occurred_at is null or source.occurred_at > now()
    ) then
      raise exception '交易日期不能晚於現在';
    end if;
    insert into public.trades (
      id, portfolio_id, user_id, side, market, symbol, quantity, price, fee, tax, currency,
      occurred_at, created_at, transaction_group_id, version, status, previous_version_id,
      voided_at, void_reason
    )
    select
      source.id,
      imported_portfolio_id,
      current_user_id,
      source.side,
      source.market,
      upper(trim(source.symbol)),
      source.quantity,
      source.price,
      coalesce(source.fee, 0),
      coalesce(source.tax, 0),
      source.currency,
      source.occurred_at,
      coalesce(source.created_at, now()),
      source.transaction_group_id,
      source.version,
      source.status,
      null,
      source.voided_at,
      source.void_reason
    from jsonb_to_recordset(p_backup->'data'->'trades') as source(
      id uuid, side text, market text, symbol text, quantity numeric, price numeric,
      fee numeric, tax numeric, currency text, occurred_at timestamptz, created_at timestamptz,
      transaction_group_id uuid, version integer, status text,
      previous_version_id uuid, voided_at timestamptz, void_reason text
    );

    if exists (
      select 1
      from jsonb_to_recordset(p_backup->'data'->'trades') as source(
        id uuid, transaction_group_id uuid, version integer, previous_version_id uuid
      )
      where source.previous_version_id is not null
        and not exists (
          select 1
          from public.trades as previous_trade
          where previous_trade.id = source.previous_version_id
            and previous_trade.portfolio_id = imported_portfolio_id
            and previous_trade.transaction_group_id = source.transaction_group_id
            and previous_trade.version < source.version
        )
    ) then
      raise exception '交易版本鏈無效';
    end if;
    update public.trades as target_trade
    set previous_version_id = source.previous_version_id
    from jsonb_to_recordset(p_backup->'data'->'trades') as source(
      id uuid, previous_version_id uuid
    )
    where target_trade.id = source.id
      and target_trade.portfolio_id = imported_portfolio_id
      and source.previous_version_id is not null;
  end if;

  if jsonb_array_length(cash_dividend_rows) > 0 then
    if imported_portfolio_id is null or imported_initial_state is null then
      raise exception '現金股利缺少投資組合起算資產';
    end if;
    if exists (
      select 1
      from jsonb_to_recordset(cash_dividend_rows) as source(
        occurred_at timestamptz
      )
      where source.occurred_at is null or source.occurred_at > now()
    ) then
      raise exception '股利入帳日期不能晚於現在';
    end if;
    insert into public.cash_dividends (
      id, portfolio_id, user_id, market, symbol, amount, currency,
      occurred_at, created_at, transaction_group_id, version, status, previous_version_id,
      voided_at, void_reason
    )
    select
      source.id,
      imported_portfolio_id,
      current_user_id,
      source.market,
      upper(trim(source.symbol)),
      source.amount,
      source.currency,
      source.occurred_at,
      coalesce(source.created_at, now()),
      source.transaction_group_id,
      source.version,
      source.status,
      null,
      source.voided_at,
      source.void_reason
    from jsonb_to_recordset(cash_dividend_rows) as source(
      id uuid, market text, symbol text, amount numeric, currency text,
      occurred_at timestamptz, created_at timestamptz, transaction_group_id uuid,
      version integer, status text, previous_version_id uuid, voided_at timestamptz,
      void_reason text
    );

    if exists (
      select 1
      from jsonb_to_recordset(cash_dividend_rows) as source(
        id uuid, transaction_group_id uuid, version integer, previous_version_id uuid
      )
      where source.previous_version_id is not null
        and not exists (
          select 1
          from public.cash_dividends as previous_dividend
          where previous_dividend.id = source.previous_version_id
            and previous_dividend.portfolio_id = imported_portfolio_id
            and previous_dividend.transaction_group_id = source.transaction_group_id
            and previous_dividend.version < source.version
        )
    ) then
      raise exception '現金股利版本鏈無效';
    end if;
    update public.cash_dividends as target_dividend
    set previous_version_id = source.previous_version_id
    from jsonb_to_recordset(cash_dividend_rows) as source(
      id uuid, previous_version_id uuid
    )
    where target_dividend.id = source.id
      and target_dividend.portfolio_id = imported_portfolio_id
      and source.previous_version_id is not null;
  end if;

  if jsonb_array_length(corporate_event_rows) > 0 then
    if imported_portfolio_id is null or imported_initial_state is null then
      raise exception '企業事件缺少投資組合起算資產';
    end if;
    if exists (
      select 1
      from jsonb_to_recordset(corporate_event_rows) as source(
        effective_at timestamptz
      )
      where source.effective_at is null or source.effective_at > now()
    ) then
      raise exception '企業事件生效日不能晚於現在';
    end if;
    insert into public.corporate_events (
      id, portfolio_id, user_id, event_type, market, symbol, share_ratio, cash_amount,
      currency, effective_at, created_at, transaction_group_id, version, status, previous_version_id,
      voided_at, void_reason
    )
    select
      source.id,
      imported_portfolio_id,
      current_user_id,
      source.event_type,
      source.market,
      upper(trim(source.symbol)),
      coalesce(source.share_ratio, 0),
      coalesce(source.cash_amount, 0),
      source.currency,
      source.effective_at,
      coalesce(source.created_at, now()),
      source.transaction_group_id,
      source.version,
      source.status,
      null,
      source.voided_at,
      source.void_reason
    from jsonb_to_recordset(corporate_event_rows) as source(
      id uuid, event_type text, market text, symbol text, share_ratio numeric,
      cash_amount numeric, currency text, effective_at timestamptz, created_at timestamptz,
      transaction_group_id uuid, version integer, status text, previous_version_id uuid,
      voided_at timestamptz, void_reason text
    );

    if exists (
      select 1
      from jsonb_to_recordset(corporate_event_rows) as source(
        id uuid, transaction_group_id uuid, version integer, previous_version_id uuid
      )
      where source.previous_version_id is not null
        and not exists (
          select 1
          from public.corporate_events as previous_event
          where previous_event.id = source.previous_version_id
            and previous_event.portfolio_id = imported_portfolio_id
            and previous_event.transaction_group_id = source.transaction_group_id
            and previous_event.version < source.version
        )
    ) then
      raise exception '企業事件版本鏈無效';
    end if;
    update public.corporate_events as target_event
    set previous_version_id = source.previous_version_id
    from jsonb_to_recordset(corporate_event_rows) as source(
      id uuid, previous_version_id uuid
    )
    where target_event.id = source.id
      and target_event.portfolio_id = imported_portfolio_id
      and source.previous_version_id is not null;
  end if;

  if imported_portfolio_id is not null and imported_initial_state is not null then
    imported_state := private.rebuild_portfolio_state(imported_portfolio_id, imported_initial_state, imported_initial_date);
  end if;

  if jsonb_array_length(p_backup->'data'->'portfolioLedgerSnapshots') > 0 then
    if imported_portfolio_id is null then
      raise exception '缺少投資組合';
    end if;
    for row_data in
      select source.*
      from jsonb_to_recordset(p_backup->'data'->'portfolioLedgerSnapshots') as source(
        id uuid, ledger_version bigint, baseline_version bigint, event_type text,
        trade_id uuid, cash_dividend_id uuid, corporate_event_id uuid, state jsonb, created_at timestamptz
      )
    loop
      perform private.validate_portfolio_state(row_data.state);
      if row_data.trade_id is not null and not exists (
        select 1 from public.trades
        where id = row_data.trade_id and portfolio_id = imported_portfolio_id
      ) then
        raise exception '投組歷史快照的交易不存在';
      end if;
      if row_data.cash_dividend_id is not null and not exists (
        select 1 from public.cash_dividends
        where id = row_data.cash_dividend_id and portfolio_id = imported_portfolio_id
      ) then
        raise exception '投組歷史快照的現金股利不存在';
      end if;
      if row_data.corporate_event_id is not null and not exists (
        select 1 from public.corporate_events
        where id = row_data.corporate_event_id and portfolio_id = imported_portfolio_id
      ) then
        raise exception '投組歷史快照的企業事件不存在';
      end if;
      insert into public.portfolio_ledger_snapshots (
        id, portfolio_id, user_id, ledger_version, baseline_version, event_type,
        trade_id, cash_dividend_id, corporate_event_id, state, created_at
      )
      values (
        row_data.id, imported_portfolio_id, current_user_id, row_data.ledger_version,
        row_data.baseline_version, row_data.event_type, row_data.trade_id, row_data.cash_dividend_id, row_data.corporate_event_id,
        row_data.state, coalesce(row_data.created_at, now())
      );
    end loop;
  end if;

  select coalesce(max(version), 0)
  into max_baseline_version
  from public.portfolio_baseline_versions
  where portfolio_id = imported_portfolio_id;

  select coalesce(max(ledger_version), 0)
  into max_ledger_version
  from public.portfolio_ledger_snapshots
  where portfolio_id = imported_portfolio_id;

  if imported_portfolio_id is not null and backup_portfolio is not null then
    if imported_initial_state is null then
      update public.portfolios
      set state = imported_state, initial_state = null, initial_date = null, initial_version = 0, ledger_version = 0, updated_at = now()
      where id = imported_portfolio_id;
    else
      update public.portfolios
      set state = imported_state,
          initial_state = imported_initial_state,
          initial_date = imported_initial_date,
          initial_version = greatest(imported_initial_version, max_baseline_version, 1),
          ledger_version = greatest(imported_ledger_version, max_ledger_version, imported_initial_version, max_baseline_version, 1),
          updated_at = now()
      where id = imported_portfolio_id;
    end if;
  end if;

  insert into public.goals (id, user_id, name, target_amount, current_amount, target_date, created_at, updated_at)
  select source.id, current_user_id, source.name, source.target_amount, source.current_amount,
    source.target_date, coalesce(source.created_at, now()), coalesce(source.updated_at, now())
  from jsonb_to_recordset(p_backup->'data'->'goals') as source(
    id uuid, name text, target_amount numeric, current_amount numeric, target_date date,
    created_at timestamptz, updated_at timestamptz
  );

  insert into public.watch_conditions (
    id, user_id, market, symbol, target_type, condition_type, threshold, definition,
    trigger_mode, frequency, enabled, evaluation_state, lifecycle_state, last_value,
    last_observation, last_data_date, triggered_at,
    ended_at, viewed_at, created_at, updated_at
  )
  select source.id, current_user_id, source.market, upper(trim(source.symbol)), source.target_type,
    source.condition_type, source.threshold, source.definition, coalesce(source.trigger_mode, 'crossing'),
    coalesce(source.frequency, 'periodic'), source.enabled, source.evaluation_state,
    source.lifecycle_state, source.last_value, source.last_observation, source.last_data_date, source.triggered_at,
    source.ended_at, source.viewed_at, coalesce(source.created_at, now()), coalesce(source.updated_at, now())
  from jsonb_to_recordset(p_backup->'data'->'watchConditions') as source(
    id uuid, market text, symbol text, target_type text, condition_type text, threshold numeric,
    definition jsonb, trigger_mode text, frequency text, enabled boolean, evaluation_state text,
    lifecycle_state text, last_value numeric, last_observation jsonb, last_data_date date,
    triggered_at timestamptz, ended_at timestamptz, viewed_at timestamptz,
    created_at timestamptz, updated_at timestamptz
  );

  insert into public.daily_asset_snapshots (
    id, user_id, snapshot_date, base_currency, usd_to_twd, exchange_rate_date,
    exchange_rate_source, total_value, total_unrealized_pnl, stock_value, cash_value,
    change_breakdown, source, created_at
  )
  select source.id, current_user_id, source.snapshot_date, source.base_currency, source.usd_to_twd,
    source.exchange_rate_date, source.exchange_rate_source, source.total_value,
    source.total_unrealized_pnl, source.stock_value, source.cash_value, source.change_breakdown,
    source.source,
    coalesce(source.created_at, now())
  from jsonb_to_recordset(p_backup->'data'->'dailyAssetSnapshots') as source(
    id uuid, snapshot_date date, base_currency text, usd_to_twd numeric,
    exchange_rate_date date, exchange_rate_source text, total_value numeric,
    total_unrealized_pnl numeric, stock_value numeric, cash_value numeric, change_breakdown jsonb,
    source text, created_at timestamptz
  );

  insert into public.daily_data_status (
    id, user_id, status_date, job_run_id, overall_status, quote_status, snapshot_status,
    conclusion_status, missing_symbols, quote_data_dates, quote_sources, message,
    created_at, updated_at
  )
  select source.id, current_user_id, source.status_date, null, source.overall_status,
    source.quote_status, source.snapshot_status, source.conclusion_status, source.missing_symbols,
    source.quote_data_dates, source.quote_sources, source.message,
    coalesce(source.created_at, now()), coalesce(source.updated_at, now())
  from jsonb_to_recordset(p_backup->'data'->'dailyDataStatus') as source(
    id uuid, status_date date, overall_status text, quote_status text, snapshot_status text,
    conclusion_status text, missing_symbols jsonb, quote_data_dates jsonb, quote_sources jsonb,
    message text, created_at timestamptz, updated_at timestamptz
  );

  insert into public.daily_ai_conclusions (
    id, user_id, conclusion_date, job_run_id, conclusion, details, summary_format, journal_entry_ids, source, generated_at,
    created_at, updated_at
  )
  select source.id, current_user_id, source.conclusion_date, null, source.conclusion,
    source.details, coalesce(source.summary_format, 'paragraph'), coalesce(source.journal_entry_ids, '[]'::jsonb), source.source, coalesce(source.generated_at, now()),
    coalesce(source.created_at, now()), coalesce(source.updated_at, now())
  from jsonb_to_recordset(p_backup->'data'->'dailyAiConclusions') as source(
    id uuid, conclusion_date date, conclusion text, details jsonb, summary_format text, journal_entry_ids jsonb, source text,
    generated_at timestamptz, created_at timestamptz, updated_at timestamptz
  );

  insert into public.journal_entries (id, user_id, entry_date, content, ai_summary, market, symbol, created_at, updated_at)
  select source.id, current_user_id, source.entry_date, source.content, source.ai_summary, upper(trim(source.market)), upper(trim(source.symbol)),
    coalesce(source.created_at, now()), coalesce(source.updated_at, now())
  from jsonb_to_recordset(p_backup->'data'->'journalEntries') as source(
    id uuid, entry_date date, content text, ai_summary text, market text, symbol text, created_at timestamptz, updated_at timestamptz
  );

  return jsonb_build_object(
    'portfolio_imported', backup_portfolio is not null,
    'trade_count', jsonb_array_length(p_backup->'data'->'trades'),
    'cash_dividend_count', jsonb_array_length(cash_dividend_rows),
    'corporate_event_count', jsonb_array_length(corporate_event_rows),
    'goal_count', jsonb_array_length(p_backup->'data'->'goals'),
    'watch_condition_count', jsonb_array_length(p_backup->'data'->'watchConditions'),
    'journal_count', jsonb_array_length(p_backup->'data'->'journalEntries')
  );
end;
$$;

revoke all on function public.import_portfolio_backup(jsonb) from public, anon, authenticated;
grant execute on function public.import_portfolio_backup(jsonb) to authenticated;
