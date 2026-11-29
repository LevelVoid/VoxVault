/**
 * One-command setup script to create the AssetX Voice Deal Desk agent on ElevenLabs.
 *
 * Usage:
 *   ELEVENLABS_API_KEY=sk_... PUBLIC_API_URL=https://your-tunnel.trycloudflare.com npm --prefix server run setup-agent
 */
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const apiKey = process.env.ELEVENLABS_API_KEY;
if (!apiKey) {
  console.error("Missing ELEVENLABS_API_KEY in .env");
  process.exit(1);
}

const publicApiUrl = (process.env.PUBLIC_API_URL || "http://localhost:8787").replace(/\/$/, "");
const voiceId = process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb";

async function main() {
  const res = await fetch("https://api.elevenlabs.io/v1/convai/agents/create", {
    method: "POST",
    headers: {
      "xi-api-key": apiKey!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "AssetX Voice Deal Desk",
      conversation_config: {
        agent: {
          first_message:
            "Hey, I'm your AssetX Deal Desk. Ask me for underpriced Solana collectibles, live market comps, or tell me what you want to list.",
          language: "en",
          prompt: {
            prompt:
              "You are AssetX Deal Desk, a concise, sharp mobile voice broker for tokenized collectibles on Solana. " +
              "Use your tools to fetch live Firecrawl market comps and fair-value deal scores. " +
              "Always state prices in both USD and SOL, cite how many comps back the fair value, and keep answers under 3 sentences for mobile listening. " +
              "Never ask for private keys; always instruct the user to approve the transaction in their Solana Mobile wallet.",
            llm: "gemini-2.5-flash",
            temperature: 0.4,
            tools: [
              {
                type: "webhook",
                name: "get_underpriced_deals",
                description:
                  "Fetch active Solana listings ranked by discount below real-world Firecrawl fair value.",
                api_schema: {
                  url: `${publicApiUrl}/api/tools/deals`,
                  method: "POST",
                },
              },
              {
                type: "webhook",
                name: "search_live_comps",
                description:
                  "Run a live Firecrawl search for recent sold prices of any trading card or collectible.",
                api_schema: {
                  url: `${publicApiUrl}/api/tools/refresh-comps`,
                  method: "POST",
                  request_body_schema: {
                    type: "object",
                    properties: {
                      query: {
                        type: "string",
                        description: "Collectible name and grade, e.g. PSA 9 Charizard VMAX",
                      },
                    },
                    required: ["query"],
                  },
                },
              },
            ],
          },
        },
        tts: {
          voice_id: voiceId,
        },
      },
    }),
  });

  if (!res.ok) {
    console.error("Failed to create ElevenLabs agent:", res.status, await res.text());
    process.exit(1);
  }

  const data = (await res.json()) as { agent_id: string };
  console.log("\nCreated ElevenLabs Agent!");
  console.log("Agent ID:", data.agent_id);
  console.log(`Talk URL: https://elevenlabs.io/app/talk-to?agent_id=${data.agent_id}`);
  console.log(`Dashboard: https://elevenlabs.io/app/agents/agents/${data.agent_id}`);
  console.log("\nAdd this to your .env and app/.env:");
  console.log(`ELEVENLABS_AGENT_ID=${data.agent_id}`);
  console.log(`EXPO_PUBLIC_ELEVENLABS_AGENT_ID=${data.agent_id}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
