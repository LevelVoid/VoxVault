import "dotenv/config";
import cors from "cors";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

import {
  buildDealAnalysis,
  getOrRefreshSnapshot,
  getSolUsdRate,
  isFirecrawlConfigured,
  scrapeCompsWithFirecrawl,
} from "./firecrawl.js";
import {
  getSignedAgentUrl,
  isElevenLabsConfigured,
  transcribeAudioBase64,
} from "./elevenlabs.js";
import {
  DEFAULT_TRACKED_ASSETS,
  ensureTrackedAsset,
  getTrackedAsset,
  isSupabaseConfigured,
  listRecentActivity,
  listTrackedAssets,
  listWatchlist,
  upsertWatchlistItem,
} from "./supabase.js";
import {
  evaluateMarketDeals,
  handleVoiceTurn,
  type LiveListingContext,
} from "./dealDesk.js";
import type { AssetKind } from "./types.js";

// Also load root ../.env if present
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const app = express();
app.use(cors());
app.use(express.json({ limit: "12mb" }));

// ---- Health & integration status ----
app.get("/api/health", async (_req, res) => {
  const solUsd = await getSolUsdRate();
  res.json({
    ok: true,
    service: "assetx-deal-desk",
    solUsdRate: solUsd,
    integrations: {
      firecrawl: isFirecrawlConfigured(),
      elevenlabs: isElevenLabsConfigured(),
      supabase: isSupabaseConfigured(),
      elevenlabsAgentId: Boolean(process.env.ELEVENLABS_AGENT_ID),
    },
  });
});

// ---- Valuation & Firecrawl Comps ----

// Full curated collectibles catalog with live Firecrawl fair-value comps
app.get("/api/market/catalog", async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";
    const items = await Promise.all(
      DEFAULT_TRACKED_ASSETS.map(async (asset) => {
        const snapshot = await getOrRefreshSnapshot(asset, forceRefresh);
        const analysis = buildDealAnalysis(snapshot, asset.askSol);
        return {
          asset,
          askSol: asset.askSol,
          analysis,
        };
      })
    );
    items.sort((a, b) => (b.analysis.discountPct ?? -999) - (a.analysis.discountPct ?? -999));
    res.json({
      solUsdRate: items[0]?.analysis.solUsdRate ?? (await getSolUsdRate()),
      items,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to load catalog",
    });
  }
});

// Live VoxVault Intelligence Activity Feed (Firecrawl scans, Voice Desk turns, Watchlist alerts)
app.get("/api/activity", async (_req, res) => {
  try {
    const items = await listRecentActivity(25);
    res.json({ items });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to load activity",
    });
  }
});

// Batch evaluate active listings (used by MarketplaceScreen)
app.post("/api/market/evaluate", async (req, res) => {
  try {
    const listings = (req.body?.listings ?? []) as LiveListingContext[];
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const evaluated = await evaluateMarketDeals(listings, forceRefresh);

    const byAsset: Record<string, ReturnType<typeof buildDealAnalysis>> = {};
    for (const item of evaluated) {
      byAsset[item.asset.assetAddress] = item.analysis;
    }

    res.json({
      solUsdRate: evaluated[0]?.analysis.solUsdRate ?? (await getSolUsdRate()),
      valuations: byAsset,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to evaluate market listings",
    });
  }
});

// Get or refresh Firecrawl comps for a single asset (used by AssetDetail & ListAsset)
app.post("/api/market/comps/:assetAddress", async (req, res) => {
  try {
    const { assetAddress } = req.params;
    const { name, kind, askSol, searchQuery, forceRefresh } = req.body ?? {};

    let asset = await getTrackedAsset(assetAddress);
    if (!asset) {
      asset = await ensureTrackedAsset({
        assetAddress,
        kind: (kind as AssetKind) || "collectible",
        name: name || assetAddress.slice(0, 8),
        category: kind === "ticket" ? "Event Pass" : "Collectible",
        searchQuery: searchQuery || `${name || assetAddress} market price USD`,
      });
    } else if (searchQuery && searchQuery !== asset.searchQuery) {
      asset = await ensureTrackedAsset({ ...asset, searchQuery });
    }

    const snapshot = await getOrRefreshSnapshot(asset, Boolean(forceRefresh));
    const analysis = buildDealAnalysis(
      snapshot,
      typeof askSol === "number" ? askSol : undefined
    );
    res.json({ asset, analysis });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to fetch comps",
    });
  }
});

// Ad-hoc Firecrawl search for any real-world collectible
app.post("/api/market/search", async (req, res) => {
  try {
    const query = String(req.body?.query || "").trim();
    if (!query) {
      res.status(400).json({ error: "query is required" });
      return;
    }
    const solUsdRate = await getSolUsdRate();
    const result = await scrapeCompsWithFirecrawl(`${query} sold price USD`);
    res.json({
      query,
      solUsdRate,
      sourceEngine: result.usedFirecrawl ? "firecrawl" : "baseline_cache",
      comps: result.comps,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Search failed",
    });
  }
});

