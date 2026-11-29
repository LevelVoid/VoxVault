import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";

let currentWebAudio: HTMLAudioElement | null = null;
let currentNativePlayer: AudioPlayer | null = null;

/**
 * Play ElevenLabs synthesized MP3 audio on both Web and native Android/iOS.
 */
export async function playVoiceAudio(
  audioBase64?: string,
  mimeType = "audio/mpeg"
): Promise<boolean> {
  if (!audioBase64) return false;

  stopVoiceAudio();

  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      const audio = new window.Audio(`data:${mimeType};base64,${audioBase64}`);
      currentWebAudio = audio;
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  try {
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    const outFile = new File(Paths.cache, `voxvault-reply-${Date.now()}.mp3`);
    outFile.write(audioBase64, { encoding: "base64" });
    const player = createAudioPlayer(outFile.uri);
    currentNativePlayer = player;
    player.play();
    return true;
  } catch (err) {
    console.warn("[voiceAudio] native playback failed:", err);
    return false;
  }
}

export function stopVoiceAudio() {
  if (currentWebAudio) {
    try {
      currentWebAudio.pause();
      currentWebAudio.currentTime = 0;
    } catch {
      // Ignore cleanup errors
    }
    currentWebAudio = null;
  }

  if (currentNativePlayer) {
    try {
      currentNativePlayer.pause();
      currentNativePlayer.remove();
    } catch {
      // Ignore cleanup errors
    }
    currentNativePlayer = null;
  }
}

/**
 * Read a recorded local audio file URI into base64 for ElevenLabs Scribe STT.
 */
export async function readRecordedFileAsBase64(uri: string): Promise<string | null> {
  try {
    const file = new File(uri);
    const b64 = await file.base64();
    return b64 || null;
  } catch (err) {
    console.warn("[voiceAudio] failed to read recording:", err);
    return null;
  }
}

export type ActiveRecording = {
  stop: () => Promise<{ audioBase64: string; mimeType: string } | null>;
};

/**
 * Start microphone recording on Web (sent to ElevenLabs Scribe STT).
 * Native Android/iOS recording is handled via `useAudioRecorder` in VoiceDeskScreen.
 */
export async function startWebMicRecording(): Promise<ActiveRecording | null> {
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
