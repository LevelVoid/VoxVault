import type {
  AssetKind,
  DealAnalysis,
  RecommendedAction,
  TrackedAsset,
  VoiceTurnResponse,
} from "./types.js";
import {
  buildDealAnalysis,
  getOrRefreshSnapshot,
  getSolUsdRate,
  scrapeCompsWithFirecrawl,
} from "./firecrawl.js";
import { synthesizeSpeech } from "./elevenlabs.js";
import {
  ensureTrackedAsset,
  listTrackedAssets,
  logVoiceSession,
  upsertWatchlistItem,
} from "./supabase.js";

export type LiveListingContext = {
  assetAddress: string;
  listingAddress?: string;
  kind: AssetKind;
  name: string;
  askSol?: number;
};

function findBestMatchingAsset(
  text: string,
  assets: TrackedAsset[],
  listings: LiveListingContext[]
): { asset: TrackedAsset; listing?: LiveListingContext } | null {
  const q = text.toLowerCase();
  const keywords = q
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["the", "for", "and", "list", "buy", "price", "check", "what", "card", "below", "market", "fair", "value"].includes(w));

  let bestScore = 0;
  let bestAsset: TrackedAsset | null = null;

  for (const asset of assets) {
    const hay = `${asset.name} ${asset.category} ${asset.searchQuery}`.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (hay.includes(kw)) score += 2;
    }
    if (q.includes(asset.name.toLowerCase())) score += 5;
    if (score > bestScore) {
      bestScore = score;
      bestAsset = asset;
    }
  }

  if (!bestAsset) return null;
  const listing = listings.find((l) => l.assetAddress === bestAsset!.assetAddress);
  return { asset: bestAsset, listing };
}

/**
 * Evaluate all active listings (or tracked assets) with Firecrawl/Supabase fair values
 * and sort best deals first.
 */
export async function evaluateMarketDeals(
  listings: LiveListingContext[],
  forceRefresh = false
): Promise<Array<{ asset: TrackedAsset; listing?: LiveListingContext; analysis: DealAnalysis }>> {
  const tracked = await listTrackedAssets();
  const byAddress = new Map(tracked.map((a) => [a.assetAddress, a]));

  // Ensure every live on-chain listing has a tracked asset entry
  for (const item of listings) {
    if (!byAddress.has(item.assetAddress)) {
      const created = await ensureTrackedAsset({
        assetAddress: item.assetAddress,
        kind: item.kind,
        name: item.name,
        category: item.kind === "collectible" ? "Collectible" : "Event Pass",
        searchQuery: `${item.name} resale market price USD`,
      });
      byAddress.set(created.assetAddress, created);
    }
  }

  const targets =
    listings.length > 0
      ? listings.map((l) => ({ asset: byAddress.get(l.assetAddress)!, listing: l }))
      : tracked.map((a) => ({ asset: a, listing: undefined }));

  const evaluated = await Promise.all(
    targets.map(async ({ asset, listing }) => {
      const snapshot = await getOrRefreshSnapshot(asset, forceRefresh);
      const analysis = buildDealAnalysis(snapshot, listing?.askSol);
      return { asset, listing, analysis };
    })
  );

  evaluated.sort((a, b) => (b.analysis.discountPct ?? -999) - (a.analysis.discountPct ?? -999));
  return evaluated;
}

/**
 * Core conversational Deal Desk handler:
 * Understands multi-turn trading intents (find deals, refresh comps, check any real-world card,
 * prepare fair-value listing, set watchlist alert) and returns both structured UI actions
 * and ElevenLabs synthesized speech.
 */
