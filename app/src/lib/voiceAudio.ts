import { Platform } from "react-native";

let currentAudio: HTMLAudioElement | null = null;

/**
 * Play ElevenLabs synthesized MP3 audio returned from the Deal Desk backend.
 */
export async function playVoiceAudio(
  audioBase64?: string,
  mimeType = "audio/mpeg"
): Promise<boolean> {
  if (!audioBase64) return false;

  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      stopVoiceAudio();
      const audio = new window.Audio(`data:${mimeType};base64,${audioBase64}`);
      currentAudio = audio;
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function stopVoiceAudio() {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // Ignore cleanup errors
    }
    currentAudio = null;
  }
}

export type ActiveRecording = {
  stop: () => Promise<{ audioBase64: string; mimeType: string } | null>;
};

/**
 * Start microphone recording on Web (sent to ElevenLabs Scribe STT).
 * Returns null if microphone recording is unsupported on the current runtime.
 */
export async function startMicRecording(): Promise<ActiveRecording | null> {
  if (
    Platform.OS !== "web" ||
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === "undefined"
  ) {
    return null;
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported("audio/webm")
    ? "audio/webm"
    : "audio/mp4";
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start();

  return {
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: mimeType });
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = typeof reader.result === "string" ? reader.result : "";
            const base64 = result.includes(",") ? result.split(",")[1] : "";
            resolve(base64 ? { audioBase64: base64, mimeType } : null);
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        };
        recorder.stop();
      }),
  };
}
