const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";
const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"; // George — crisp, clear deal-desk voice

export function isElevenLabsConfigured(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY);
}

/**
 * Synthesize low-latency speech using ElevenLabs Flash v2.5.
 * Returns base64 MP3 or undefined when ELEVENLABS_API_KEY is not configured.
 */
export async function synthesizeSpeech(
  text: string
): Promise<{ audioBase64: string; mimeType: string } | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey || !text.trim()) return null;

  const voiceId = process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID;

  try {
    const res = await fetch(
      `${ELEVENLABS_BASE}/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: text.slice(0, 1200),
          model_id: "eleven_flash_v2_5",
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.78,
          },
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[elevenlabs] TTS failed (${res.status}): ${errText.slice(0, 200)}`);
      return null;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    return {
      audioBase64: buf.toString("base64"),
      mimeType: "audio/mpeg",
    };
  } catch (err) {
    console.warn("[elevenlabs] TTS error:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Transcribe base64 audio using ElevenLabs Scribe v2.
 */
export async function transcribeAudioBase64(
  audioBase64: string,
  mimeType = "audio/m4a"
): Promise<string | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey || !audioBase64) return null;

  try {
    const bytes = Buffer.from(audioBase64, "base64");
    const ext = mimeType.includes("wav")
      ? "wav"
      : mimeType.includes("webm")
        ? "webm"
        : mimeType.includes("mp3")
          ? "mp3"
          : "m4a";

    const form = new FormData();
    form.append("model_id", "scribe_v1");
    form.append(
      "file",
      new Blob([bytes], { type: mimeType }),
      `voice-query.${ext}`
    );

    const res = await fetch(`${ELEVENLABS_BASE}/speech-to-text`, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
      },
      body: form,
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[elevenlabs] STT failed (${res.status}): ${errText.slice(0, 200)}`);
      return null;
    }

    const json = (await res.json()) as { text?: string };
    return json.text?.trim() || null;
  } catch (err) {
    console.warn("[elevenlabs] STT error:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Request a signed WebSocket URL for an ElevenLabs Conversational AI Agent.
 */
export async function getSignedAgentUrl(agentId?: string): Promise<string | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const targetAgent = agentId || process.env.ELEVENLABS_AGENT_ID;
  if (!apiKey || !targetAgent) return null;

  try {
    const res = await fetch(
      `${ELEVENLABS_BASE}/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(targetAgent)}`,
      {
        headers: { "xi-api-key": apiKey },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { signed_url?: string };
    return json.signed_url ?? null;
  } catch {
    return null;
  }
}