export async function handleVoiceTurn(params: {
  transcript: string;
  walletAddress?: string;
  listings?: LiveListingContext[];
  ownedAssets?: LiveListingContext[];
  includeAudio?: boolean;
}): Promise<VoiceTurnResponse> {
  const text = params.transcript.trim();
  const lower = text.toLowerCase();
  const listings = params.listings ?? [];
  const owned = params.ownedAssets ?? [];
  const includeAudio = params.includeAudio !== false;

  const allTracked = await listTrackedAssets();

  let reply = "";
  let intent = "market_overview";
  let recommendedAction: RecommendedAction | undefined;
  let deals: VoiceTurnResponse["deals"];
  let comps: VoiceTurnResponse["comps"];

  // 1. Live arbitrary web comp check ("check price of Charizard PSA 9", "scrape comps for ...")
  const customSearchMatch = text.match(
    /(?:check|scrape|search|price of|comps for|worth|value of)\s+(.+)/i
  );
  const matchedAsset = findBestMatchingAsset(text, allTracked, [...listings, ...owned]);

  if (
    (lower.includes("list") || lower.includes("sell")) &&
    (matchedAsset || owned.length > 0)
  ) {
    intent = "prepare_listing";
    const target = matchedAsset ?? {
      asset:
        allTracked.find((a) => a.assetAddress === owned[0].assetAddress) ?? {
          assetAddress: owned[0].assetAddress,
          kind: owned[0].kind,
          name: owned[0].name,
          category: "Collectible",
          searchQuery: `${owned[0].name} price USD`,
        },
      listing: owned[0],
    };

    const force = lower.includes("refresh") || lower.includes("fresh") || lower.includes("live");
    const snapshot = await getOrRefreshSnapshot(target.asset, force);
    const analysis = buildDealAnalysis(snapshot);

    const underMatch = lower.match(/(\d{1,2})\s*%\s*(?:below|under)/);
    const discount = underMatch ? Math.min(30, Math.max(1, Number(underMatch[1]))) : 5;
    const suggestedPriceSol =
      Math.round(analysis.fairValueSol * (1 - discount / 100) * 10000) / 10000;

    comps = analysis.comps;
    recommendedAction = {
      type: "list",
      assetAddress: target.asset.assetAddress,
      kind: target.asset.kind,
      assetName: target.asset.name,
      suggestedPriceSol,
      fairValueSol: analysis.fairValueSol,
      fairValueUsd: analysis.fairValueUsd,
    };

    reply =
      `${target.asset.name} has a fair value of $${analysis.fairValueUsd.toFixed(0)} ` +
      `(${analysis.fairValueSol.toFixed(3)} SOL) across ${analysis.compsCount} market comps. ` +
      `Pricing ${discount}% below fair value puts it at ${suggestedPriceSol.toFixed(3)} SOL for a quick sale. ` +
      `I've pre-filled the listing sheet—tap below to review and sign with your Solana wallet.`;
  } else if (lower.includes("watch") || lower.includes("alert") || lower.includes("notify")) {
    intent = "set_alert";
    const target = matchedAsset?.asset ?? allTracked[0];
    const pctMatch = lower.match(/(\d{1,2})\s*%/);
    const targetDiscountPct = pctMatch ? Number(pctMatch[1]) : 10;

    if (params.walletAddress) {
      await upsertWatchlistItem({
        walletAddress: params.walletAddress,
        assetAddress: target.assetAddress,
        assetName: target.name,
        targetDiscountPct,
      });
    }

    const snapshot = await getOrRefreshSnapshot(target, false);
    recommendedAction = {
      type: "inspect",
      assetAddress: target.assetAddress,
      kind: target.kind,
      assetName: target.name,
      fairValueSol: snapshot.fairValueSol,
      fairValueUsd: snapshot.fairValueUsd,
    };

    reply =
      `Done. I saved a live Supabase alert for ${target.name}. ` +
      `Current fair value is $${snapshot.fairValueUsd.toFixed(0)} (${snapshot.fairValueSol.toFixed(3)} SOL), ` +
      `and I'll flag it whenever a listing drops ${targetDiscountPct}% or more below market.`;
  } else if (
    lower.includes("deal") ||
    lower.includes("underpriced") ||
    lower.includes("below market") ||
    lower.includes("best") ||
    lower.includes("buy") ||
    lower.includes("snipe")
  ) {
    intent = "find_deals";
    const force = lower.includes("refresh") || lower.includes("fresh") || lower.includes("scrape");
    const evaluated = await evaluateMarketDeals(listings, force);

    deals = evaluated.slice(0, 4).map(({ asset, listing, analysis }) => ({
      assetAddress: asset.assetAddress,
      name: asset.name,
      kind: asset.kind,
      askSol: listing?.askSol,
      fairValueSol: analysis.fairValueSol,
      fairValueUsd: analysis.fairValueUsd,
      discountPct: analysis.discountPct,
      verdict: analysis.verdict,
      compsCount: analysis.compsCount,
      sourceEngine: analysis.sourceEngine,
    }));

    const top = evaluated[0];
    if (top) {
      comps = top.analysis.comps;
      recommendedAction = {
        type: top.listing ? "buy" : "inspect",
        assetAddress: top.asset.assetAddress,
        kind: top.asset.kind,
        assetName: top.asset.name,
        listingAddress: top.listing?.listingAddress,
        askSol: top.listing?.askSol,
        fairValueSol: top.analysis.fairValueSol,
        fairValueUsd: top.analysis.fairValueUsd,
        discountPct: top.analysis.discountPct,
      };

      if (top.listing?.askSol && top.analysis.discountPct != null) {
        const direction =
          top.analysis.discountPct >= 0
            ? `${top.analysis.discountPct}% below`
            : `${Math.abs(top.analysis.discountPct)}% above`;
        reply =
          `The strongest deal right now is ${top.asset.name}, listed at ${top.listing.askSol.toFixed(3)} SOL ` +
          `— that's ${direction} its $${top.analysis.fairValueUsd.toFixed(0)} fair value ` +
          `(${top.analysis.fairValueSol.toFixed(3)} SOL across ${top.analysis.compsCount} comps). ` +
          `Tap the card below to inspect the comps and sign atomically with your wallet.`;
      } else {
        reply =
          `I analyzed ${evaluated.length} tracked assets. Top valuation is ${top.asset.name} ` +
          `at $${top.analysis.fairValueUsd.toFixed(0)} (${top.analysis.fairValueSol.toFixed(3)} SOL). ` +
          `Tap below to view live comps or open the marketplace.`;
      }
    } else {
      reply = "I didn't find any active listings on Devnet yet. Pull to refresh or list an asset from your Portfolio.";
    }
  } else if (matchedAsset) {
    intent = "asset_valuation";
    const force = lower.includes("refresh") || lower.includes("fresh") || lower.includes("scrape");
    const snapshot = await getOrRefreshSnapshot(matchedAsset.asset, force);
    const analysis = buildDealAnalysis(snapshot, matchedAsset.listing?.askSol);

    comps = analysis.comps;
    recommendedAction = {
      type: matchedAsset.listing ? "buy" : "inspect",
      assetAddress: matchedAsset.asset.assetAddress,
      kind: matchedAsset.asset.kind,
      assetName: matchedAsset.asset.name,
      listingAddress: matchedAsset.listing?.listingAddress,
      askSol: matchedAsset.listing?.askSol,
      fairValueSol: analysis.fairValueSol,
      fairValueUsd: analysis.fairValueUsd,
      discountPct: analysis.discountPct,
    };

    reply =
      `${matchedAsset.asset.name} has a median fair value of $${analysis.fairValueUsd.toFixed(0)} ` +
      `(${analysis.fairValueSol.toFixed(3)} SOL), ranging from $${analysis.lowUsd.toFixed(0)} to $${analysis.highUsd.toFixed(0)} ` +
      `across ${analysis.compsCount} comps.` +
      (matchedAsset.listing?.askSol && analysis.discountPct != null
        ? ` The active on-chain ask is ${matchedAsset.listing.askSol.toFixed(3)} SOL, which is ${
            analysis.discountPct >= 0
              ? `${analysis.discountPct}% below market`
              : `${Math.abs(analysis.discountPct)}% above market`
          }.`
        : " Ready to open it on screen?");
  } else if (customSearchMatch && customSearchMatch[1].trim().length >= 3) {
    intent = "live_web_comp_search";
    const query = customSearchMatch[1].trim();
    const solUsd = await getSolUsdRate();
    const { comps: liveComps, usedFirecrawl } = await scrapeCompsWithFirecrawl(`${query} sold price USD`);
    comps = liveComps;

    if (liveComps.length > 0) {
      const prices = liveComps.map((c) => c.priceUsd).sort((a, b) => a - b);
      const med = prices[Math.floor(prices.length / 2)];
      const solEq = (med / solUsd).toFixed(3);
      reply =
        `Firecrawl found ${liveComps.length} live comps for "${query}". ` +
        `Median market value is $${med.toFixed(0)} (${solEq} SOL), ranging from $${prices[0].toFixed(0)} to $${prices[prices.length - 1].toFixed(0)}. ` +
        `Source links are displayed below.`;
    } else if (!usedFirecrawl) {
      reply =
        `To run live web comp searches for "${query}", add your FIRECRAWL_API_KEY in the server .env file. ` +
        `Right now I can still value any of your on-chain Devnet listings—ask me "What's the best deal right now?"`;
    } else {
      reply = `Firecrawl searched for "${query}" but didn't find clear USD price comps on those pages. Try adding the card grade or set name, like "PSA 9 Charizard VMAX".`;
    }
  } else {
    intent = "market_overview";
    const evaluated = await evaluateMarketDeals(listings, false);
    deals = evaluated.slice(0, 3).map(({ asset, listing, analysis }) => ({
      assetAddress: asset.assetAddress,
      name: asset.name,
      kind: asset.kind,
      askSol: listing?.askSol,
      fairValueSol: analysis.fairValueSol,
      fairValueUsd: analysis.fairValueUsd,
      discountPct: analysis.discountPct,
      verdict: analysis.verdict,
      compsCount: analysis.compsCount,
      sourceEngine: analysis.sourceEngine,
    }));

    reply =
      `I'm your VoxVault Voice Deal Desk, tracking ${evaluated.length} Solana collectibles with live Firecrawl market comps. ` +
      `Ask me to find underpriced deals, check comps on any card, set a Supabase alert, or prep a fair-value listing.`;
  }

  const tts = includeAudio ? await synthesizeSpeech(reply) : null;

  void logVoiceSession({
    walletAddress: params.walletAddress,
    userTranscript: text,
    agentReply: reply,
    intent,
    recommendedAction,
  });

  return {
    reply,
    intent,
    audioBase64: tts?.audioBase64,
    audioMimeType: tts?.mimeType,
    deals,
    comps,
    recommendedAction,
  };
}
