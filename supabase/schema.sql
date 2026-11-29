-- AssetX Conversational Collectibles Intelligence — Supabase Schema
-- Run this in your Supabase SQL Editor (https://supabase.com/dashboard)

create extension if not exists "pgcrypto";

-- 1. Tracked collectibles / on-chain assets (maps Solana asset pubkey -> real-world item query)
create table if not exists public.tracked_assets (
  asset_address text primary key,
  kind text not null check (kind in ('collectible', 'ticket')),
  name text not null,
  category text not null default 'Collectible',
  search_query text not null,
  reference_url text,
  image_url text,
  grade text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Firecrawl scraped market comps & fair-value snapshots
create table if not exists public.price_snapshots (
  id uuid primary key default gen_random_uuid(),
  asset_address text not null references public.tracked_assets(asset_address) on delete cascade,
  fair_value_usd numeric(12, 2) not null,
  low_usd numeric(12, 2) not null,
  high_usd numeric(12, 2) not null,
  sol_usd_rate numeric(12, 2) not null,
  fair_value_sol numeric(12, 6) not null,
  comps_count integer not null default 0,
  comps jsonb not null default '[]'::jsonb,
  source_engine text not null default 'firecrawl',
  scraped_at timestamptz not null default now()
);

create index if not exists idx_price_snapshots_asset_scraped
  on public.price_snapshots (asset_address, scraped_at desc);

-- 3. User watchlists & target price alerts (supports Supabase Realtime)
create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null,
  asset_address text not null,
  asset_name text not null,
  target_discount_pct integer not null default 10,
  max_price_sol numeric(12, 6),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (wallet_address, asset_address)
);

-- 4. Voice Deal Desk conversation audit log
create table if not exists public.voice_sessions (
  id uuid primary key default gen_random_uuid(),
  wallet_address text,
  user_transcript text not null,
  agent_reply text not null,
  intent text,
  recommended_action jsonb,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security with permissive hackathon demo policies
alter table public.tracked_assets enable row level security;
alter table public.price_snapshots enable row level security;
alter table public.watchlists enable row level security;
alter table public.voice_sessions enable row level security;

create policy "Public read tracked_assets" on public.tracked_assets for select using (true);
create policy "Public read price_snapshots" on public.price_snapshots for select using (true);
create policy "Public read watchlists" on public.watchlists for select using (true);
create policy "Public write watchlists" on public.watchlists for all using (true) with check (true);
create policy "Public read voice_sessions" on public.voice_sessions for select using (true);
create policy "Public write voice_sessions" on public.voice_sessions for insert with check (true);

-- Enable Realtime on price_snapshots and watchlists for live mobile updates
alter publication supabase_realtime add table public.price_snapshots;
alter publication supabase_realtime add table public.watchlists;
