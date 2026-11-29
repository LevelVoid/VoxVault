import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  FeedActivityItem,
  PriceSnapshot,
  RecommendedAction,
  TrackedAsset,
  WatchlistItem,
} from "./types.js";

// Curated catalog of real, high-liquidity graded collectibles for VoxVault.
// Replaces legacy event-ticket demo fixtures with real TCG & sports card comps.
export const DEFAULT_TRACKED_ASSETS: TrackedAsset[] = [
  {
    assetAddress: "3TSPULBBVJMFCPzztGJPobiTyspYXbexLZdD7C4SE4J5",
    kind: "collectible",
    name: "Charizard VMAX SV107 · PSA 9",
    category: "Pokémon TCG",
    searchQuery: "Charizard VMAX SV107 Shining Fates PSA 9 sold price USD",
    askSol: 0.52,
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "GujCrzaGFHEEGNNRJpYbnPpQ4zqA8X7dQyCN1aY1a75S",
    kind: "collectible",
    name: "Lionel Messi Prizm World Cup · PSA 9",
    category: "Sports Card",
    searchQuery: "Lionel Messi Panini Prizm World Cup PSA 9 sold price USD",
    askSol: 0.34,
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "BJaXno1qQSYGRsGTDLFfzoZpLeh2rnpkmAsQPCpARpsj",
    kind: "collectible",
    name: "Monkey D. Luffy OP01 Alt Art · PSA 9",
    category: "One Piece TCG",
    searchQuery: "One Piece OP01 Monkey D Luffy Leader Alt Art PSA 9 price USD",
    askSol: 0.78,
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "VV4kPikachuVanGoghPSA9Collectible11111111111",
    kind: "collectible",
    name: "Pikachu Grey Felt Hat Van Gogh · PSA 9",
    category: "Pokémon TCG",
    searchQuery: "Pikachu Grey Felt Hat Van Gogh PSA 9 sold price USD",
    askSol: 0.92,
    grade: "PSA 9 Mint",
  },
  {
    assetAddress: "VV5kOhtaniToppsChromeRookiePSA91111111111111",
    kind: "collectible",
    name: "Shohei Ohtani Topps Chrome RC · PSA 9",
    category: "Sports Card",
    searchQuery: "Shohei Ohtani Topps Chrome Rookie PSA 9 sold price USD",
    askSol: 0.64,
    grade: "PSA 9 Mint",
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
const memoryActivity: FeedActivityItem[] = [];

function pushMemoryActivity(item: FeedActivityItem) {
  memoryActivity.unshift(item);
  if (memoryActivity.length > 40) memoryActivity.pop();
}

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
  const assetName =
    memoryAssets.get(snapshot.assetAddress)?.name ?? snapshot.assetAddress.slice(0, 8);
  pushMemoryActivity({
    id: `scan-${Date.now()}-${snapshot.assetAddress.slice(0, 6)}`,
    kind: "firecrawl_scan",
    title: `Comps updated · ${assetName}`,
    detail: `Fair $${snapshot.fairValueUsd.toFixed(0)} (${snapshot.fairValueSol.toFixed(3)} SOL) · ${snapshot.compsCount} comps`,
    timestamp: snapshot.scrapedAt,
    sourceEngine: snapshot.sourceEngine,
  });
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
  pushMemoryActivity({
    id: `watch-${Date.now()}`,
    kind: "watchlist_alert",
    title: `Dip alert set · ${input.assetName}`,
    detail: `Notify at ${item.targetDiscountPct}%+ below fair value`,
    timestamp: item.createdAt,
  });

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
  pushMemoryActivity({
    id: `voice-${Date.now()}`,
    kind: "voice_turn",
    title: `Voice Desk · ${entry.intent.replace(/_/g, " ")}`,
    detail: `"${entry.userTranscript.slice(0, 68)}"`,
    timestamp: new Date().toISOString(),
  });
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

export async function listRecentActivity(limit = 25): Promise<FeedActivityItem[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return memoryActivity.slice(0, limit);
  }

  const events: FeedActivityItem[] = [];
  const [snapsRes, voiceRes, watchRes] = await Promise.all([
    sb
      .from("price_snapshots")
      .select("id, asset_address, fair_value_usd, fair_value_sol, comps_count, source_engine, scraped_at")
      .order("scraped_at", { ascending: false })
      .limit(12),
    sb
      .from("voice_sessions")
      .select("id, user_transcript, intent, created_at")
      .order("created_at", { ascending: false })
      .limit(12),
    sb
      .from("watchlists")
      .select("id, asset_name, target_discount_pct, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  for (const s of snapsRes.data ?? []) {
    const assetName = memoryAssets.get(s.asset_address)?.name ?? s.asset_address.slice(0, 8);
    events.push({
      id: `snap-${s.id}`,
      kind: "firecrawl_scan",
      title: `Comps updated · ${assetName}`,
      detail: `Fair $${Number(s.fair_value_usd).toFixed(0)} (${Number(s.fair_value_sol).toFixed(3)} SOL) · ${s.comps_count} comps`,
      timestamp: s.scraped_at,
      sourceEngine: s.source_engine,
    });
  }

  for (const v of voiceRes.data ?? []) {
    events.push({
      id: `voice-${v.id}`,
      kind: "voice_turn",
      title: `Voice Desk · ${String(v.intent || "query").replace(/_/g, " ")}`,
      detail: `"${String(v.user_transcript || "").slice(0, 68)}"`,
      timestamp: v.created_at,
    });
  }

  for (const w of watchRes.data ?? []) {
    events.push({
      id: `watch-${w.id}`,
      kind: "watchlist_alert",
      title: `Dip alert set · ${w.asset_name}`,
      detail: `Notify at ${w.target_discount_pct}%+ below fair value`,
      timestamp: w.created_at,
    });
  }

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return events.length > 0 ? events.slice(0, limit) : memoryActivity.slice(0, limit);
}
