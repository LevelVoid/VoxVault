import { Platform } from "react-native";

type ExpoAudioModule = typeof import("expo-audio");
type ExpoFileSystemModule = typeof import("expo-file-system");

function getExpoAudio(): ExpoAudioModule | null {
  if (Platform.OS === "web") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-audio") as ExpoAudioModule;
  } catch {
    return null;
  }
}

function getExpoFileSystem(): ExpoFileSystemModule | null {
  if (Platform.OS === "web") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-file-system") as ExpoFileSystemModule;
  } catch {
    return null;
  }
}

let currentWebAudio: HTMLAudioElement | null = null;
let currentNativePlayer: { pause: () => void; remove: () => void } | null = null;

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

  const audioMod = getExpoAudio();
  const fsMod = getExpoFileSystem();
  if (!audioMod || !fsMod) return false;

  try {
    await audioMod.setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    const outFile = new fsMod.File(
      fsMod.Paths.cache,
      `voxvault-reply-${Date.now()}.mp3`
    );
    outFile.write(audioBase64, { encoding: "base64" });
    const player = audioMod.createAudioPlayer(outFile.uri);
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

export type ActiveRecording = {
  stop: () => Promise<{ audioBase64: string; mimeType: string } | null>;
};

/**
 * Start microphone recording on Web (MediaRecorder) or Native Android/iOS (expo-audio).
 * Never crashes at import time if the native module isn't linked in the current APK yet.
 */
export async function startMicRecording(): Promise<ActiveRecording> {
  if (Platform.OS === "web") {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      throw new Error("Browser microphone is not available.");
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

  // Native Android / iOS via expo-audio + expo-file-system
  const audioMod = getExpoAudio();
  const fsMod = getExpoFileSystem();
  if (!audioMod || !fsMod) {
    throw new Error(
      "Native ExpoAudio module is not in this APK yet. Rebuild once with `cd app && npx expo run:android`."
    );
  }

  stopVoiceAudio();
  const perm = await audioMod.requestRecordingPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Microphone permission is required to talk to VoxVault.");
  }

  await audioMod.setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
  });

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nativeAudioModule = require("expo-audio/build/AudioModule").default;
  const recorder = new nativeAudioModule.AudioRecorder(
    audioMod.RecordingPresets.HIGH_QUALITY
  );

  await recorder.prepareToRecordAsync();
  recorder.record();

  return {
    stop: async () => {
      try {
        await recorder.stop();
        await audioMod.setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        const uri: string | null = recorder.uri ?? null;
        if (!uri) return null;
        const file = new fsMod.File(uri);
        const audioBase64 = await file.base64();
        return audioBase64 ? { audioBase64, mimeType: "audio/m4a" } : null;
      } catch (err) {
        console.warn("[voiceAudio] native stop failed:", err);
        return null;
      }
    },
  };
}
