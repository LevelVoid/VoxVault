import { API_URL } from "../config";
import type { AssetKind, AssetSummary } from "./types";

export type MarketComp = {
  title: string;
  priceUsd: number;
  source: string;
  url: string;
  condition?: string;
  capturedAt: string;
};

export type DealVerdict = "UNDERPRICED" | "FAIR" | "OVERPRICED";

export type DealAnalysis = {
  assetAddress: string;
  askSol?: number;
  askUsd?: number;
  fairValueUsd: number;
  fairValueSol: number;
  lowUsd: number;
  highUsd: number;
  solUsdRate: number;
  discountPct?: number;
  verdict?: DealVerdict;
  quickSellSol: number;
  premiumSol: number;
  compsCount: number;
  comps: MarketComp[];
  sourceEngine: "firecrawl" | "baseline_cache";
  scrapedAt: string;
};

export type RecommendedAction =
  | {
      type: "buy";
      assetAddress: string;
      kind: AssetKind;
      assetName: string;
      listingAddress?: string;
      askSol?: number;
      fairValueSol: number;
      fairValueUsd: number;
      discountPct?: number;
    }
  | {
      type: "list";
      assetAddress: string;
      kind: AssetKind;
      assetName: string;
      suggestedPriceSol: number;
      fairValueSol: number;
      fairValueUsd: number;
    }
  | {
      type: "inspect";
      assetAddress: string;
      kind: AssetKind;
      assetName: string;
      fairValueSol: number;
      fairValueUsd: number;
    };

export type VoiceDealCard = {
  assetAddress: string;
  name: string;
  kind: AssetKind;
  askSol?: number;
  fairValueSol: number;
  fairValueUsd: number;
  discountPct?: number;
  verdict?: DealVerdict;
  compsCount: number;
  sourceEngine: "firecrawl" | "baseline_cache";
};

export type VoiceTurnResult = {
  userTranscript: string;
  reply: string;
  intent: string;
  audioBase64?: string;
  audioMimeType?: string;
  deals?: VoiceDealCard[];
  comps?: MarketComp[];
  recommendedAction?: RecommendedAction;
};

export type HealthStatus = {
  ok: boolean;
  solUsdRate: number;
  integrations: {
    firecrawl: boolean;
    elevenlabs: boolean;
    supabase: boolean;
    elevenlabsAgentId: boolean;
  };
};

const LAMPORTS_PER_SOL = 1_000_000_000;

export function toListingContext(summary: AssetSummary) {
  return {
    assetAddress: summary.asset.toBase58(),
    listingAddress: summary.listing?.toBase58(),
    kind: summary.kind,
    name: summary.name,
    askSol: summary.priceLamports
      ? summary.priceLamports.toNumber() / LAMPORTS_PER_SOL
      : undefined,
  };
}

export type CatalogEntry = {
  asset: {
    assetAddress: string;
    kind: AssetKind;
    name: string;
    category: string;
    searchQuery: string;
    grade?: string | null;
  };
  askSol?: number;
  analysis: DealAnalysis;
};

export type FeedActivityItem = {
  id: string;
  kind: "firecrawl_scan" | "voice_turn" | "watchlist_alert";
  title: string;
  detail: string;
  timestamp: string;
  sourceEngine?: string;
};

export async function fetchMarketCatalog(
  forceRefresh = false
): Promise<{ solUsdRate: number; items: CatalogEntry[] }> {
  const res = await fetch(
    `${API_URL}/api/market/catalog${forceRefresh ? "?refresh=true" : ""}`
  );
  if (!res.ok) {
    throw new Error(`Catalog API returned ${res.status}`);
  }
  return (await res.json()) as { solUsdRate: number; items: CatalogEntry[] };
}

export async function fetchFeedActivity(): Promise<FeedActivityItem[]> {
  const res = await fetch(`${API_URL}/api/activity`);
  if (!res.ok) {
    throw new Error(`Activity API returned ${res.status}`);
  }
  const data = (await res.json()) as { items?: FeedActivityItem[] };
  return data.items ?? [];
}

export async function fetchServerHealth(): Promise<HealthStatus | null> {
  try {
    const res = await fetch(`${API_URL}/api/health`);
    if (!res.ok) return null;
    return (await res.json()) as HealthStatus;
  } catch {
    return null;
  }
}

export async function evaluateMarketListings(
  summaries: AssetSummary[],
  forceRefresh = false
): Promise<Record<string, DealAnalysis>> {
  try {
    const res = await fetch(`${API_URL}/api/market/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listings: summaries.map(toListingContext),
        forceRefresh,
      }),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      valuations?: Record<string, DealAnalysis>;
    };
    return data.valuations ?? {};
  } catch {
    return {};
  }
}

export async function fetchAssetValuation(params: {
  assetAddress: string;
  name: string;
  kind: AssetKind;
  askSol?: number;
  forceRefresh?: boolean;
}): Promise<DealAnalysis | null> {
  try {
    const res = await fetch(
      `${API_URL}/api/market/comps/${encodeURIComponent(params.assetAddress)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: params.name,
          kind: params.kind,
          askSol: params.askSol,
          forceRefresh: Boolean(params.forceRefresh),
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { analysis?: DealAnalysis };
    return data.analysis ?? null;
  } catch {
    return null;
  }
}

export async function sendVoiceTurn(params: {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  walletAddress?: string;
  listings?: AssetSummary[];
  ownedAssets?: AssetSummary[];
  includeAudio?: boolean;
}): Promise<VoiceTurnResult> {
  const res = await fetch(`${API_URL}/api/voice/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcript: params.transcript,
      audioBase64: params.audioBase64,
      audioMimeType: params.audioMimeType,
      walletAddress: params.walletAddress,
      listings: (params.listings ?? []).map(toListingContext),
      ownedAssets: (params.ownedAssets ?? []).map(toListingContext),
      includeAudio: params.includeAudio !== false,
    }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Deal Desk API returned ${res.status}`);
  }
  return (await res.json()) as VoiceTurnResult;
}

export async function saveWatchlistAlert(params: {
  walletAddress: string;
  assetAddress: string;
  assetName: string;
  targetDiscountPct?: number;
}): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/watchlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}
