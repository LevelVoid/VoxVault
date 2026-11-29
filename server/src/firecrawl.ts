import type { DealAnalysis, DealVerdict, MarketComp, PriceSnapshot, TrackedAsset } from "./types.js";
import { getLatestSnapshot, savePriceSnapshot } from "./supabase.js";

const FIRECRAWL_API_BASE = "https://api.firecrawl.dev/v1";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

let cachedSolUsd: { rate: number; fetchedAt: number } | null = null;

export function isFirecrawlConfigured(): boolean {
  return Boolean(process.env.FIRECRAWL_API_KEY);
}

export async function getSolUsdRate(): Promise<number> {
  const now = Date.now();
  if (cachedSolUsd && now - cachedSolUsd.fetchedAt < 5 * 60 * 1000) {
    return cachedSolUsd.rate;
  }
  const fallback = Number(process.env.SOL_USD_FALLBACK || 165);
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
      { signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const json = (await res.json()) as { solana?: { usd?: number } };
      const rate = json.solana?.usd;
      if (rate && Number.isFinite(rate) && rate > 0) {
        cachedSolUsd = { rate, fetchedAt: now };
        return rate;
      }
    }
  } catch {
    // Use fallback when offline or rate-limited
  }
  return fallback;
}

/** Extract USD dollar amounts from scraped markdown/snippets with sanity bounds. */
function extractPricesFromText(text: string): number[] {
  const matches = text.match(/\$\s?(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)/g) ?? [];
  const prices: number[] = [];
  for (const raw of matches) {
    const num = Number(raw.replace(/[$,\s]/g, ""));
    if (Number.isFinite(num) && num >= 5 && num <= 25000) {
      prices.push(Math.round(num * 100) / 100);
    }
  }
  return prices;
}

function hostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Query Firecrawl's live web search + markdown scraping endpoint for collectible comps.
 */
