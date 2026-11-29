import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { EmptyState } from "../components/EmptyState";
import { LoadingView, Screen } from "../components/Screen";
import { describeError } from "../lib/errors";
import { fetchFeedActivity, type FeedActivityItem } from "../lib/intelligence";
import { colors, radius, spacing, typography } from "../theme";

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function ActivityScreen() {
  const [items, setItems] = useState<FeedActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const feed = await fetchFeedActivity();
      setItems(feed);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void load(true)}
      contentStyle={styles.content}
    >
      <View style={styles.header}>
        <Text style={styles.eyebrow}>LIVE INTELLIGENCE LOG</Text>
        <Text style={styles.title}>Activity</Text>
        <Text style={styles.subtitle}>
          Real-time Firecrawl comp scans, ElevenLabs Voice Desk sessions, and
          Supabase dip alerts.
        </Text>
      </View>

      {error ? (
        <Banner kind="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {loading && items.length === 0 ? <LoadingView /> : null}

      {!loading && items.length === 0 ? (
        <EmptyState
          glyph="≋"
          title="No intelligence events yet"
          message="Scan comps in the Market tab or ask the Voice Deal Desk a question — events appear here in real time."
        />
      ) : null}

      <View style={styles.list}>
        {items.map((item) => {
          const badge =
            item.kind === "firecrawl_scan"
              ? {
                  label:
                    item.sourceEngine === "firecrawl"
                      ? "FIRECRAWL LIVE"
                      : "COMPS SCAN",
                  tone: "collectible" as const,
                }
              : item.kind === "voice_turn"
                ? { label: "ELEVENLABS VOICE", tone: "success" as const }
                : { label: "SUPABASE ALERT", tone: "warning" as const };

          return (
            <View key={item.id} style={styles.row}>
              <View style={styles.rowTop}>
                <Badge label={badge.label} tone={badge.tone} />
                <Text style={styles.time}>{formatRelative(item.timestamp)}</Text>
              </View>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowDetail}>{item.detail}</Text>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  header: {
    gap: spacing.xs,
    paddingTop: spacing.md,
  },
  eyebrow: {
    ...typography.label,
    color: colors.accent,
  },
  title: {
    ...typography.display,
    color: colors.text,
  },
  subtitle: {
    ...typography.body,
    color: colors.muted,
    lineHeight: 22,
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  rowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  time: {
    ...typography.small,
    color: colors.faint,
  },
  rowTitle: {
    ...typography.body,
    fontWeight: "700",
    color: colors.text,
  },
  rowDetail: {
    ...typography.small,
    color: colors.muted,
  },
});
