import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  PriceSnapshot,
  RecommendedAction,
  TrackedAsset,
  WatchlistItem,
} from "./types.js";

// Seed catalog mapping AssetX's live Devnet Metaplex Core collectibles & tickets
// to real-world collectible market queries for Firecrawl valuation.
export const DEFAULT_TRACKED_ASSETS: TrackedAsset[] = [
  {
    assetAddress: "GujCrzaGFHEEGNNRJpYbnPpQ4zqA8X7dQyCN1aY1a75S",
    kind: "collectible",
    name: "Legendary Player Digital Card",
    category: "Sports & TCG Card",
    searchQuery: "PSA 9 Lionel Messi Prizm soccer card sold price",
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "3TSPULBBVJMFCPzztGJPobiTyspYXbexLZdD7C4SE4J5",
    kind: "collectible",
    name: "Championship Final Limited Edition",
    category: "Commemorative Collectible",
    searchQuery: "PSA 9 Pokemon Charizard VMAX sold price",
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "BJaXno1qQSYGRsGTDLFfzoZpLeh2rnpkmAsQPCpARpsj",
    kind: "collectible",
    name: "Festival Commemorative Collectible",
    category: "Limited Drop",
    searchQuery: "One Piece TCG Monkey D Luffy Leader Alt Art price",
    grade: "Near Mint",
  },
  {
    assetAddress: "BMpEwjK86ksVSgGkb6iDFoJvcwzgAhJHMZB7yC5n1r5h",
    kind: "ticket",
    name: "Cricket Championship General Stand",
    category: "Live Sports Pass",
    searchQuery: "IPL cricket championship stadium ticket resale price USD",
    grade: "Verified Pass",
  },
  {
    assetAddress: "Atu6PvnvyLXnanNxB7wurxhKJUixXPG3nuCMkvw4yeZe",
    kind: "ticket",
    name: "Football Final Premium Stand",
    category: "Live Sports Pass",
    searchQuery: "Champions League football final premium ticket resale price USD",
    grade: "Verified Pass",
  },
  {
    assetAddress: "Az62N5vUxVGx9t1M5knKJXJ7AeAYJ1Mt6xqXYWgQjsjh",
    kind: "ticket",
    name: "Music Festival VIP Pass",
    category: "Festival Pass",
    searchQuery: "Coachella music festival VIP pass resale price USD",
    grade: "VIP Pass",
  },
];

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseClient());
}

// Local in-memory fallback store when Supabase env vars are not yet set
const memoryAssets = new Map<string, TrackedAsset>(
  DEFAULT_TRACKED_ASSETS.map((a) => [a.assetAddress, a])
);
const memorySnapshots = new Map<string, PriceSnapshot>();
const memoryWatchlists = new Map<string, WatchlistItem[]>();

export async function ensureTrackedAsset(asset: TrackedAsset): Promise<TrackedAsset> {
  memoryAssets.set(asset.assetAddress, asset);
  const sb = getSupabaseClient();
  if (!sb) return asset;

  const { error } = await sb.from("tracked_assets").upsert(
    {
      asset_address: asset.assetAddress,
      kind: asset.kind,
      name: asset.name,
      category: asset.category,
      search_query: asset.searchQuery,
      reference_url: asset.referenceUrl ?? null,
      image_url: asset.imageUrl ?? null,
      grade: asset.grade ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "asset_address" }
  );
  if (error) {
    console.warn("[supabase] upsert tracked_asset failed:", error.message);
  }
  return asset;
}

export async function getTrackedAsset(assetAddress: string): Promise<TrackedAsset | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data } = await sb
      .from("tracked_assets")
      .select("*")
      .eq("asset_address", assetAddress)
      .maybeSingle();
    if (data) {
      return {
        assetAddress: data.asset_address,
        kind: data.kind,
        name: data.name,
        category: data.category,
        searchQuery: data.search_query,
        referenceUrl: data.reference_url,
        imageUrl: data.image_url,
        grade: data.grade,
      };
    }
  }
  return memoryAssets.get(assetAddress) ?? null;
}

export async function listTrackedAssets(): Promise<TrackedAsset[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data } = await sb.from("tracked_assets").select("*");
    if (data && data.length > 0) {
      return data.map((row) => ({
        assetAddress: row.asset_address,
        kind: row.kind,
        name: row.name,
        category: row.category,
        searchQuery: row.search_query,
        referenceUrl: row.reference_url,
        imageUrl: row.image_url,
        grade: row.grade,
      }));
    }
  }
  return Array.from(memoryAssets.values());
}

