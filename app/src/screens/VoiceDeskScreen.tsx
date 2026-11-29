import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { Screen } from "../components/Screen";
import { SectionHeader } from "../components/SectionHeader";
import { WalletButton } from "../components/WalletButton";
import { ELEVENLABS_AGENT_ID } from "../config";
import {
  fetchMarketCatalog,
  fetchServerHealth,
  sendVoiceTurn,
  type CatalogEntry,
  type HealthStatus,
  type MarketComp,
  type RecommendedAction,
  type VoiceDealCard,
} from "../lib/intelligence";
import {
  fetchActiveListings,
  fetchOwnedAssets,
  resolveListing,
} from "../lib/marketplace";
import type { AssetSummary } from "../lib/types";
import {
  playVoiceAudio,
  readRecordedFileAsBase64,
  startWebMicRecording,
  stopVoiceAudio,
  type ActiveRecording,
} from "../lib/voiceAudio";
import type { RootStackParamList, TabParamList } from "../navigation/types";
import { colors, gradients, radius, shadows, spacing, typography } from "../theme";
import { useAppWallet } from "../wallet/context";

type NavProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, "VoiceDesk">,
  NativeStackNavigationProp<RootStackParamList>
>;

type ChatTurn = {
  id: string;
  role: "user" | "agent";
  text: string;
  intent?: string;
  audioBase64?: string;
  audioMimeType?: string;
  deals?: VoiceDealCard[];
  comps?: MarketComp[];
  recommendedAction?: RecommendedAction;
};

const QUICK_PROMPTS = [
  { label: "Best deals below market", prompt: "What's the best deal below market right now?" },
  { label: "Charizard VMAX comps", prompt: "Check live comps for Charizard VMAX" },
  { label: "Alert 15% Messi dip", prompt: "Alert me on 15% dips for Lionel Messi Prizm" },
  { label: "Pikachu Van Gogh price", prompt: "Check price of Pikachu Van Gogh PSA 9" },
];