// ---- Supabase Watchlist ----
app.get("/api/watchlist/:walletAddress", async (req, res) => {
  try {
    const items = await listWatchlist(req.params.walletAddress);
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Watchlist error" });
  }
});

app.post("/api/watchlist", async (req, res) => {
  try {
    const { walletAddress, assetAddress, assetName, targetDiscountPct, maxPriceSol } =
      req.body ?? {};
    if (!walletAddress || !assetAddress || !assetName) {
      res.status(400).json({ error: "walletAddress, assetAddress, and assetName are required" });
      return;
    }
    const item = await upsertWatchlistItem({
      walletAddress,
      assetAddress,
      assetName,
      targetDiscountPct: typeof targetDiscountPct === "number" ? targetDiscountPct : 10,
      maxPriceSol: typeof maxPriceSol === "number" ? maxPriceSol : null,
    });
    res.json({ item });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Watchlist save failed" });
  }
});

// ---- ElevenLabs Voice Deal Desk ----

// Signed WebSocket URL for ElevenLabs Conversational AI Agent (if configured)
app.get("/api/voice/session", async (req, res) => {
  const agentId =
    (typeof req.query.agentId === "string" && req.query.agentId) ||
    process.env.ELEVENLABS_AGENT_ID;
  const signedUrl = await getSignedAgentUrl(agentId);
  res.json({
    configured: Boolean(signedUrl),
    agentId: agentId || null,
    signedUrl,
  });
});

// Turn-by-turn conversational endpoint (supports audio base64 via ElevenLabs Scribe OR text + ElevenLabs TTS reply)
app.post("/api/voice/turn", async (req, res) => {
  try {
    const {
      transcript,
      audioBase64,
      audioMimeType,
      walletAddress,
      listings,
      ownedAssets,
      includeAudio,
    } = req.body ?? {};

    let resolvedTranscript = typeof transcript === "string" ? transcript.trim() : "";
    if (!resolvedTranscript && typeof audioBase64 === "string" && audioBase64.length > 0) {
      const transcribed = await transcribeAudioBase64(audioBase64, audioMimeType);
      if (!transcribed) {
        res.status(400).json({
          error:
            "Could not transcribe audio. Ensure ELEVENLABS_API_KEY is set or type your question.",
        });
        return;
      }
      resolvedTranscript = transcribed;
    }

    if (!resolvedTranscript) {
      res.status(400).json({ error: "transcript or audioBase64 is required" });
      return;
    }

    const response = await handleVoiceTurn({
      transcript: resolvedTranscript,
      walletAddress,
      listings,
      ownedAssets,
      includeAudio,
    });

    res.json({
      userTranscript: resolvedTranscript,
      ...response,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Voice turn failed",
    });
  }
});

// ---- ElevenLabs Agent Webhook Tools (called directly by ElevenLabs Conversational AI) ----
app.post("/api/tools/deals", async (_req, res) => {
  try {
    const tracked = await listTrackedAssets();
    const evaluated = await evaluateMarketDeals(
      tracked.map((a) => ({
        assetAddress: a.assetAddress,
        kind: a.kind,
        name: a.name,
        askSol: 0.25,
      }))
    );
    res.json({
      deals: evaluated.map(({ asset, listing, analysis }) => ({
        name: asset.name,
        assetAddress: asset.assetAddress,
        askSol: listing?.askSol,
        fairValueUsd: analysis.fairValueUsd,
        fairValueSol: analysis.fairValueSol,
        discountPct: analysis.discountPct,
        verdict: analysis.verdict,
        compsCount: analysis.compsCount,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Tool error" });
  }
});

app.post("/api/tools/refresh-comps", async (req, res) => {
  try {
    const query = String(req.body?.query || "").trim();
    if (!query) {
      res.status(400).json({ error: "query is required" });
      return;
    }
    const solUsdRate = await getSolUsdRate();
    const result = await scrapeCompsWithFirecrawl(`${query} sold price USD`);
    res.json({
      query,
      solUsdRate,
      compsCount: result.comps.length,
      comps: result.comps,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Tool error" });
  }
});

const port = Number(process.env.PORT || 8787);
app.listen(port, "0.0.0.0", () => {
  console.log(`[assetx-server] listening on http://0.0.0.0:${port}`);
  console.log(
    `[assetx-server] integrations -> firecrawl:${isFirecrawlConfigured()} elevenlabs:${isElevenLabsConfigured()} supabase:${isSupabaseConfigured()}`
  );
});
