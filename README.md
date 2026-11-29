# VoxVault

A **voice-first collectibles intelligence and trading desk** built for **Solana Mobile**.

Collectors trading tokenized graded cards (Pokémon TCG, One Piece, sports cards) on Solana often fly blind because real-world sold prices live off-chain across eBay, PriceCharting, and TCGPlayer while on-chain listings sit in isolated storefronts. **VoxVault** lets collectors speak naturally to find underpriced graded cards, scrape live off-chain market comps, set dip alerts, and execute atomic non-custodial trades on Solana Mobile.

---

## Key Features & Integrations

| Layer | Technology | What It Does |
|---|---|---|
| **On-Chain Escrow** | **Solana + Anchor + Metaplex Core** | Deployed Devnet escrow program (`EosvnRWaZrdLWoSRCwp18QFMCL99GJJFTE1cEqhFJbuA`) with Metaplex Core CPI, deterministic listing PDAs, non-blocking read-only marketplace config, and atomic native-SOL settlement. |
| **Mobile Client** | **Solana Mobile (Expo + MWA)** | Native Android / Seeker app using `@wallet-ui/react-native-web3js` + Mobile Wallet Adapter for non-custodial signing, plus a Holo-Arena gaming/TCG dark UI. |
| **Market Truth Engine** | **Firecrawl** | Searches and scrapes live off-chain collectible pricing pages (`/v1/search` with markdown extraction) to compute median Fair Value (USD & SOL), Low–High bands, `% BELOW MKT` deal verdicts, and Quick-Sell / Fair / Premium listing presets. |
| **Voice Deal Desk** | **ElevenLabs** | Native Android mic capture (`expo-audio`) → **ElevenLabs Scribe STT** → Deal Desk agent reasoning → **ElevenLabs Flash v2.5 TTS** spoken replies on device, plus webhook tools and setup script for full-duplex ElevenLabs Conversational AI Agents. |
| **Data & Realtime Alerts** | **Supabase** | Postgres + Realtime storing `tracked_assets`, cached Firecrawl `price_snapshots`, user `watchlists` (dip alerts), and `voice_sessions` powering the live Activity intelligence stream. |

---

## Repository Layout

```text
programs/rwa_exchange   Anchor program: marketplace config, Metaplex Core escrow, atomic SOL settlement
server/                 Express + TypeScript Deal Desk API (Firecrawl, ElevenLabs, Supabase)
supabase/schema.sql     Postgres schema, RLS policies, and Realtime publication
app/                    Expo React Native (Android / Solana Mobile + Web) client
tests/                  33 Anchor integration tests
scripts/                Devnet asset seeding & listing scripts
```

- **Solana Devnet Program ID:** `EosvnRWaZrdLWoSRCwp18QFMCL99GJJFTE1cEqhFJbuA`
- **Metaplex Core Program (Devnet):** `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d`

---

## Quick Start

### 1. Set up Supabase
Run [supabase/schema.sql](supabase/schema.sql) in your Supabase project's **SQL Editor** to create `tracked_assets`, `price_snapshots`, `watchlists`, and `voice_sessions` with Realtime enabled.

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (root, for `server/`) and `app/.env` (for Expo):

```env
# Root .env (server)
PORT=8787
FIRECRAWL_API_KEY=fc-...
ELEVENLABS_API_KEY=sk_...
ELEVENLABS_VOICE_ID=JBFqnCBsd6RMkjVDRZzb
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
```

```env
# app/.env (Expo client)
EXPO_PUBLIC_API_URL=http://localhost:8787
EXPO_PUBLIC_RPC_URL=https://api.devnet.solana.com
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
```

### 3. Install & Start the Deal Desk Server
```bash
npm --prefix server install
npm --prefix server run dev
```
Verify integrations at `http://localhost:8787/api/health`.

### 4. Run the Mobile / Web App
```bash
npm --prefix app install

# Web
cd app && npx expo start --web

# Android / Solana Mobile (USB connected)
adb reverse tcp:8081 tcp:8081
adb reverse tcp:8787 tcp:8787
cd app && npx expo run:android
```

### 5. Optional: Provision Full-Duplex ElevenLabs Agent
```bash
PUBLIC_API_URL=https://your-public-tunnel-url npm --prefix server run setup-agent
```

---

## Hackathon Disclosure
The underlying Anchor escrow contract (`programs/rwa_exchange`) and initial Expo + Mobile Wallet Adapter scaffold existed from a previous project. The **VoxVault** pivot—including the Firecrawl live comps valuation engine, Supabase Realtime schema/watchlists/activity feed, ElevenLabs native Android voice capture & TTS Deal Desk, and the full Holo-Arena mobile UI redesign—was built during this hackathon.

> **Devnet Notice:** All on-chain settlements run on Solana Devnet. Do not send mainnet SOL to Devnet addresses.
