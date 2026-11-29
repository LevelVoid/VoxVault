import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { WalletButton } from "../components/WalletButton";
import { ELEVENLABS_AGENT_ID } from "../config";
import {
  fetchServerHealth,
  sendVoiceTurn,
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
  startMicRecording,
  stopVoiceAudio,
  type ActiveRecording,
} from "../lib/voiceAudio";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, shadows, spacing, typography } from "../theme";
import { useAppWallet } from "../wallet/context";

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
  "What's the best deal below market right now?",
  "Check live comps for Charizard VMAX",
  "Alert me on 15% dips for Lionel Messi Prizm",
  "Check price of Pikachu Van Gogh PSA 9",
];

export function VoiceDeskScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { program, publicKey } = useAppWallet();

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [listings, setListings] = useState<AssetSummary[]>([]);
  const [owned, setOwned] = useState<AssetSummary[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRecordingRef = useRef<ActiveRecording | null>(null);

  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "agent",
      text:
        "Welcome to VoxVault. I track live off-chain collectible prices with Firecrawl and compare them to Solana listings in real time. Ask me for underpriced deals, live comps, dip alerts, or fair-value listings.",
    },
  ]);

  const loadContext = useCallback(async () => {
    const [h, activeRecords] = await Promise.all([
      fetchServerHealth(),
      fetchActiveListings(program).catch(() => []),
    ]);
    setHealth(h);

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
            : "Could not reach AssetX Deal Desk server. Start it with: npm --prefix server run dev"
        );
      } finally {
        setBusy(false);
      }
    },
    [publicKey, listings, owned]
  );

  const onMicPress = async () => {
    setError(null);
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
      const rec = await startMicRecording();
      if (!rec) {
        setError(
          "Mic capture is available on Web browsers; on mobile dev builds, tap a voice prompt below or open the ElevenLabs Live Agent."
        );
        return;
      }
      activeRecordingRef.current = rec;
      setRecording(true);
    } catch {
      setError("Microphone permission was denied.");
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
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroText}>
            <Text style={styles.eyebrow}>VOICE-FIRST COLLECTIBLES DESK</Text>
            <Text style={styles.title}>VoxVault</Text>
          </View>
          <WalletButton />
        </View>

        <View style={styles.statusRow}>
          <Badge
            label={health?.integrations.elevenlabs ? "ELEVENLABS LIVE" : "ELEVENLABS READY"}
            tone={health?.integrations.elevenlabs ? "success" : "muted"}
          />
          <Badge
            label={health?.integrations.firecrawl ? "FIRECRAWL LIVE" : "FIRECRAWL CACHE"}
            tone={health?.integrations.firecrawl ? "collectible" : "muted"}
          />
          <Badge
            label={health?.integrations.supabase ? "SUPABASE SYNC" : "LOCAL STORE"}
            tone={health?.integrations.supabase ? "ticket" : "muted"}
          />
        </View>
      </View>

      {/* Voice Orb Card */}
      <View style={styles.orbCard}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void onMicPress()}
          disabled={busy}
          style={({ pressed }) => [
            styles.orbButton,
            recording && styles.orbRecording,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.orbGlyph}>{recording ? "■" : "◉"}</Text>
          <Text style={styles.orbLabel}>
            {recording
              ? "Listening… Tap to send"
              : busy
                ? "Analyzing comps & speaking…"
                : "Tap to speak to Deal Desk"}
          </Text>
        </Pressable>

        {ELEVENLABS_AGENT_ID ? (
          <Pressable
            onPress={() =>
              void Linking.openURL(
                `https://elevenlabs.io/app/talk-to?agent_id=${ELEVENLABS_AGENT_ID}`
              )
            }
            style={styles.liveAgentLink}
          >
            <Text style={styles.liveAgentText}>
              Open Full-Duplex ElevenLabs Voice Agent ↗
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.promptWrap}>
          {QUICK_PROMPTS.map((prompt) => (
            <Pressable
              key={prompt}
              disabled={busy}
              onPress={() => void submitTurn({ transcript: prompt })}
              style={({ pressed }) => [
                styles.promptChip,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.promptChipText}>{prompt}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {error ? <Banner kind="error" message={error} /> : null}

      {/* Multi-turn Conversation + Synced Visual Trade Cards */}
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
                >
                  <Text style={styles.replayText}>▶ Replay Voice</Text>
                </Pressable>
              ) : null}
            </View>

            <Text style={styles.bubbleText}>{turn.text}</Text>

            {turn.deals && turn.deals.length > 0 ? (
              <View style={styles.dealsBox}>
                {turn.deals.map((deal) => (
                  <Pressable
                    key={deal.assetAddress}
                    onPress={() =>
                      navigation.navigate("AssetDetail", {
                        asset: deal.assetAddress,
                        kind: deal.kind,
                      })
                    }
                    style={styles.dealRow}
                  >
                    <View style={styles.dealLeft}>
                      <Text style={styles.dealName} numberOfLines={1}>
                        {deal.name}
                      </Text>
                      <Text style={styles.dealSub}>
                        Fair: ${deal.fairValueUsd.toFixed(0)} ({deal.fairValueSol.toFixed(3)} SOL) ·{" "}
                        {deal.compsCount} comps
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
                <Text style={styles.compsTitle}>LIVE MARKET COMPS</Text>
                {turn.comps.slice(0, 3).map((comp, idx) => (
                  <Pressable
                    key={`${comp.url}-${idx}`}
                    onPress={() => void Linking.openURL(comp.url)}
                    style={styles.compRow}
                  >
                    <Text style={styles.compLabel} numberOfLines={1}>
                      {comp.source} · {comp.title}
                    </Text>
                    <Text style={styles.compPrice}>${comp.priceUsd.toFixed(0)} ↗</Text>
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

      {/* Text fallback input for quiet environments */}
      <View style={styles.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about deals, comps, or say 'list my card 5% below market'..."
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
          <Text style={styles.sendLabel}>Ask</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
  hero: {
    gap: spacing.sm,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...typography.label,
    color: colors.accent,
  },
  title: {
    ...typography.display,
    color: colors.text,
  },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  orbCard: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
    ...shadows.card,
  },
  orbButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  orbRecording: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  orbGlyph: {
    fontSize: 20,
    color: colors.accent,
    fontWeight: "800",
  },
  orbLabel: {
    ...typography.heading,
    fontSize: 15,
    color: colors.text,
  },
  liveAgentLink: {
    alignSelf: "center",
  },
  liveAgentText: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  promptWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  promptChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  promptChipText: {
    ...typography.small,
    color: colors.muted,
  },
  feed: {
    gap: spacing.md,
  },
  bubble: {
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.sm,
  },
  userBubble: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.border,
    marginLeft: spacing.lg,
  },
  agentBubble: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
  },
  bubbleHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  bubbleRole: {
    ...typography.label,
    fontSize: 10,
    color: colors.accent,
  },
  replayText: {
    ...typography.small,
    color: colors.accent,
    fontWeight: "700",
  },
  bubbleText: {
    ...typography.body,
    color: colors.text,
    lineHeight: 22,
  },
  dealsBox: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  dealRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.sm,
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
    gap: spacing.sm,
  },
  compLabel: {
    ...typography.small,
    color: colors.muted,
    flex: 1,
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
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    ...typography.body,
  },
  sendBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  sendLabel: {
    ...typography.body,
    fontWeight: "700",
    color: colors.accentText,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.45,
  },
});