export async function savePriceSnapshot(snapshot: PriceSnapshot): Promise<PriceSnapshot> {
  memorySnapshots.set(snapshot.assetAddress, snapshot);
  const sb = getSupabaseClient();
  if (!sb) return snapshot;

  // Ensure parent row exists before inserting snapshot
  if (!memoryAssets.has(snapshot.assetAddress)) {
    await ensureTrackedAsset({
      assetAddress: snapshot.assetAddress,
      kind: "collectible",
      name: snapshot.assetAddress.slice(0, 8),
      category: "Collectible",
      searchQuery: snapshot.assetAddress,
    });
  } else {
    await ensureTrackedAsset(memoryAssets.get(snapshot.assetAddress)!);
  }

  const { data, error } = await sb
    .from("price_snapshots")
    .insert({
      asset_address: snapshot.assetAddress,
      fair_value_usd: snapshot.fairValueUsd,
      low_usd: snapshot.lowUsd,
      high_usd: snapshot.highUsd,
      sol_usd_rate: snapshot.solUsdRate,
      fair_value_sol: snapshot.fairValueSol,
      comps_count: snapshot.compsCount,
      comps: snapshot.comps,
      source_engine: snapshot.sourceEngine,
      scraped_at: snapshot.scrapedAt,
    })
    .select("id")
    .single();

  if (error) {
    console.warn("[supabase] insert price_snapshot failed:", error.message);
    return snapshot;
  }
  return { ...snapshot, id: data?.id };
}

export async function getLatestSnapshot(assetAddress: string): Promise<PriceSnapshot | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data } = await sb
      .from("price_snapshots")
      .select("*")
      .eq("asset_address", assetAddress)
      .order("scraped_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data) {
      return {
        id: data.id,
        assetAddress: data.asset_address,
        fairValueUsd: Number(data.fair_value_usd),
        lowUsd: Number(data.low_usd),
        highUsd: Number(data.high_usd),
        solUsdRate: Number(data.sol_usd_rate),
        fairValueSol: Number(data.fair_value_sol),
        compsCount: Number(data.comps_count),
        comps: Array.isArray(data.comps) ? data.comps : [],
        sourceEngine: data.source_engine,
        scrapedAt: data.scraped_at,
      };
    }
  }
  return memorySnapshots.get(assetAddress) ?? null;
}

export async function listWatchlist(walletAddress: string): Promise<WatchlistItem[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("watchlists")
      .select("*")
      .eq("wallet_address", walletAddress)
      .eq("active", true)
      .order("created_at", { ascending: false });
    if (!error && data) {
      return data.map((row) => ({
        id: row.id,
        walletAddress: row.wallet_address,
        assetAddress: row.asset_address,
        assetName: row.asset_name,
        targetDiscountPct: Number(row.target_discount_pct),
        maxPriceSol: row.max_price_sol != null ? Number(row.max_price_sol) : null,
        active: Boolean(row.active),
        createdAt: row.created_at,
      }));
    }
  }
  return memoryWatchlists.get(walletAddress) ?? [];
}

export async function upsertWatchlistItem(input: {
  walletAddress: string;
  assetAddress: string;
  assetName: string;
  targetDiscountPct?: number;
  maxPriceSol?: number | null;
}): Promise<WatchlistItem> {
  const item: WatchlistItem = {
    id: `${input.walletAddress}:${input.assetAddress}`,
    walletAddress: input.walletAddress,
    assetAddress: input.assetAddress,
    assetName: input.assetName,
    targetDiscountPct: input.targetDiscountPct ?? 10,
    maxPriceSol: input.maxPriceSol ?? null,
    active: true,
    createdAt: new Date().toISOString(),
  };

  const existing = memoryWatchlists.get(input.walletAddress) ?? [];
  const filtered = existing.filter((w) => w.assetAddress !== input.assetAddress);
  memoryWatchlists.set(input.walletAddress, [item, ...filtered]);

  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("watchlists")
      .upsert(
        {
          wallet_address: input.walletAddress,
          asset_address: input.assetAddress,
          asset_name: input.assetName,
          target_discount_pct: item.targetDiscountPct,
          max_price_sol: item.maxPriceSol,
          active: true,
        },
        { onConflict: "wallet_address,asset_address" }
      )
      .select("*")
      .single();
    if (!error && data) {
      return {
        id: data.id,
        walletAddress: data.wallet_address,
        assetAddress: data.asset_address,
        assetName: data.asset_name,
        targetDiscountPct: Number(data.target_discount_pct),
        maxPriceSol: data.max_price_sol != null ? Number(data.max_price_sol) : null,
        active: Boolean(data.active),
        createdAt: data.created_at,
      };
    }
  }
  return item;
}

export async function logVoiceSession(entry: {
  walletAddress?: string;
  userTranscript: string;
  agentReply: string;
  intent: string;
  recommendedAction?: RecommendedAction;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { error } = await sb.from("voice_sessions").insert({
    wallet_address: entry.walletAddress ?? null,
    user_transcript: entry.userTranscript,
    agent_reply: entry.agentReply,
    intent: entry.intent,
    recommended_action: entry.recommendedAction ?? null,
  });
  if (error) {
    console.warn("[supabase] insert voice_session failed:", error.message);
  }
}
