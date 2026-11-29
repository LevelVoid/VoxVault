export type AssetKind = "collectible" | "ticket";

export type TrackedAsset = {
  assetAddress: string;
  kind: AssetKind;
  name: string;
  category: string;
  searchQuery: string;
  askSol?: number;
  referenceUrl?: string | null;
  imageUrl?: string | null;
  grade?: string | null;
};

export type FeedActivityItem = {
  id: string;
  kind: "firecrawl_scan" | "voice_turn" | "watchlist_alert";
  title: string;
  detail: string;
  timestamp: string;
  sourceEngine?: string;
};

export type MarketComp = {
  title: string;
  priceUsd: number;
  source: string;
  url: string;
  condition?: string;
  capturedAt: string;
};

export type PriceSnapshot = {
  id?: string;
  assetAddress: string;
  fairValueUsd: number;
  lowUsd: number;
  highUsd: number;
  solUsdRate: number;
  fairValueSol: number;
  compsCount: number;
  comps: MarketComp[];
  sourceEngine: "firecrawl" | "baseline_cache";
  scrapedAt: string;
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
  /** Positive = ask is BELOW fair value (good deal). Negative = overpriced. */
  discountPct?: number;
  verdict?: DealVerdict;
  quickSellSol: number;
  premiumSol: number;
  compsCount: number;
  comps: MarketComp[];
  sourceEngine: "firecrawl" | "baseline_cache";
  scrapedAt: string;
};

export type WatchlistItem = {
  id: string;
  walletAddress: string;
  assetAddress: string;
  assetName: string;
  targetDiscountPct: number;
  maxPriceSol?: number | null;
  active: boolean;
  createdAt: string;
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

export type VoiceTurnResponse = {
  reply: string;
  intent: string;
  audioBase64?: string;
  audioMimeType?: string;
  deals?: Array<{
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
  }>;
  comps?: MarketComp[];
  recommendedAction?: RecommendedAction;
};