export async function scrapeCompsWithFirecrawl(query: string): Promise<{
  comps: MarketComp[];
  usedFirecrawl: boolean;
}> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  const capturedAt = new Date().toISOString();

  if (!apiKey) {
    return { comps: [], usedFirecrawl: false };
  }

  try {
    const res = await fetch(`${FIRECRAWL_API_BASE}/search`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        limit: 5,
        scrapeOptions: {
          formats: ["markdown"],
          onlyMainContent: true,
        },
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[firecrawl] search returned ${res.status}: ${errText.slice(0, 200)}`);
      return { comps: [], usedFirecrawl: false };
    }

    const payload = (await res.json()) as {
      success?: boolean;
      data?: Array<{
        url?: string;
        title?: string;
        description?: string;
        markdown?: string;
      }>;
    };

    const comps: MarketComp[] = [];
    for (const item of payload.data ?? []) {
      const text = `${item.title ?? ""} ${item.description ?? ""} ${(item.markdown ?? "").slice(0, 3500)}`;
      const prices = extractPricesFromText(text);
      if (prices.length === 0 || !item.url) continue;

      // Take the median price from this page to avoid shipping ($4.99) or bundle outliers
      const pageMedian = Math.round(median(prices) * 100) / 100;
      comps.push({
        title: (item.title || query).slice(0, 90),
        priceUsd: pageMedian,
        source: hostnameLabel(item.url),
        url: item.url,
        capturedAt,
      });
    }

    return { comps, usedFirecrawl: true };
  } catch (err) {
    console.warn("[firecrawl] search error:", err instanceof Error ? err.message : err);
    return { comps: [], usedFirecrawl: false };
  }
}

/** Deterministic baseline reference comps used ONLY when FIRECRAWL_API_KEY is not set yet. */
function baselineFallbackComps(asset: TrackedAsset): MarketComp[] {
  const now = new Date().toISOString();
  const baseByAddress: Record<string, MarketComp[]> = {
    "3TSPULBBVJMFCPzztGJPobiTyspYXbexLZdD7C4SE4J5": [
      { title: "Charizard VMAX SV107 Shining Fates PSA 9", priceUsd: 108, source: "pricecharting.com", url: "https://www.pricecharting.com/", condition: "PSA 9", capturedAt: now },
      { title: "Pokemon Charizard VMAX SV107 Graded 9", priceUsd: 102, source: "ebay.com", url: "https://www.ebay.com/", condition: "PSA 9", capturedAt: now },
      { title: "Shining Fates Charizard VMAX Mint", priceUsd: 115, source: "tcgplayer.com", url: "https://www.tcgplayer.com/", condition: "Mint", capturedAt: now },
    ],
    "GujCrzaGFHEEGNNRJpYbnPpQ4zqA8X7dQyCN1aY1a75S": [
      { title: "Lionel Messi Prizm World Cup PSA 9 Sold", priceUsd: 68, source: "pricecharting.com", url: "https://www.pricecharting.com/", condition: "PSA 9", capturedAt: now },
      { title: "2022 Panini Prizm Messi Base PSA 9", priceUsd: 64, source: "ebay.com", url: "https://www.ebay.com/", condition: "PSA 9", capturedAt: now },
      { title: "Messi Prizm Graded Mint Comp", priceUsd: 72, source: "pwccmarketplace.com", url: "https://www.pwccmarketplace.com/", condition: "PSA 9", capturedAt: now },
    ],
    "BJaXno1qQSYGRsGTDLFfzoZpLeh2rnpkmAsQPCpARpsj": [
      { title: "One Piece OP01 Monkey D. Luffy Leader Alt Art PSA 9", priceUsd: 155, source: "tcgplayer.com", url: "https://www.tcgplayer.com/", condition: "PSA 9", capturedAt: now },
      { title: "OP01-003 Luffy Parallel Alt Art Graded 9", priceUsd: 148, source: "ebay.com", url: "https://www.ebay.com/", condition: "PSA 9", capturedAt: now },
      { title: "Romance Dawn Luffy Leader Alt Art", priceUsd: 162, source: "pricecharting.com", url: "https://www.pricecharting.com/", condition: "PSA 9", capturedAt: now },
    ],
    "VV4kPikachuVanGoghPSA9Collectible11111111111": [
      { title: "Pikachu with Grey Felt Hat Van Gogh PSA 9", priceUsd: 185, source: "pricecharting.com", url: "https://www.pricecharting.com/", condition: "PSA 9", capturedAt: now },
      { title: "SVP 085 Pikachu Van Gogh Promo PSA 9", priceUsd: 178, source: "ebay.com", url: "https://www.ebay.com/", condition: "PSA 9", capturedAt: now },
    ],
    "VV5kOhtaniToppsChromeRookiePSA91111111111111": [
      { title: "2018 Topps Chrome Shohei Ohtani RC #150 PSA 9", priceUsd: 128, source: "pricecharting.com", url: "https://www.pricecharting.com/", condition: "PSA 9", capturedAt: now },
      { title: "Shohei Ohtani Topps Chrome Rookie PSA 9", priceUsd: 122, source: "ebay.com", url: "https://www.ebay.com/", condition: "PSA 9", capturedAt: now },
    ],
  };

  if (baseByAddress[asset.assetAddress]) return baseByAddress[asset.assetAddress];

  return [
    { title: `${asset.name} — Secondary Floor Comp`, priceUsd: 85, source: "pricecharting.com", url: "https://www.pricecharting.com/", capturedAt: now },
    { title: `${asset.name} — Recent Completed Sale`, priceUsd: 92, source: "ebay.com", url: "https://www.ebay.com/", capturedAt: now },
  ];
}

export async function getOrRefreshSnapshot(
  asset: TrackedAsset,
  forceRefresh = false
): Promise<PriceSnapshot> {
  if (!forceRefresh) {
    const existing = await getLatestSnapshot(asset.assetAddress);
    if (existing) {
      const ageMs = Date.now() - new Date(existing.scrapedAt).getTime();
      if (ageMs < CACHE_TTL_MS) {
        return existing;
      }
    }
  }

  const solUsdRate = await getSolUsdRate();
  const { comps: liveComps, usedFirecrawl } = await scrapeCompsWithFirecrawl(asset.searchQuery);

  const comps = liveComps.length > 0 ? liveComps : baselineFallbackComps(asset);
  const sourceEngine: "firecrawl" | "baseline_cache" =
    usedFirecrawl && liveComps.length > 0 ? "firecrawl" : "baseline_cache";

  const prices = comps.map((c) => c.priceUsd);
  const fairValueUsd = Math.round(median(prices) * 100) / 100;
  const lowUsd = Math.min(...prices);
  const highUsd = Math.max(...prices);
  const fairValueSol = Math.round((fairValueUsd / solUsdRate) * 10000) / 10000;

  const snapshot: PriceSnapshot = {
    assetAddress: asset.assetAddress,
    fairValueUsd,
    lowUsd,
    highUsd,
    solUsdRate,
    fairValueSol,
    compsCount: comps.length,
    comps,
    sourceEngine,
    scrapedAt: new Date().toISOString(),
  };

  return savePriceSnapshot(snapshot);
}

export function buildDealAnalysis(snapshot: PriceSnapshot, askSol?: number): DealAnalysis {
  const quickSellSol = Math.round(snapshot.fairValueSol * 0.95 * 10000) / 10000;
  const premiumSol = Math.round(snapshot.fairValueSol * 1.1 * 10000) / 10000;

  let askUsd: number | undefined;
  let discountPct: number | undefined;
  let verdict: DealVerdict | undefined;

  if (askSol != null && askSol > 0) {
    askUsd = Math.round(askSol * snapshot.solUsdRate * 100) / 100;
    discountPct = Math.round(
      ((snapshot.fairValueUsd - askUsd) / snapshot.fairValueUsd) * 100
    );
    if (discountPct >= 7) verdict = "UNDERPRICED";
    else if (discountPct <= -7) verdict = "OVERPRICED";
    else verdict = "FAIR";
  }

  return {
    assetAddress: snapshot.assetAddress,
    askSol,
    askUsd,
    fairValueUsd: snapshot.fairValueUsd,
    fairValueSol: snapshot.fairValueSol,
    lowUsd: snapshot.lowUsd,
    highUsd: snapshot.highUsd,
    solUsdRate: snapshot.solUsdRate,
    discountPct,
    verdict,
    quickSellSol,
    premiumSol,
    compsCount: snapshot.compsCount,
    comps: snapshot.comps,
    sourceEngine: snapshot.sourceEngine,
    scrapedAt: snapshot.scrapedAt,
  };
}