export function VoiceDeskScreen() {
  const navigation = useNavigation<NavProp>();
  const { program, publicKey } = useAppWallet();

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [spotlight, setSpotlight] = useState<CatalogEntry[]>([]);
  const [listings, setListings] = useState<AssetSummary[]>([]);
  const [owned, setOwned] = useState<AssetSummary[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRecordingRef = useRef<ActiveRecording | null>(null);
  const nativeRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "agent",
      text:
        "Welcome to VoxVault. Tap the mic or pick a quick command — I'll scan live Firecrawl sold comps, score graded collectibles against market value, and prep 1-tap Solana trades.",
    },
  ]);

  const loadContext = useCallback(async () => {
    const [h, catalogRes, activeRecords] = await Promise.all([
      fetchServerHealth(),
      fetchMarketCatalog(false).catch(() => null),
      fetchActiveListings(program).catch(() => []),
    ]);
    setHealth(h);
    if (catalogRes?.items) {
      setSpotlight(catalogRes.items.slice(0, 2));
    }

    const resolved = await Promise.all(
      activeRecords.map((r) =>
        resolveListing(program, r.publicKey, r.account).catch(() => null)
      )
    );
    setListings(resolved.filter((x): x is AssetSummary => Boolean(x)));

    if (publicKey) {
      const assets = await fetchOwnedAssets(program, publicKey).catch(() => []);
      setOwned(assets);
    } else {
      setOwned([]);
    }
  }, [program, publicKey]);

  useFocusEffect(
    useCallback(() => {
      void loadContext();
      return () => stopVoiceAudio();
    }, [loadContext])
  );

  useEffect(() => () => stopVoiceAudio(), []);

  const submitTurn = useCallback(
    async (payload: {
      transcript?: string;
      audioBase64?: string;
      audioMimeType?: string;
    }) => {
      setBusy(true);
      setError(null);

      const optimisticId = `u-${Date.now()}`;
      if (payload.transcript) {
        setTurns((prev) => [
          ...prev,
          { id: optimisticId, role: "user", text: payload.transcript! },
        ]);
      }

      try {
        const result = await sendVoiceTurn({
          ...payload,
          walletAddress: publicKey?.toBase58(),
          listings,
          ownedAssets: owned,
          includeAudio: true,
        });

        setTurns((prev) => {
          const next = payload.transcript
            ? prev
            : [
                ...prev,
                {
                  id: optimisticId,
                  role: "user" as const,
                  text: result.userTranscript,
                },
              ];
          return [
            ...next,
            {
              id: `a-${Date.now()}`,
              role: "agent",
              text: result.reply,
              intent: result.intent,
              audioBase64: result.audioBase64,
              audioMimeType: result.audioMimeType,
              deals: result.deals,
              comps: result.comps,
              recommendedAction: result.recommendedAction,
            },
          ];
        });

        if (result.audioBase64) {
          void playVoiceAudio(result.audioBase64, result.audioMimeType);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not reach VoxVault server. Start it with: npm --prefix server run dev"
        );
      } finally {
        setBusy(false);
      }
    },
    [publicKey, listings, owned]
  );

  const onMicPress = async () => {
    setError(null);

    // ---- Web microphone capture ----
    if (Platform.OS === "web") {
      if (recording && activeRecordingRef.current) {
        setRecording(false);
        const captured = await activeRecordingRef.current.stop();
        activeRecordingRef.current = null;
        if (captured) {
          await submitTurn({
            audioBase64: captured.audioBase64,
            audioMimeType: captured.mimeType,
          });
        }
        return;
      }

      try {
        const rec = await startWebMicRecording();
        if (!rec) {
          setError("Browser microphone is not available.");
          return;
        }
        activeRecordingRef.current = rec;
        setRecording(true);
      } catch {
        setError("Microphone permission was denied.");
      }
      return;
    }

    // ---- Native Android / iOS microphone capture (expo-audio -> ElevenLabs Scribe STT) ----
    if (recording) {
      setRecording(false);
      try {
        await nativeRecorder.stop();
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        const uri = nativeRecorder.uri;
        if (!uri) {
          setError("No audio was captured. Try speaking for a couple seconds.");
          return;
        }
        const audioBase64 = await readRecordedFileAsBase64(uri);
        if (!audioBase64) {
          setError("Could not read recorded audio file.");
          return;
        }
        await submitTurn({
          audioBase64,
          audioMimeType: "audio/m4a",
        });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to finish voice recording."
        );
      }
      return;
    }

    try {
      stopVoiceAudio();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError("Microphone permission is required to talk to VoxVault.");
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await nativeRecorder.prepareToRecordAsync();
      nativeRecorder.record();
      setRecording(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start microphone. Rebuild the Android dev client once (`npx expo run:android`) to link expo-audio."
      );
    }
  };

  const executeRecommendedAction = (action: RecommendedAction) => {
    if (action.type === "list") {
      navigation.navigate("ListAsset", {
        asset: action.assetAddress,
        kind: action.kind,
        name: action.assetName,
        suggestedPriceSol: action.suggestedPriceSol.toFixed(4),
      });
      return;
    }
    navigation.navigate("AssetDetail", {
      asset: action.assetAddress,
      kind: action.kind,
      listing: action.type === "buy" ? action.listingAddress : undefined,
    });
  };

  const handleSendText = () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput("");
    void submitTurn({ transcript: trimmed });
  };

  return (
    <Screen contentStyle={styles.content}>
      {/* Brand Header */}
      <View style={styles.brandBar}>
        <View style={styles.brandLeft}>
          <LinearGradient
            colors={gradients.goldAction}
            style={styles.logoMark}
          >
            <Icon name="sparkles" size={18} color={colors.accentText} strokeWidth={2.4} />
          </LinearGradient>
          <View>
            <Text style={styles.brandTitle}>VoxVault</Text>
            <Text style={styles.brandSub}>TCG & Sports Collectibles Desk</Text>
          </View>
        </View>
        <WalletButton />
      </View>

      {/* Engine Status Strip */}
      <View style={styles.statusStrip}>
        <Badge
          label={health?.integrations.elevenlabs ? "ELEVENLABS LIVE" : "ELEVENLABS"}
          tone={health?.integrations.elevenlabs ? "success" : "muted"}
        />
        <Badge
          label={health?.integrations.firecrawl ? "FIRECRAWL LIVE" : "FIRECRAWL"}
          tone={health?.integrations.firecrawl ? "cyan" : "muted"}
        />
        <Badge
          label={health?.integrations.supabase ? "SUPABASE SYNC" : "SUPABASE"}
          tone={health?.integrations.supabase ? "collectible" : "muted"}
        />
      </View>

      {/* Section 1: Voice Deal Desk Hero */}
      <View style={styles.section}>
        <SectionHeader
          icon="mic"
          iconColor={colors.violet}
          title="Voice Deal Desk"
          subtitle="Speak naturally to find deals, check comps, or price cards"
        />

        <LinearGradient colors={gradients.heroCard} style={styles.heroCard}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onMicPress()}
            disabled={busy}
            style={({ pressed }) => [styles.orbPress, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={recording ? gradients.voiceOrbActive : gradients.voiceOrb}
              style={styles.orbCircle}
            >
              <Icon
                name={recording ? "stop" : "mic"}
                size={28}
                color="#FFFFFF"
                strokeWidth={2.2}
              />
            </LinearGradient>
            <View style={styles.orbCopy}>
              <Text style={styles.orbTitle}>
                {recording
                  ? "Listening… Tap to send"
                  : busy
                    ? "Scanning comps & speaking…"
                    : "Tap to Speak"}
              </Text>
              <Text style={styles.orbHint}>
                Powered by ElevenLabs Voice + Firecrawl Market Comps
              </Text>
            </View>
          </Pressable>

          {ELEVENLABS_AGENT_ID ? (
            <Pressable
              onPress={() =>
                void Linking.openURL(
                  `https://elevenlabs.io/app/talk-to?agent_id=${ELEVENLABS_AGENT_ID}`
                )
              }
              style={styles.liveAgentBtn}
            >
              <Icon name="zap" size={14} color={colors.accent} />
              <Text style={styles.liveAgentText}>Launch Live ElevenLabs Agent</Text>
              <Icon name="external" size={13} color={colors.accent} />
            </Pressable>
          ) : null}

          <View style={styles.quickGrid}>
            {QUICK_PROMPTS.map((item) => (
              <Pressable
                key={item.label}
                disabled={busy}
                onPress={() => void submitTurn({ transcript: item.prompt })}
                style={({ pressed }) => [
                  styles.quickChip,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="sparkles" size={12} color={colors.accent} />
                <Text style={styles.quickChipText} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </LinearGradient>
      </View>

      {error ? <Banner kind="error" message={error} onDismiss={() => setError(null)} /> : null}

      {/* Section 2: Live Deal Spotlight */}
      {spotlight.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            icon="flame"
            iconColor={colors.success}
            title="Live Deal Spotlight"
            subtitle="Graded cards trading below Firecrawl fair value"
            actionLabel="All Market"
            onAction={() => navigation.navigate("Marketplace")}
          />

          <View style={styles.spotlightList}>
            {spotlight.map(({ asset, askSol, analysis }) => (
              <Pressable
                key={asset.assetAddress}
                onPress={() => navigation.navigate("Marketplace")}
                style={styles.spotlightCard}
              >
                <View style={styles.spotlightTop}>
                  <Badge label={asset.category.toUpperCase()} tone="collectible" />
                  {analysis.discountPct != null ? (
                    <Badge
                      label={
                        analysis.discountPct >= 7
                          ? `${analysis.discountPct}% BELOW MKT`
                          : analysis.discountPct <= -7
                            ? `${Math.abs(analysis.discountPct)}% ABOVE`
                            : "FAIR VALUE"
                      }
                      tone={
                        analysis.verdict === "UNDERPRICED"
                          ? "success"
                          : analysis.verdict === "OVERPRICED"
                            ? "danger"
                            : "muted"
                      }
                    />
                  ) : null}
                </View>

                <Text style={styles.spotlightName} numberOfLines={1}>
                  {asset.name}
                </Text>

                <View style={styles.spotlightPrices}>
                  <Text style={styles.spotlightAsk}>
                    {askSol != null ? `${askSol.toFixed(2)} SOL` : "—"}
                  </Text>
                  <Text style={styles.spotlightFair}>
                    Fair ${analysis.fairValueUsd.toFixed(0)} · {analysis.compsCount} comps
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Section 3: Conversation & Trade Cards */}
      <View style={styles.section}>
        <SectionHeader
          icon="volume"
          iconColor={colors.cyan}
          title="Desk Conversation"
          subtitle="Voice replies paired with verified comps & signing cards"
        />

        <View style={styles.feed}>
          {turns.map((turn) => (
            <View
              key={turn.id}
              style={[
                styles.bubble,
                turn.role === "user" ? styles.userBubble : styles.agentBubble,
              ]}
            >
              <View style={styles.bubbleHeader}>
                <Text style={styles.bubbleRole}>
                  {turn.role === "user" ? "YOU" : "VOXVAULT DESK"}
                </Text>
                {turn.audioBase64 ? (
                  <Pressable
                    onPress={() =>
                      void playVoiceAudio(turn.audioBase64, turn.audioMimeType)
                    }
                    style={styles.replayBtn}
                  >
                    <Icon name="volume" size={13} color={colors.accent} />
                    <Text style={styles.replayText}>Replay</Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={styles.bubbleText}>{turn.text}</Text>

              {turn.deals && turn.deals.length > 0 ? (
                <View style={styles.dealsBox}>
                  {turn.deals.map((deal) => (
                    <Pressable
                      key={deal.assetAddress}
                      onPress={() => navigation.navigate("Marketplace")}
                      style={styles.dealRow}
                    >
                      <View style={styles.dealLeft}>
                        <Text style={styles.dealName} numberOfLines={1}>
                          {deal.name}
                        </Text>
                        <Text style={styles.dealSub}>
                          Fair ${deal.fairValueUsd.toFixed(0)} ({deal.fairValueSol.toFixed(3)} SOL)
                        </Text>
                      </View>
                      <View style={styles.dealRight}>
                        {deal.askSol != null ? (
                          <Text style={styles.dealAsk}>
                            {deal.askSol.toFixed(2)} SOL
                          </Text>
                        ) : null}
                        {deal.discountPct != null ? (
                          <Badge
                            label={
                              deal.discountPct >= 0
                                ? `${deal.discountPct}% BELOW`
                                : `${Math.abs(deal.discountPct)}% ABOVE`
                            }
                            tone={
                              deal.verdict === "UNDERPRICED"
                                ? "success"
                                : deal.verdict === "OVERPRICED"
                                  ? "danger"
                                  : "muted"
                            }
                          />
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {turn.comps && turn.comps.length > 0 ? (
                <View style={styles.compsBox}>
                  <Text style={styles.compsTitle}>VERIFIED MARKET COMPS</Text>
                  {turn.comps.slice(0, 3).map((comp, idx) => (
                    <Pressable
                      key={`${comp.url}-${idx}`}
                      onPress={() => void Linking.openURL(comp.url)}
                      style={styles.compRow}
                    >
                      <Text style={styles.compLabel} numberOfLines={1}>
                        {comp.source} · {comp.title}
                      </Text>
                      <View style={styles.compRight}>
                        <Text style={styles.compPrice}>${comp.priceUsd.toFixed(0)}</Text>
                        <Icon name="external" size={12} color={colors.accent} />
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {turn.recommendedAction ? (
                <View style={styles.actionWrap}>
                  <Button
                    title={
                      turn.recommendedAction.type === "buy"
                        ? `Review & Sign Buy (${turn.recommendedAction.askSol?.toFixed(2) ?? ""} SOL)`
                        : turn.recommendedAction.type === "list"
                          ? `Open Pre-Filled Listing (${turn.recommendedAction.suggestedPriceSol.toFixed(3)} SOL)`
                          : `Inspect ${turn.recommendedAction.assetName}`
                    }
                    onPress={() =>
                      executeRecommendedAction(turn.recommendedAction!)
                    }
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </View>

      {/* Ask by Text Composer */}
      <View style={styles.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about Charizard, Messi, deals, or dip alerts..."
          placeholderTextColor={colors.faint}
          style={styles.input}
          onSubmitEditing={handleSendText}
          returnKeyType="send"
        />
        <Pressable
          onPress={handleSendText}
          disabled={busy || !input.trim()}
          style={[styles.sendBtn, (busy || !input.trim()) && styles.disabled]}
        >
          <Icon name="send" size={18} color={colors.accentText} strokeWidth={2.3} />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  brandBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
  },
  brandLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    flex: 1,
  },
  logoMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitle: {
    ...typography.title,
    color: colors.text,
  },
  brandSub: {
    ...typography.small,
    color: colors.muted,
    fontSize: 11,
  },
  statusStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
  },
  section: {
    gap: spacing.md,
  },
  heroCard: {
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: "rgba(139, 92, 246, 0.35)",
    gap: spacing.md,
    ...shadows.card,
  },
  orbPress: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  orbCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.glow,
  },
  orbCopy: {
    flex: 1,
    gap: 3,
  },
  orbTitle: {
    ...typography.heading,
    fontSize: 17,
    color: colors.text,
  },
  orbHint: {
    ...typography.small,
    color: colors.muted,
  },
  liveAgentBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: "rgba(255, 203, 50, 0.35)",
  },
  liveAgentText: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
  },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickChipText: {
    ...typography.small,
    color: colors.text,
    fontWeight: "600",
  },
  spotlightList: {
    gap: spacing.sm + 2,
  },
  spotlightCard: {
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "rgba(34, 197, 94, 0.3)",
    gap: spacing.sm,
    ...shadows.card,
  },
  spotlightTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.xs,
  },
  spotlightName: {
    ...typography.heading,
    color: colors.text,
  },
  spotlightPrices: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  spotlightAsk: {
    ...typography.heading,
    color: colors.accent,
  },
  spotlightFair: {
    ...typography.small,
    color: colors.muted,
  },
  feed: {
    gap: spacing.md,
  },
  bubble: {
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.sm,
  },
  userBubble: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.borderStrong,
    marginLeft: spacing.lg,
  },
  agentBubble: {
    backgroundColor: colors.surface,
    borderColor: "rgba(34, 211, 238, 0.35)",
  },
  bubbleHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  bubbleRole: {
    ...typography.label,
    fontSize: 10,
    color: colors.cyan,
  },
  replayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  replayText: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  bubbleText: {
    ...typography.body,
    color: colors.text,
    lineHeight: 21,
  },
  dealsBox: {
    gap: spacing.xs + 2,
    marginTop: spacing.xs,
  },
  dealRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  dealLeft: {
    flex: 1,
    gap: 2,
  },
  dealName: {
    ...typography.body,
    fontWeight: "700",
    color: colors.text,
  },
  dealSub: {
    ...typography.small,
    color: colors.muted,
  },
  dealRight: {
    alignItems: "flex-end",
    gap: 4,
  },
  dealAsk: {
    ...typography.body,
    fontWeight: "700",
    color: colors.accent,
  },
  compsBox: {
    gap: 6,
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  compsTitle: {
    ...typography.label,
    fontSize: 10,
    color: colors.faint,
  },
  compRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  compLabel: {
    ...typography.small,
    color: colors.muted,
    flex: 1,
  },
  compRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compPrice: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  actionWrap: {
    marginTop: spacing.xs,
  },
  composer: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    color: colors.text,
    ...typography.body,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.4,
  },
});
